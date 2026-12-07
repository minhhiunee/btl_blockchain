// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

interface IMarketplaceDisputeCallback {
    function resolveDisputeFromArbiter(uint256 listingId, uint16 buyerShareBps) external;
}

interface IReputationSBT {
    function hasBadge(address user, uint8 badgeType) external view returns (bool);
    function mintBadge(address to, uint8 badgeType, string calldata uri) external returns (uint256);
}

/// @title DisputeResolution
/// @notice Decentralized arbitration court using staked Arbiters, Commit-Reveal voting,
///         median outcome calculation, slashing for non-revealers, TopArbitrator SBT rewards,
///         and deadlock-safe expired dispute resolution.
contract DisputeResolution is AccessControl, ReentrancyGuard {
    bytes32 public constant ARBITER_ROLE = keccak256("ARBITER_ROLE");
    bytes32 public constant MARKETPLACE_ROLE = keccak256("MARKETPLACE_ROLE");

    enum DisputeStatus {
        CommitPhase,
        RevealPhase,
        Finalized
    }

    struct Dispute {
        uint256 disputeId;
        uint256 listingId;
        address buyer;
        address seller;
        uint256 escrowedAmount;
        string evidenceURI;
        uint64 commitDeadline;
        uint64 revealDeadline;
        DisputeStatus status;
        uint16 finalBuyerShareBps;
        uint256 commitCount;
        uint256 revealCount;
        uint256 totalBpsSum;
    }

    struct ArbiterVote {
        bytes32 commitHash;
        bool committed;
        bool revealed;
        uint16 revealedBuyerShareBps;
    }

    address public marketplace;
    IReputationSBT public reputationSBT;
    uint64 public commitDuration;
    uint64 public revealDuration;
    uint256 public minQuorum;
    uint256 public minArbiterStake = 0.05 ether;
    uint256 public slashPenalty = 0.01 ether;
    uint256 public activeArbiterCount;
    uint256 public slashedTreasury;

    uint256 private _nextDisputeId = 1;
    mapping(uint256 => Dispute) private _disputes;
    mapping(uint256 => mapping(address => ArbiterVote)) private _votes;
    mapping(uint256 => address[]) private _disputeCommitters;
    mapping(uint256 => address[]) private _disputeRevealers;
    mapping(uint256 => uint16[]) private _revealedScores;
    mapping(address => uint256) public arbiterStake;
    mapping(address => uint256) public activeUnrevealedCommits;

    event MarketplaceUpdated(address indexed marketplace);
    event ReputationSBTUpdated(address indexed sbt);
    event DisputeConfigUpdated(uint64 commitDuration, uint64 revealDuration, uint256 minQuorum);
    event ArbiterStaked(address indexed arbiter, uint256 addedAmount, uint256 totalStake);
    event ArbiterUnstaked(address indexed arbiter, uint256 amount, uint256 remainingStake);
    event ArbiterSlashed(uint256 indexed disputeId, address indexed arbiter, uint256 penalty);
    event ArbiterRewarded(uint256 indexed disputeId, address indexed arbiter, uint256 reward);
    event DisputeCreated(
        uint256 indexed disputeId,
        uint256 indexed listingId,
        address indexed buyer,
        address seller,
        uint256 escrowedAmount,
        string evidenceURI
    );
    event VoteCommitted(uint256 indexed disputeId, address indexed arbiter);
    event PhaseAdvancedToReveal(uint256 indexed disputeId, uint64 revealDeadline);
    event VoteRevealed(uint256 indexed disputeId, address indexed arbiter, uint16 buyerShareBps);
    event DisputeFinalized(uint256 indexed disputeId, uint256 indexed listingId, uint16 finalBuyerShareBps);
    event ExpiredDisputeResolved(uint256 indexed disputeId, uint256 indexed listingId, uint16 buyerShareBps);

    error ZeroAddress();
    error InvalidDisputeId(uint256 disputeId);
    error InvalidPhase(DisputeStatus expected, DisputeStatus actual);
    error AlreadyCommitted(address arbiter);
    error NotCommitted(address arbiter);
    error AlreadyRevealed(address arbiter);
    error CommitPhaseStillActive();
    error VotingDeadlinePassed();
    error QuorumNotMet();
    error DisputeNotExpired();
    error InvalidRevealHash();
    error InvalidBuyerShareBps(uint16 bps);
    error MarketplaceNotSet();
    error PartyCannotArbitrate();
    error InsufficientArbiterStake();
    error ZeroStake();
    error ActiveCommitsPending();
    error InvalidUnstakeAmount();
    error TransferFailed();

    constructor(uint64 _commitDuration, uint64 _revealDuration, uint256 _minQuorum) {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        commitDuration = _commitDuration;
        revealDuration = _revealDuration;
        minQuorum = _minQuorum == 0 ? 1 : _minQuorum;
    }

    function setMarketplace(address _marketplace) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_marketplace == address(0)) revert ZeroAddress();
        if (marketplace != address(0)) {
            _revokeRole(MARKETPLACE_ROLE, marketplace);
        }
        marketplace = _marketplace;
        _grantRole(MARKETPLACE_ROLE, _marketplace);
        emit MarketplaceUpdated(_marketplace);
    }

    function setReputationSBT(address _sbt) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_sbt == address(0)) revert ZeroAddress();
        reputationSBT = IReputationSBT(_sbt);
        emit ReputationSBTUpdated(_sbt);
    }

    function setConfig(
        uint64 _commitDuration,
        uint64 _revealDuration,
        uint256 _minQuorum
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        commitDuration = _commitDuration;
        revealDuration = _revealDuration;
        minQuorum = _minQuorum == 0 ? 1 : _minQuorum;
        emit DisputeConfigUpdated(_commitDuration, _revealDuration, minQuorum);
    }

    function setStakingParams(uint256 _minStake, uint256 _slashPenalty) external onlyRole(DEFAULT_ADMIN_ROLE) {
        minArbiterStake = _minStake;
        slashPenalty = _slashPenalty;
    }

    // ==================== ARBITER STAKING & SLASHING ====================

    function stakeAsArbiter() external payable nonReentrant {
        _stakeFor(msg.sender, msg.value);
    }

    function stakeForArbiter(address arbiter) external payable nonReentrant {
        if (arbiter == address(0)) revert ZeroAddress();
        _stakeFor(arbiter, msg.value);
    }

    function _stakeFor(address arbiter, uint256 amount) internal {
        if (amount == 0) revert ZeroStake();
        arbiterStake[arbiter] += amount;
        if (arbiterStake[arbiter] >= minArbiterStake && !hasRole(ARBITER_ROLE, arbiter)) {
            _grantRole(ARBITER_ROLE, arbiter);
            activeArbiterCount++;
        }
        emit ArbiterStaked(arbiter, amount, arbiterStake[arbiter]);
    }

    function unstakeArbiter(uint256 amount) external nonReentrant {
        if (activeUnrevealedCommits[msg.sender] > 0) revert ActiveCommitsPending();
        if (amount == 0 || amount > arbiterStake[msg.sender]) revert InvalidUnstakeAmount();

        arbiterStake[msg.sender] -= amount;
        if (arbiterStake[msg.sender] < minArbiterStake && hasRole(ARBITER_ROLE, msg.sender)) {
            _revokeRole(ARBITER_ROLE, msg.sender);
            if (activeArbiterCount > 0) {
                activeArbiterCount--;
            }
        }

        (bool ok, ) = payable(msg.sender).call{ value: amount }("");
        if (!ok) revert TransferFailed();

        emit ArbiterUnstaked(msg.sender, amount, arbiterStake[msg.sender]);
    }

    function withdrawSlashedTreasury(address to) external onlyRole(DEFAULT_ADMIN_ROLE) nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        uint256 amount = slashedTreasury;
        if (amount == 0) revert InvalidUnstakeAmount();
        slashedTreasury = 0;
        (bool ok, ) = payable(to).call{ value: amount }("");
        if (!ok) revert TransferFailed();
    }

    // ==================== DISPUTE LIFECYCLE ====================

    function createDispute(
        uint256 listingId,
        address buyer,
        address seller,
        uint256 escrowedAmount,
        string calldata evidenceURI
    ) external onlyRole(MARKETPLACE_ROLE) returns (uint256 disputeId) {
        disputeId = _nextDisputeId++;
        uint64 commitDeadline = uint64(block.timestamp) + commitDuration;

        _disputes[disputeId] = Dispute({
            disputeId: disputeId,
            listingId: listingId,
            buyer: buyer,
            seller: seller,
            escrowedAmount: escrowedAmount,
            evidenceURI: evidenceURI,
            commitDeadline: commitDeadline,
            revealDeadline: 0,
            status: DisputeStatus.CommitPhase,
            finalBuyerShareBps: 0,
            commitCount: 0,
            revealCount: 0,
            totalBpsSum: 0
        });

        emit DisputeCreated(disputeId, listingId, buyer, seller, escrowedAmount, evidenceURI);
    }

    /// @notice Submit blinded vote hash: keccak256(abi.encodePacked(buyerShareBps, salt, msg.sender)).
    function commitVote(uint256 disputeId, bytes32 commitHash) external onlyRole(ARBITER_ROLE) {
        Dispute storage d = _disputes[disputeId];
        if (d.disputeId == 0) revert InvalidDisputeId(disputeId);
        if (d.status != DisputeStatus.CommitPhase) {
            revert InvalidPhase(DisputeStatus.CommitPhase, d.status);
        }
        if (block.timestamp >= d.commitDeadline) revert VotingDeadlinePassed();
        if (msg.sender == d.buyer || msg.sender == d.seller) revert PartyCannotArbitrate();
        if (arbiterStake[msg.sender] < minArbiterStake) revert InsufficientArbiterStake();

        ArbiterVote storage v = _votes[disputeId][msg.sender];
        if (v.committed) revert AlreadyCommitted(msg.sender);

        v.commitHash = commitHash;
        v.committed = true;
        d.commitCount++;
        activeUnrevealedCommits[msg.sender]++;
        _disputeCommitters[disputeId].push(msg.sender);

        emit VoteCommitted(disputeId, msg.sender);
    }

    /// @notice Advance dispute to RevealPhase after commitDeadline OR once all eligible arbiters committed.
    function advanceToReveal(uint256 disputeId) external {
        Dispute storage d = _disputes[disputeId];
        if (d.disputeId == 0) revert InvalidDisputeId(disputeId);
        if (d.status != DisputeStatus.CommitPhase) {
            revert InvalidPhase(DisputeStatus.CommitPhase, d.status);
        }
        if (d.commitCount == 0) revert QuorumNotMet();

        uint256 eligibleCount = activeArbiterCount;
        // Exclude buyer/seller if either happens to be a staked arbiter
        if (hasRole(ARBITER_ROLE, d.buyer) && eligibleCount > 0) eligibleCount--;
        if (hasRole(ARBITER_ROLE, d.seller) && d.seller != d.buyer && eligibleCount > 0) eligibleCount--;

        bool allEligibleCommitted = eligibleCount >= minQuorum && d.commitCount >= eligibleCount;
        if (block.timestamp < d.commitDeadline && !allEligibleCommitted) {
            revert CommitPhaseStillActive();
        }

        d.status = DisputeStatus.RevealPhase;
        d.revealDeadline = uint64(block.timestamp) + revealDuration;

        emit PhaseAdvancedToReveal(disputeId, d.revealDeadline);
    }

    /// @notice Reveal previously committed vote.
    function revealVote(
        uint256 disputeId,
        uint16 buyerShareBps,
        bytes32 salt
    ) external onlyRole(ARBITER_ROLE) {
        if (buyerShareBps > 10000) revert InvalidBuyerShareBps(buyerShareBps);

        Dispute storage d = _disputes[disputeId];
        if (d.disputeId == 0) revert InvalidDisputeId(disputeId);
        if (d.status != DisputeStatus.RevealPhase) {
            revert InvalidPhase(DisputeStatus.RevealPhase, d.status);
        }

        if (block.timestamp >= d.revealDeadline) revert VotingDeadlinePassed();

        ArbiterVote storage v = _votes[disputeId][msg.sender];
        if (!v.committed) revert NotCommitted(msg.sender);
        if (v.revealed) revert AlreadyRevealed(msg.sender);

        bytes32 expectedHash = keccak256(abi.encodePacked(buyerShareBps, salt, msg.sender));
        if (expectedHash != v.commitHash) revert InvalidRevealHash();

        v.revealed = true;
        v.revealedBuyerShareBps = buyerShareBps;
        d.revealCount++;
        d.totalBpsSum += buyerShareBps;
        if (activeUnrevealedCommits[msg.sender] > 0) {
            activeUnrevealedCommits[msg.sender]--;
        }
        _revealedScores[disputeId].push(buyerShareBps);
        _disputeRevealers[disputeId].push(msg.sender);

        emit VoteRevealed(disputeId, msg.sender, buyerShareBps);
    }

    /// @notice Finalize dispute using MEDIAN of revealed scores, slash non-revealers after deadline,
    ///         and record participation with the legacy TopArbitrator badge.
    function finalizeDispute(uint256 disputeId) external nonReentrant {
        if (marketplace == address(0)) revert MarketplaceNotSet();

        Dispute storage d = _disputes[disputeId];
        if (d.disputeId == 0) revert InvalidDisputeId(disputeId);
        if (d.status != DisputeStatus.RevealPhase) {
            revert InvalidPhase(DisputeStatus.RevealPhase, d.status);
        }
        if (d.revealCount < minQuorum) revert QuorumNotMet();
        bool allCommittedRevealed = d.revealCount == d.commitCount && d.revealCount >= minQuorum;
        if (!allCommittedRevealed && block.timestamp < d.revealDeadline) {
            revert QuorumNotMet();
        }

        uint16 finalBps = _computeMedian(_revealedScores[disputeId]);
        d.finalBuyerShareBps = finalBps;
        d.status = DisputeStatus.Finalized;

        if (block.timestamp >= d.revealDeadline) {
            _slashNonRevealers(disputeId);
        } else {
            // Clear pending commit locks if finalized early with 100% reveal
            address[] storage committers = _disputeCommitters[disputeId];
            for (uint256 i = 0; i < committers.length; i++) {
                address arb = committers[i];
                if (_votes[disputeId][arb].committed && !_votes[disputeId][arb].revealed) {
                    if (activeUnrevealedCommits[arb] > 0) activeUnrevealedCommits[arb]--;
                }
            }
        }

        if (address(reputationSBT) != address(0)) {
            address[] storage revealers = _disputeRevealers[disputeId];
            for (uint256 i = 0; i < revealers.length; i++) {
                address arb = revealers[i];
                if (!reputationSBT.hasBadge(arb, 2)) {
                    try reputationSBT.mintBadge(arb, 2, "") {} catch {}
                }
            }
        }

        IMarketplaceDisputeCallback(marketplace).resolveDisputeFromArbiter(d.listingId, finalBps);
        emit DisputeFinalized(disputeId, d.listingId, finalBps);
    }

    /// @notice Deadlock escape hatch: if the commit phase has no votes or the reveal phase lacks quorum,
    ///         slashes non-revealers and refunds 100% escrowed funds to buyer.
    function resolveExpiredDispute(uint256 disputeId) external nonReentrant {
        if (marketplace == address(0)) revert MarketplaceNotSet();

        Dispute storage d = _disputes[disputeId];
        if (d.disputeId == 0) revert InvalidDisputeId(disputeId);

        bool commitExpiredEmpty = d.status == DisputeStatus.CommitPhase &&
            block.timestamp >= d.commitDeadline &&
            d.commitCount == 0;
        bool revealExpiredEmpty = d.status == DisputeStatus.RevealPhase &&
            block.timestamp >= d.revealDeadline &&
            d.revealCount < minQuorum;

        if (!commitExpiredEmpty && !revealExpiredEmpty) revert DisputeNotExpired();

        if (revealExpiredEmpty) {
            _slashNonRevealers(disputeId);
        }

        d.finalBuyerShareBps = 10000;
        d.status = DisputeStatus.Finalized;

        IMarketplaceDisputeCallback(marketplace).resolveDisputeFromArbiter(d.listingId, 10000);
        emit ExpiredDisputeResolved(disputeId, d.listingId, 10000);
    }

    function _slashNonRevealers(uint256 disputeId) internal {
        address[] storage committers = _disputeCommitters[disputeId];
        uint256 totalSlashed = 0;

        for (uint256 i = 0; i < committers.length; i++) {
            address arb = committers[i];
            ArbiterVote storage v = _votes[disputeId][arb];
            if (v.committed && !v.revealed) {
                if (activeUnrevealedCommits[arb] > 0) {
                    activeUnrevealedCommits[arb]--;
                }
                uint256 stake = arbiterStake[arb];
                uint256 penalty = slashPenalty > stake ? stake : slashPenalty;
                if (penalty > 0) {
                    arbiterStake[arb] -= penalty;
                    totalSlashed += penalty;
                    emit ArbiterSlashed(disputeId, arb, penalty);
                }
                if (arbiterStake[arb] < minArbiterStake && hasRole(ARBITER_ROLE, arb)) {
                    _revokeRole(ARBITER_ROLE, arb);
                    if (activeArbiterCount > 0) {
                        activeArbiterCount--;
                    }
                }
            }
        }

        if (totalSlashed == 0) return;

        address[] storage revealers = _disputeRevealers[disputeId];
        uint256 revealerCount = revealers.length;
        if (revealerCount == 0) {
            slashedTreasury += totalSlashed;
            return;
        }

        uint256 share = totalSlashed / revealerCount;
        uint256 remainder = totalSlashed % revealerCount;

        if (share > 0) {
            for (uint256 i = 0; i < revealerCount; i++) {
                address revealer = revealers[i];
                arbiterStake[revealer] += share;
                emit ArbiterRewarded(disputeId, revealer, share);
            }
        }
        if (remainder > 0) {
            slashedTreasury += remainder;
        }
    }

    function _computeMedian(uint16[] storage raw) internal view returns (uint16) {
        uint256 len = raw.length;
        uint16[] memory arr = new uint16[](len);
        for (uint256 i = 0; i < len; i++) {
            arr[i] = raw[i];
        }
        // Insertion sort for small quorum arrays
        for (uint256 i = 1; i < len; i++) {
            uint16 key = arr[i];
            uint256 j = i;
            while (j > 0 && arr[j - 1] > key) {
                arr[j] = arr[j - 1];
                j--;
            }
            arr[j] = key;
        }
        if (len % 2 == 1) {
            return arr[len / 2];
        }
        return uint16((uint256(arr[len / 2 - 1]) + uint256(arr[len / 2])) / 2);
    }

    function totalDisputes() external view returns (uint256) {
        return _nextDisputeId - 1;
    }

    function getDispute(uint256 disputeId) external view returns (Dispute memory) {
        if (_disputes[disputeId].disputeId == 0) revert InvalidDisputeId(disputeId);
        return _disputes[disputeId];
    }

    function getAllDisputes() external view returns (Dispute[] memory result) {
        uint256 total = _nextDisputeId - 1;
        result = new Dispute[](total);
        for (uint256 i = 0; i < total; i++) {
            result[i] = _disputes[i + 1];
        }
    }

    function getDisputesPaginated(uint256 offset, uint256 limit) external view returns (Dispute[] memory result) {
        uint256 total = _nextDisputeId - 1;
        if (offset >= total || limit == 0) {
            return new Dispute[](0);
        }
        uint256 end = offset + limit;
        if (end > total) end = total;
        uint256 count = end - offset;
        result = new Dispute[](count);
        for (uint256 i = 0; i < count; i++) {
            result[i] = _disputes[offset + i + 1];
        }
    }

    function getArbiterVote(uint256 disputeId, address arbiter) external view returns (ArbiterVote memory) {
        return _votes[disputeId][arbiter];
    }
}
