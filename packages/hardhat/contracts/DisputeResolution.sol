// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/access/AccessControl.sol";

interface IMarketplaceDisputeCallback {
    function resolveDisputeFromArbiter(uint256 listingId, uint16 buyerShareBps) external;
}

/// @title DisputeResolution
/// @notice Decentralized arbitration court using Commit-Reveal voting so arbiters
///         cannot copy or bias each other's rulings before reveal.
contract DisputeResolution is AccessControl {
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
    uint64 public commitDuration;
    uint64 public revealDuration;
    uint256 public minQuorum;

    uint256 private _nextDisputeId = 1;
    mapping(uint256 => Dispute) private _disputes;
    mapping(uint256 => mapping(address => ArbiterVote)) private _votes;

    event MarketplaceUpdated(address indexed marketplace);
    event DisputeConfigUpdated(uint64 commitDuration, uint64 revealDuration, uint256 minQuorum);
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

    error InvalidDisputeId(uint256 disputeId);
    error InvalidPhase(DisputeStatus expected, DisputeStatus actual);
    error AlreadyCommitted(address arbiter);
    error NotCommitted(address arbiter);
    error AlreadyRevealed(address arbiter);
    error CommitPhaseStillActive();
    error QuorumNotMet();
    error InvalidRevealHash();
    error InvalidBuyerShareBps(uint16 bps);
    error MarketplaceNotSet();

    constructor(uint64 _commitDuration, uint64 _revealDuration, uint256 _minQuorum) {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        commitDuration = _commitDuration;
        revealDuration = _revealDuration;
        minQuorum = _minQuorum == 0 ? 1 : _minQuorum;
    }

    function setMarketplace(address _marketplace) external onlyRole(DEFAULT_ADMIN_ROLE) {
        marketplace = _marketplace;
        _grantRole(MARKETPLACE_ROLE, _marketplace);
        emit MarketplaceUpdated(_marketplace);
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

        ArbiterVote storage v = _votes[disputeId][msg.sender];
        if (v.committed) revert AlreadyCommitted(msg.sender);

        v.commitHash = commitHash;
        v.committed = true;
        d.commitCount++;

        emit VoteCommitted(disputeId, msg.sender);
    }

    /// @notice Advance dispute to RevealPhase once quorum committed or commitDeadline passed.
    function advanceToReveal(uint256 disputeId) external {
        Dispute storage d = _disputes[disputeId];
        if (d.disputeId == 0) revert InvalidDisputeId(disputeId);
        if (d.status != DisputeStatus.CommitPhase) {
            revert InvalidPhase(DisputeStatus.CommitPhase, d.status);
        }
        if (block.timestamp < d.commitDeadline && d.commitCount < minQuorum) {
            revert CommitPhaseStillActive();
        }
        if (d.commitCount == 0) revert QuorumNotMet();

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

        ArbiterVote storage v = _votes[disputeId][msg.sender];
        if (!v.committed) revert NotCommitted(msg.sender);
        if (v.revealed) revert AlreadyRevealed(msg.sender);

        bytes32 expectedHash = keccak256(abi.encodePacked(buyerShareBps, salt, msg.sender));
        if (expectedHash != v.commitHash) revert InvalidRevealHash();

        v.revealed = true;
        v.revealedBuyerShareBps = buyerShareBps;
        d.revealCount++;
        d.totalBpsSum += buyerShareBps;

        emit VoteRevealed(disputeId, msg.sender, buyerShareBps);
    }

    /// @notice Finalize dispute once reveal quorum met (or revealDeadline passed with >0 reveals).
    function finalizeDispute(uint256 disputeId) external {
        if (marketplace == address(0)) revert MarketplaceNotSet();

        Dispute storage d = _disputes[disputeId];
        if (d.disputeId == 0) revert InvalidDisputeId(disputeId);
        if (d.status != DisputeStatus.RevealPhase) {
            revert InvalidPhase(DisputeStatus.RevealPhase, d.status);
        }
        if (d.revealCount == 0) revert QuorumNotMet();
        if (d.revealCount < minQuorum && block.timestamp < d.revealDeadline) {
            revert QuorumNotMet();
        }

        uint16 finalBps = uint16(d.totalBpsSum / d.revealCount);
        d.finalBuyerShareBps = finalBps;
        d.status = DisputeStatus.Finalized;

        IMarketplaceDisputeCallback(marketplace).resolveDisputeFromArbiter(d.listingId, finalBps);

        emit DisputeFinalized(disputeId, d.listingId, finalBps);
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

    function getArbiterVote(uint256 disputeId, address arbiter) external view returns (ArbiterVote memory) {
        return _votes[disputeId][arbiter];
    }
}
