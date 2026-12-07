// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import "./AssetPassportNFT.sol";
import "./AssetAttestationRegistry.sol";
import "./ReputationSBT.sol";
import "./DisputeResolution.sol";

/// @title AssetMarketplaceEscrow
/// @notice Unified marketplace supporting Sale Escrow, ERC-4907 Rental with Security Deposit,
///         English Auctions, ERC-2981 Royalties, Pull-Payment Withdrawals, Verified Reviews,
///         Automated SBT Reputation Badges, and Commit-Reveal Dispute Resolution.
contract AssetMarketplaceEscrow is ReentrancyGuard, Pausable, AccessControl, IERC721Receiver {
    enum ListingMode {
        Sale,
        Rent,
        Auction
    }

    enum EscrowStatus {
        Listed,
        Funded,
        Delivered,
        Completed,
        Disputed,
        Refunded,
        Cancelled
    }

    struct Listing {
        uint256 listingId;
        uint256 tokenId;
        address seller;
        address buyer;
        ListingMode mode;
        EscrowStatus status;
        uint256 price;
        uint256 securityDeposit;
        uint256 escrowedAmount;
        uint64 createdAt;
        uint64 deadline;
        uint64 rentalExpires;
        uint32 maxRentDays;
        uint256 disputeId;
        bool reviewed;
    }

    AssetPassportNFT public immutable assetNFT;
    AssetAttestationRegistry public immutable attestationRegistry;
    ReputationSBT public immutable reputationSBT;
    DisputeResolution public immutable disputeResolution;

    uint256 private _nextListingId = 1;
    mapping(uint256 => Listing) private _listings;
    mapping(address => uint256) public pendingWithdrawals;

    event AssetListed(
        uint256 indexed listingId,
        uint256 indexed tokenId,
        address indexed seller,
        ListingMode mode,
        uint256 price
    );
    event PurchaseFunded(uint256 indexed listingId, address indexed buyer, uint256 amount, uint64 deadline);
    event MarkedDelivered(uint256 indexed listingId, address indexed seller);
    event EscrowCompleted(uint256 indexed listingId, address indexed seller, address indexed buyer, uint256 amount);
    event ListingCancelled(uint256 indexed listingId, address indexed seller);
    event AssetRented(
        uint256 indexed listingId,
        address indexed renter,
        uint32 numDays,
        uint64 rentalExpires,
        uint256 totalPaid
    );
    event RentalCompleted(uint256 indexed listingId, address indexed renter, uint256 rentalFee, uint256 depositRefunded);
    event BidPlaced(uint256 indexed listingId, address indexed bidder, uint256 amount);
    event AuctionFinalized(uint256 indexed listingId, address indexed winner, uint256 winningBid);
    event DisputeOpened(uint256 indexed listingId, uint256 indexed disputeId, address indexed openedBy);
    event DisputeResolved(uint256 indexed listingId, uint16 buyerShareBps, uint256 buyerPayout, uint256 sellerPayout);
    event ReviewSubmitted(uint256 indexed listingId, uint256 indexed tokenId, address indexed reviewer, uint8 rating);
    event FundsWithdrawn(address indexed recipient, uint256 amount);

    error InvalidListingId(uint256 listingId);
    error InvalidPrice();
    error InvalidDuration();
    error NotSeller(address caller);
    error NotBuyer(address caller);
    error NotParticipant(address caller);
    error SellerCannotBuyOwnAsset();
    error InvalidMode(ListingMode expected, ListingMode actual);
    error InvalidStatus(EscrowStatus actual);
    error IncorrectPaymentAmount(uint256 sent, uint256 expected);
    error BidTooLow(uint256 sent, uint256 minRequired);
    error AuctionEnded();
    error AuctionStillRunning();
    error DeadlineNotReached();
    error RentalStillActive();
    error InvalidRentDays(uint32 numDays, uint32 maxDays);
    error AlreadyReviewed();
    error OnlyDisputeResolution();
    error NothingToWithdraw();
    error TransferFailed();

    constructor(
        address _assetNFT,
        address _attestationRegistry,
        address _reputationSBT,
        address _disputeResolution
    ) {
        assetNFT = AssetPassportNFT(_assetNFT);
        attestationRegistry = AssetAttestationRegistry(_attestationRegistry);
        reputationSBT = ReputationSBT(_reputationSBT);
        disputeResolution = DisputeResolution(_disputeResolution);
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    function onERC721Received(
        address,
        address,
        uint256,
        bytes calldata
    ) external pure override returns (bytes4) {
        return IERC721Receiver.onERC721Received.selector;
    }

    // ==================== SALE ESCROW ====================

    function listAssetForSale(
        uint256 tokenId,
        uint256 price,
        uint64 escrowDuration
    ) external whenNotPaused returns (uint256 listingId) {
        if (price == 0) revert InvalidPrice();
        if (escrowDuration == 0) revert InvalidDuration();

        assetNFT.safeTransferFrom(msg.sender, address(this), tokenId);

        listingId = _nextListingId++;
        _listings[listingId] = Listing({
            listingId: listingId,
            tokenId: tokenId,
            seller: msg.sender,
            buyer: address(0),
            mode: ListingMode.Sale,
            status: EscrowStatus.Listed,
            price: price,
            securityDeposit: 0,
            escrowedAmount: 0,
            createdAt: uint64(block.timestamp),
            deadline: escrowDuration,
            rentalExpires: 0,
            maxRentDays: 0,
            disputeId: 0,
            reviewed: false
        });

        emit AssetListed(listingId, tokenId, msg.sender, ListingMode.Sale, price);
    }

    function fundPurchase(uint256 listingId) external payable whenNotPaused nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Sale) revert InvalidMode(ListingMode.Sale, l.mode);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (msg.sender == l.seller) revert SellerCannotBuyOwnAsset();
        if (msg.value != l.price) revert IncorrectPaymentAmount(msg.value, l.price);

        l.buyer = msg.sender;
        l.escrowedAmount = msg.value;
        l.status = EscrowStatus.Funded;
        l.deadline = uint64(block.timestamp) + l.deadline;

        emit PurchaseFunded(listingId, msg.sender, msg.value, l.deadline);
    }

    function markDelivered(uint256 listingId) external whenNotPaused {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Sale && l.mode != ListingMode.Auction) {
            revert InvalidMode(ListingMode.Sale, l.mode);
        }
        if (msg.sender != l.seller) revert NotSeller(msg.sender);
        if (l.status != EscrowStatus.Funded) revert InvalidStatus(l.status);

        l.status = EscrowStatus.Delivered;
        emit MarkedDelivered(listingId, msg.sender);
    }

    function confirmReceipt(uint256 listingId) external whenNotPaused nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Sale && l.mode != ListingMode.Auction) {
            revert InvalidMode(ListingMode.Sale, l.mode);
        }

        if (msg.sender == l.buyer) {
            if (l.status != EscrowStatus.Funded && l.status != EscrowStatus.Delivered) {
                revert InvalidStatus(l.status);
            }
        } else if (msg.sender == l.seller) {
            if (l.status != EscrowStatus.Delivered) revert InvalidStatus(l.status);
            if (block.timestamp < l.deadline) revert DeadlineNotReached();
        } else {
            revert NotParticipant(msg.sender);
        }

        l.status = EscrowStatus.Completed;
        uint256 payout = l.escrowedAmount;

        // ERC-2981 Royalty calculation
        (address royaltyReceiver, uint256 royaltyAmount) = assetNFT.royaltyInfo(l.tokenId, payout);
        if (royaltyAmount > 0 && royaltyReceiver != address(0) && royaltyReceiver != l.seller) {
            if (royaltyAmount > payout) royaltyAmount = payout;
            pendingWithdrawals[royaltyReceiver] += royaltyAmount;
            pendingWithdrawals[l.seller] += (payout - royaltyAmount);
        } else {
            pendingWithdrawals[l.seller] += payout;
        }

        assetNFT.safeTransferFrom(address(this), l.buyer, l.tokenId);
        _onDealCompleted(l.seller, l.buyer);

        emit EscrowCompleted(listingId, l.seller, l.buyer, payout);
    }

    function cancelListing(uint256 listingId) external nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (msg.sender != l.seller) revert NotSeller(msg.sender);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (l.mode == ListingMode.Auction && l.buyer != address(0)) revert InvalidStatus(l.status);

        l.status = EscrowStatus.Cancelled;
        assetNFT.safeTransferFrom(address(this), l.seller, l.tokenId);

        emit ListingCancelled(listingId, msg.sender);
    }

    // ==================== RENTAL (ERC-4907 + DEPOSIT ESCROW) ====================

    function listAssetForRent(
        uint256 tokenId,
        uint256 pricePerDay,
        uint256 securityDeposit,
        uint32 maxRentDays
    ) external whenNotPaused returns (uint256 listingId) {
        if (pricePerDay == 0) revert InvalidPrice();
        if (maxRentDays == 0) revert InvalidDuration();

        assetNFT.safeTransferFrom(msg.sender, address(this), tokenId);

        listingId = _nextListingId++;
        _listings[listingId] = Listing({
            listingId: listingId,
            tokenId: tokenId,
            seller: msg.sender,
            buyer: address(0),
            mode: ListingMode.Rent,
            status: EscrowStatus.Listed,
            price: pricePerDay,
            securityDeposit: securityDeposit,
            escrowedAmount: 0,
            createdAt: uint64(block.timestamp),
            deadline: 0,
            rentalExpires: 0,
            maxRentDays: maxRentDays,
            disputeId: 0,
            reviewed: false
        });

        emit AssetListed(listingId, tokenId, msg.sender, ListingMode.Rent, pricePerDay);
    }

    function rentAsset(uint256 listingId, uint32 numDays) external payable whenNotPaused nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Rent) revert InvalidMode(ListingMode.Rent, l.mode);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (msg.sender == l.seller) revert SellerCannotBuyOwnAsset();
        if (numDays == 0 || numDays > l.maxRentDays) revert InvalidRentDays(numDays, l.maxRentDays);

        uint256 totalRequired = (l.price * uint256(numDays)) + l.securityDeposit;
        if (msg.value != totalRequired) revert IncorrectPaymentAmount(msg.value, totalRequired);

        uint64 expires = uint64(block.timestamp) + uint64(numDays) * 1 days;
        l.buyer = msg.sender;
        l.escrowedAmount = msg.value;
        l.rentalExpires = expires;
        l.deadline = expires;
        l.status = EscrowStatus.Funded;

        assetNFT.setUser(l.tokenId, msg.sender, expires);

        emit AssetRented(listingId, msg.sender, numDays, expires, msg.value);
    }

    function completeRental(uint256 listingId) external whenNotPaused nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Rent) revert InvalidMode(ListingMode.Rent, l.mode);
        if (l.status != EscrowStatus.Funded) revert InvalidStatus(l.status);

        if (msg.sender == l.buyer) {
            // Renter can check out anytime
        } else if (msg.sender == l.seller) {
            if (block.timestamp < l.rentalExpires) revert RentalStillActive();
        } else {
            revert NotParticipant(msg.sender);
        }

        l.status = EscrowStatus.Completed;
        uint256 deposit = l.securityDeposit;
        uint256 rentalFee = l.escrowedAmount - deposit;

        if (rentalFee > 0) {
            pendingWithdrawals[l.seller] += rentalFee;
        }
        if (deposit > 0) {
            pendingWithdrawals[l.buyer] += deposit;
        }

        assetNFT.safeTransferFrom(address(this), l.seller, l.tokenId);
        _onDealCompleted(l.seller, l.buyer);

        emit RentalCompleted(listingId, l.buyer, rentalFee, deposit);
    }

    // ==================== ENGLISH AUCTION ====================

    function listAssetForAuction(
        uint256 tokenId,
        uint256 reservePrice,
        uint64 duration
    ) external whenNotPaused returns (uint256 listingId) {
        if (reservePrice == 0) revert InvalidPrice();
        if (duration == 0) revert InvalidDuration();

        assetNFT.safeTransferFrom(msg.sender, address(this), tokenId);

        listingId = _nextListingId++;
        _listings[listingId] = Listing({
            listingId: listingId,
            tokenId: tokenId,
            seller: msg.sender,
            buyer: address(0),
            mode: ListingMode.Auction,
            status: EscrowStatus.Listed,
            price: reservePrice,
            securityDeposit: 0,
            escrowedAmount: 0,
            createdAt: uint64(block.timestamp),
            deadline: uint64(block.timestamp) + duration,
            rentalExpires: 0,
            maxRentDays: 0,
            disputeId: 0,
            reviewed: false
        });

        emit AssetListed(listingId, tokenId, msg.sender, ListingMode.Auction, reservePrice);
    }

    function placeBid(uint256 listingId) external payable whenNotPaused nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Auction) revert InvalidMode(ListingMode.Auction, l.mode);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (block.timestamp >= l.deadline) revert AuctionEnded();
        if (msg.sender == l.seller) revert SellerCannotBuyOwnAsset();

        uint256 minRequired = l.buyer == address(0) ? l.price : l.escrowedAmount + 1;
        if (msg.value < minRequired) revert BidTooLow(msg.value, minRequired);

        address previousBidder = l.buyer;
        uint256 previousBid = l.escrowedAmount;

        l.buyer = msg.sender;
        l.escrowedAmount = msg.value;

        if (previousBidder != address(0) && previousBid > 0) {
            pendingWithdrawals[previousBidder] += previousBid;
        }

        emit BidPlaced(listingId, msg.sender, msg.value);
    }

    function finalizeAuction(uint256 listingId) external whenNotPaused nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Auction) revert InvalidMode(ListingMode.Auction, l.mode);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (block.timestamp < l.deadline) revert AuctionStillRunning();

        if (l.buyer == address(0)) {
            l.status = EscrowStatus.Cancelled;
            assetNFT.safeTransferFrom(address(this), l.seller, l.tokenId);
            emit AuctionFinalized(listingId, address(0), 0);
        } else {
            // Transition winning bid into Funded escrow with 3-day delivery/confirmation window
            l.status = EscrowStatus.Funded;
            l.price = l.escrowedAmount;
            l.deadline = uint64(block.timestamp) + 3 days;
            emit AuctionFinalized(listingId, l.buyer, l.escrowedAmount);
        }
    }

    // ==================== REVIEWS & DISPUTES ====================

    function submitReview(
        uint256 listingId,
        uint8 rating,
        string calldata comment
    ) external whenNotPaused {
        Listing storage l = _getExistingListing(listingId);
        if (msg.sender != l.buyer) revert NotBuyer(msg.sender);
        if (l.status != EscrowStatus.Completed) revert InvalidStatus(l.status);
        if (l.reviewed) revert AlreadyReviewed();

        l.reviewed = true;
        bytes32 txRef = keccak256(abi.encodePacked("VERIASSET_DEAL", listingId, l.buyer, l.seller));
        attestationRegistry.recordReview(l.tokenId, l.seller, msg.sender, rating, comment, txRef);

        emit ReviewSubmitted(listingId, l.tokenId, msg.sender, rating);
    }

    function openDispute(uint256 listingId, string calldata evidenceURI) external whenNotPaused {
        Listing storage l = _getExistingListing(listingId);
        if (msg.sender != l.buyer && msg.sender != l.seller) revert NotParticipant(msg.sender);
        if (l.status != EscrowStatus.Funded && l.status != EscrowStatus.Delivered) {
            revert InvalidStatus(l.status);
        }

        l.status = EscrowStatus.Disputed;
        uint256 disputeId = disputeResolution.createDispute(
            listingId,
            l.buyer,
            l.seller,
            l.escrowedAmount,
            evidenceURI
        );
        l.disputeId = disputeId;

        emit DisputeOpened(listingId, disputeId, msg.sender);
    }

    function resolveDisputeFromArbiter(uint256 listingId, uint16 buyerShareBps) external nonReentrant {
        if (msg.sender != address(disputeResolution)) revert OnlyDisputeResolution();
        Listing storage l = _getExistingListing(listingId);
        if (l.status != EscrowStatus.Disputed) revert InvalidStatus(l.status);

        uint256 total = l.escrowedAmount;
        uint256 buyerPayout = (total * uint256(buyerShareBps)) / 10000;
        uint256 sellerPayout = total - buyerPayout;

        if (buyerPayout > 0) {
            pendingWithdrawals[l.buyer] += buyerPayout;
        }
        if (sellerPayout > 0) {
            pendingWithdrawals[l.seller] += sellerPayout;
        }

        if (l.mode == ListingMode.Rent) {
            l.status = buyerShareBps >= 5000 ? EscrowStatus.Refunded : EscrowStatus.Completed;
            assetNFT.safeTransferFrom(address(this), l.seller, l.tokenId);
        } else {
            if (buyerShareBps >= 5000) {
                l.status = EscrowStatus.Refunded;
                assetNFT.safeTransferFrom(address(this), l.seller, l.tokenId);
            } else {
                l.status = EscrowStatus.Completed;
                assetNFT.safeTransferFrom(address(this), l.buyer, l.tokenId);
                _onDealCompleted(l.seller, l.buyer);
            }
        }

        emit DisputeResolved(listingId, buyerShareBps, buyerPayout, sellerPayout);
    }

    // ==================== PULL-PAYMENT WITHDRAWAL ====================

    function withdraw() external nonReentrant {
        uint256 amount = pendingWithdrawals[msg.sender];
        if (amount == 0) revert NothingToWithdraw();

        pendingWithdrawals[msg.sender] = 0;
        (bool success, ) = payable(msg.sender).call{ value: amount }("");
        if (!success) revert TransferFailed();

        emit FundsWithdrawn(msg.sender, amount);
    }

    // ==================== INTERNAL & ADMIN ====================

    function _onDealCompleted(address seller, address buyer) internal {
        attestationRegistry.recordCompletedDeal(seller, buyer);

        if (!reputationSBT.hasBadge(seller, uint8(ReputationSBT.BadgeType.TrustedSeller))) {
            try
                reputationSBT.mintBadge(seller, ReputationSBT.BadgeType.TrustedSeller, "")
            {} catch {}
        }
        if (!reputationSBT.hasBadge(buyer, uint8(ReputationSBT.BadgeType.VerifiedParticipant))) {
            try
                reputationSBT.mintBadge(buyer, ReputationSBT.BadgeType.VerifiedParticipant, "")
            {} catch {}
        }
    }

    function _getExistingListing(uint256 listingId) internal view returns (Listing storage) {
        if (_listings[listingId].listingId == 0) revert InvalidListingId(listingId);
        return _listings[listingId];
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    // ==================== VIEWS ====================

    function totalListings() external view returns (uint256) {
        return _nextListingId - 1;
    }

    function getListing(uint256 listingId) external view returns (Listing memory) {
        return _getExistingListing(listingId);
    }

    function getAllListings() external view returns (Listing[] memory result) {
        uint256 total = _nextListingId - 1;
        result = new Listing[](total);
        for (uint256 i = 0; i < total; i++) {
            result[i] = _listings[i + 1];
        }
    }
}
