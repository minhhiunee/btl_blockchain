// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./AssetPassportNFT.sol";
import "./AssetAttestationRegistry.sol";
import "./ReputationSBT.sol";
import "./DisputeResolution.sol";

/// @title AssetMarketplaceEscrow
/// @notice Hardened marketplace supporting ETH & ERC-20 Sale Escrow, ERC-4907 Rental with Inspection Window,
///         English Auctions with Anti-Sniping & 5% Min Increment, ERC-2981 Royalties,
///         Protocol Fees, Pull-Payment & Pull-NFT Withdrawals, Verified Reviews,
///         SBT Anti-Wash Thresholds, and Deadlock-Safe Dispute Resolution.
contract AssetMarketplaceEscrow is ReentrancyGuard, Pausable, AccessControl, IERC721Receiver {
    using SafeERC20 for IERC20;

    uint64 public constant MIN_ESCROW_DURATION = 1 days;
    uint64 public constant MAX_ESCROW_DURATION = 90 days;
    uint64 public constant INSPECTION_WINDOW = 2 days;
    uint64 public constant RENTAL_INSPECTION_WINDOW = 1 days;
    uint64 public constant AUCTION_EXTENSION_WINDOW = 10 minutes;
    uint16 public constant AUCTION_MIN_INCREMENT_BPS = 500; // 5%
    uint16 public constant MAX_PROTOCOL_FEE_BPS = 500; // 5%
    uint256 public constant MIN_SBT_DEAL_VALUE = 0.05 ether;
    mapping(address => uint256) public minimumBadgeValue;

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
        Cancelled,
        CheckoutRequested
    }

    struct Listing {
        uint256 listingId;
        uint256 tokenId;
        address seller;
        ListingMode mode;
        EscrowStatus status;
        bool reviewed;
        address buyer;
        uint64 createdAt;
        uint64 deadline;
        uint64 rentalExpires;
        uint32 maxRentDays;
        address paymentToken;
        uint256 price;
        uint256 securityDeposit;
        uint256 escrowedAmount;
        uint256 disputeId;
    }

    AssetPassportNFT public immutable assetNFT;
    AssetAttestationRegistry public immutable attestationRegistry;
    ReputationSBT public immutable reputationSBT;
    DisputeResolution public immutable disputeResolution;

    address public feeRecipient;
    uint16 public protocolFeeBps = 50; // 0.5%

    uint256 private _nextListingId = 1;
    mapping(uint256 => Listing) private _listings;
    mapping(uint256 => uint256) public activeListingByToken;
    mapping(address => uint256) public pendingWithdrawals;
    mapping(address => mapping(address => uint256)) public pendingTokenWithdrawals;
    mapping(uint256 => address) public claimableNFT;

    event AssetListed(
        uint256 indexed listingId,
        uint256 indexed tokenId,
        address indexed seller,
        ListingMode mode,
        uint256 price,
        address paymentToken
    );
    event PurchaseFunded(uint256 indexed listingId, address indexed buyer, uint256 amount, uint64 deadline);
    event MarkedDelivered(uint256 indexed listingId, address indexed seller, uint64 inspectionDeadline);
    event EscrowCompleted(uint256 indexed listingId, address indexed seller, address indexed buyer, uint256 amount);
    event RefundClaimedAfterTimeout(uint256 indexed listingId, address indexed buyer, uint256 amount);
    event ListingCancelled(uint256 indexed listingId, address indexed seller);
    event AssetRented(
        uint256 indexed listingId,
        address indexed renter,
        uint32 numDays,
        uint64 rentalExpires,
        uint256 totalPaid
    );
    event RentalCheckoutRequested(uint256 indexed listingId, address indexed requestedBy, uint64 inspectionDeadline);
    event RentalCompleted(uint256 indexed listingId, address indexed renter, uint256 rentalFee, uint256 depositRefunded);
    event BidPlaced(uint256 indexed listingId, address indexed bidder, uint256 amount, uint64 deadline);
    event AuctionFinalized(uint256 indexed listingId, address indexed winner, uint256 winningBid);
    event DisputeOpened(uint256 indexed listingId, uint256 indexed disputeId, address indexed openedBy);
    event DisputeResolved(uint256 indexed listingId, uint16 buyerShareBps, uint256 buyerPayout, uint256 sellerPayout);
    event ReviewSubmitted(uint256 indexed listingId, uint256 indexed tokenId, address indexed reviewer, uint8 rating);
    event FundsWithdrawn(address indexed recipient, uint256 amount);
    event TokenFundsWithdrawn(address indexed recipient, address indexed token, uint256 amount);
    event NFTClaimQueued(uint256 indexed tokenId, address indexed recipient);
    event NFTClaimed(uint256 indexed tokenId, address indexed recipient);
    event ProtocolFeeUpdated(address indexed feeRecipient, uint16 feeBps);

    error ZeroAddress();
    error FeeTooHigh(uint16 feeBps);
    error InvalidListingId(uint256 listingId);
    error InvalidPrice();
    error InvalidDuration();
    error InvalidPaymentToken();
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
    error DeliveryDeadlinePassed();
    error DisputeWindowClosed();
    error RentalStillActive();
    error InvalidRentDays(uint32 numDays, uint32 maxDays);
    error AlreadyReviewed();
    error OnlyDisputeResolution();
    error NothingToWithdraw();
    error NothingToClaim();
    error TransferFailed();

    constructor(
        address _assetNFT,
        address _attestationRegistry,
        address _reputationSBT,
        address _disputeResolution
    ) {
        if (
            _assetNFT == address(0) ||
            _attestationRegistry == address(0) ||
            _reputationSBT == address(0) ||
            _disputeResolution == address(0)
        ) {
            revert ZeroAddress();
        }
        assetNFT = AssetPassportNFT(_assetNFT);
        attestationRegistry = AssetAttestationRegistry(_attestationRegistry);
        reputationSBT = ReputationSBT(_reputationSBT);
        disputeResolution = DisputeResolution(_disputeResolution);
        minimumBadgeValue[address(0)] = MIN_SBT_DEAL_VALUE;
        feeRecipient = msg.sender;
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /// @notice Thresholds use each currency's raw units; zero disables badges for that currency.
    function setMinimumBadgeValue(address token, uint256 amount) external onlyRole(DEFAULT_ADMIN_ROLE) {
        minimumBadgeValue[token] = amount;
    }

    function setProtocolFee(address _feeRecipient, uint16 _feeBps) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_feeRecipient == address(0)) revert ZeroAddress();
        if (_feeBps > MAX_PROTOCOL_FEE_BPS) revert FeeTooHigh(_feeBps);
        feeRecipient = _feeRecipient;
        protocolFeeBps = _feeBps;
        emit ProtocolFeeUpdated(_feeRecipient, _feeBps);
    }

    function onERC721Received(
        address,
        address,
        uint256,
        bytes calldata
    ) external pure override returns (bytes4) {
        return IERC721Receiver.onERC721Received.selector;
    }

    // ==================== SALE ESCROW (ETH & ERC-20) ====================

    function listAssetForSale(
        uint256 tokenId,
        uint256 price,
        uint64 escrowDuration
    ) external whenNotPaused returns (uint256 listingId) {
        return _createSaleListing(tokenId, address(0), price, escrowDuration);
    }

    function listAssetForSaleWithToken(
        uint256 tokenId,
        address paymentToken,
        uint256 price,
        uint64 escrowDuration
    ) external whenNotPaused returns (uint256 listingId) {
        if (paymentToken == address(0)) revert InvalidPaymentToken();
        return _createSaleListing(tokenId, paymentToken, price, escrowDuration);
    }

    function _createSaleListing(
        uint256 tokenId,
        address paymentToken,
        uint256 price,
        uint64 escrowDuration
    ) internal returns (uint256 listingId) {
        if (price == 0) revert InvalidPrice();
        if (escrowDuration < MIN_ESCROW_DURATION || escrowDuration > MAX_ESCROW_DURATION) {
            revert InvalidDuration();
        }

        assetNFT.transferFrom(msg.sender, address(this), tokenId);

        listingId = _nextListingId++;
        _listings[listingId] = Listing({
            listingId: listingId,
            tokenId: tokenId,
            seller: msg.sender,
            mode: ListingMode.Sale,
            status: EscrowStatus.Listed,
            reviewed: false,
            buyer: address(0),
            createdAt: uint64(block.timestamp),
            deadline: escrowDuration,
            rentalExpires: 0,
            maxRentDays: 0,
            paymentToken: paymentToken,
            price: price,
            securityDeposit: 0,
            escrowedAmount: 0,
            disputeId: 0
        });
        activeListingByToken[tokenId] = listingId;

        emit AssetListed(listingId, tokenId, msg.sender, ListingMode.Sale, price, paymentToken);
    }

    function fundPurchase(uint256 listingId) external payable whenNotPaused nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Sale) revert InvalidMode(ListingMode.Sale, l.mode);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (l.paymentToken != address(0)) revert InvalidPaymentToken();
        if (msg.sender == l.seller) revert SellerCannotBuyOwnAsset();
        if (msg.value != l.price) revert IncorrectPaymentAmount(msg.value, l.price);

        l.buyer = msg.sender;
        l.escrowedAmount = msg.value;
        l.status = EscrowStatus.Funded;
        l.deadline = uint64(block.timestamp) + l.deadline;

        emit PurchaseFunded(listingId, msg.sender, msg.value, l.deadline);
    }

    function fundPurchaseWithToken(uint256 listingId) external whenNotPaused nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Sale) revert InvalidMode(ListingMode.Sale, l.mode);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (l.paymentToken == address(0)) revert InvalidPaymentToken();
        if (msg.sender == l.seller) revert SellerCannotBuyOwnAsset();

        l.buyer = msg.sender;
        l.escrowedAmount = l.price;
        l.status = EscrowStatus.Funded;
        l.deadline = uint64(block.timestamp) + l.deadline;

        IERC20(l.paymentToken).safeTransferFrom(msg.sender, address(this), l.price);

        emit PurchaseFunded(listingId, msg.sender, l.price, l.deadline);
    }

    function markDelivered(uint256 listingId) external {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Sale && l.mode != ListingMode.Auction) {
            revert InvalidMode(ListingMode.Sale, l.mode);
        }
        if (msg.sender != l.seller) revert NotSeller(msg.sender);
        if (l.status != EscrowStatus.Funded) revert InvalidStatus(l.status);

        if (block.timestamp >= l.deadline) revert DeliveryDeadlinePassed();

        l.status = EscrowStatus.Delivered;
        l.deadline = uint64(block.timestamp) + INSPECTION_WINDOW;

        emit MarkedDelivered(listingId, msg.sender, l.deadline);
    }

    /// @notice Escape hatch: buyer reclaims 100% escrowed funds if seller fails to markDelivered before delivery deadline.
    function claimRefundAfterTimeout(uint256 listingId) external nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Sale && l.mode != ListingMode.Auction) {
            revert InvalidMode(ListingMode.Sale, l.mode);
        }
        if (msg.sender != l.buyer) revert NotBuyer(msg.sender);
        if (l.status != EscrowStatus.Funded) revert InvalidStatus(l.status);
        if (block.timestamp < l.deadline) revert DeadlineNotReached();

        l.status = EscrowStatus.Refunded;
        uint256 refund = l.escrowedAmount;
        _creditFunds(l.buyer, l.paymentToken, refund);
        activeListingByToken[l.tokenId] = 0;

        _deliverNFT(l.tokenId, l.seller);
        emit RefundClaimedAfterTimeout(listingId, l.buyer, refund);
    }

    function confirmReceipt(uint256 listingId) external nonReentrant {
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
        activeListingByToken[l.tokenId] = 0;

        _settlePayoutWithRoyalty(l.tokenId, l.seller, l.paymentToken, payout);
        _deliverNFT(l.tokenId, l.buyer);
        _onDealCompleted(l.seller, l.buyer, l.paymentToken, payout);

        emit EscrowCompleted(listingId, l.seller, l.buyer, payout);
    }

    function cancelListing(uint256 listingId) external nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (msg.sender != l.seller) revert NotSeller(msg.sender);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (l.mode == ListingMode.Auction && l.buyer != address(0)) revert InvalidStatus(l.status);

        l.status = EscrowStatus.Cancelled;
        activeListingByToken[l.tokenId] = 0;
        _deliverNFT(l.tokenId, l.seller);

        emit ListingCancelled(listingId, msg.sender);
    }

    // ==================== RENTAL (ERC-4907 + INSPECTION WINDOW) ====================

    function listAssetForRent(
        uint256 tokenId,
        uint256 pricePerDay,
        uint256 securityDeposit,
        uint32 maxRentDays
    ) external whenNotPaused returns (uint256 listingId) {
        if (pricePerDay == 0) revert InvalidPrice();
        if (maxRentDays == 0) revert InvalidDuration();

        assetNFT.transferFrom(msg.sender, address(this), tokenId);

        listingId = _nextListingId++;
        _listings[listingId] = Listing({
            listingId: listingId,
            tokenId: tokenId,
            seller: msg.sender,
            mode: ListingMode.Rent,
            status: EscrowStatus.Listed,
            reviewed: false,
            buyer: address(0),
            createdAt: uint64(block.timestamp),
            deadline: 0,
            rentalExpires: 0,
            maxRentDays: maxRentDays,
            paymentToken: address(0),
            price: pricePerDay,
            securityDeposit: securityDeposit,
            escrowedAmount: 0,
            disputeId: 0
        });
        activeListingByToken[tokenId] = listingId;

        emit AssetListed(listingId, tokenId, msg.sender, ListingMode.Rent, pricePerDay, address(0));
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

    /// @notice Step 1 of rental checkout: revokes ERC-4907 access and opens RENTAL_INSPECTION_WINDOW for landlord.
    function requestRentalCheckout(uint256 listingId) external nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Rent) revert InvalidMode(ListingMode.Rent, l.mode);
        if (l.status != EscrowStatus.Funded) revert InvalidStatus(l.status);

        if (msg.sender == l.buyer) {
            // Renter may initiate checkout anytime
        } else if (msg.sender == l.seller) {
            if (block.timestamp < l.rentalExpires) revert RentalStillActive();
        } else {
            revert NotParticipant(msg.sender);
        }

        l.status = EscrowStatus.CheckoutRequested;
        l.deadline = uint64(block.timestamp) + RENTAL_INSPECTION_WINDOW;

        try assetNFT.setUser(l.tokenId, address(0), 0) {} catch {}

        emit RentalCheckoutRequested(listingId, msg.sender, l.deadline);
    }

    /// @notice Step 2 of rental checkout: landlord confirms undamaged return anytime,
    ///         or renter claims deposit if landlord fails to inspect/dispute within RENTAL_INSPECTION_WINDOW.
    function completeRental(uint256 listingId) external nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Rent) revert InvalidMode(ListingMode.Rent, l.mode);

        if (l.status == EscrowStatus.CheckoutRequested) {
            if (msg.sender == l.seller) {
                // Landlord approves inspection anytime
            } else if (msg.sender == l.buyer) {
                if (block.timestamp < l.deadline) revert DeadlineNotReached();
            } else {
                revert NotParticipant(msg.sender);
            }
        } else if (l.status == EscrowStatus.Funded) {
            if (msg.sender != l.seller) revert NotSeller(msg.sender);
            if (block.timestamp < l.rentalExpires) revert RentalStillActive();
        } else {
            revert InvalidStatus(l.status);
        }

        l.status = EscrowStatus.Completed;
        uint256 deposit = l.securityDeposit;
        uint256 rentalFee = l.escrowedAmount - deposit;
        activeListingByToken[l.tokenId] = 0;

        if (rentalFee > 0) {
            _settlePayoutWithRoyalty(l.tokenId, l.seller, address(0), rentalFee);
        }
        if (deposit > 0) {
            _creditFunds(l.buyer, address(0), deposit);
        }

        _deliverNFT(l.tokenId, l.seller);
        _onDealCompleted(l.seller, l.buyer, address(0), rentalFee);

        emit RentalCompleted(listingId, l.buyer, rentalFee, deposit);
    }

    // ==================== ENGLISH AUCTION (5% INCREMENT + ANTI-SNIPING) ====================

    function listAssetForAuction(
        uint256 tokenId,
        uint256 reservePrice,
        uint64 duration
    ) external whenNotPaused returns (uint256 listingId) {
        if (reservePrice == 0) revert InvalidPrice();
        if (duration < MIN_ESCROW_DURATION || duration > MAX_ESCROW_DURATION) {
            revert InvalidDuration();
        }

        assetNFT.transferFrom(msg.sender, address(this), tokenId);

        listingId = _nextListingId++;
        _listings[listingId] = Listing({
            listingId: listingId,
            tokenId: tokenId,
            seller: msg.sender,
            mode: ListingMode.Auction,
            status: EscrowStatus.Listed,
            reviewed: false,
            buyer: address(0),
            createdAt: uint64(block.timestamp),
            deadline: uint64(block.timestamp) + duration,
            rentalExpires: 0,
            maxRentDays: 0,
            paymentToken: address(0),
            price: reservePrice,
            securityDeposit: 0,
            escrowedAmount: 0,
            disputeId: 0
        });
        activeListingByToken[tokenId] = listingId;

        emit AssetListed(listingId, tokenId, msg.sender, ListingMode.Auction, reservePrice, address(0));
    }

    function placeBid(uint256 listingId) external payable whenNotPaused nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Auction) revert InvalidMode(ListingMode.Auction, l.mode);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (block.timestamp >= l.deadline) revert AuctionEnded();
        if (msg.sender == l.seller) revert SellerCannotBuyOwnAsset();

        uint256 minRequired;
        if (l.buyer == address(0)) {
            minRequired = l.price;
        } else {
            uint256 minInc = (l.escrowedAmount * AUCTION_MIN_INCREMENT_BPS) / 10000;
            if (minInc == 0) minInc = 1;
            minRequired = l.escrowedAmount + minInc;
        }
        if (msg.value < minRequired) revert BidTooLow(msg.value, minRequired);

        address previousBidder = l.buyer;
        uint256 previousBid = l.escrowedAmount;

        l.buyer = msg.sender;
        l.escrowedAmount = msg.value;

        if (l.deadline - block.timestamp < AUCTION_EXTENSION_WINDOW) {
            l.deadline = uint64(block.timestamp) + AUCTION_EXTENSION_WINDOW;
        }

        if (previousBidder != address(0) && previousBid > 0) {
            _creditFunds(previousBidder, address(0), previousBid);
        }

        emit BidPlaced(listingId, msg.sender, msg.value, l.deadline);
    }

    function finalizeAuction(uint256 listingId) external nonReentrant {
        Listing storage l = _getExistingListing(listingId);
        if (l.mode != ListingMode.Auction) revert InvalidMode(ListingMode.Auction, l.mode);
        if (l.status != EscrowStatus.Listed) revert InvalidStatus(l.status);
        if (block.timestamp < l.deadline) revert AuctionStillRunning();

        if (l.buyer == address(0)) {
            l.status = EscrowStatus.Cancelled;
            activeListingByToken[l.tokenId] = 0;
            _deliverNFT(l.tokenId, l.seller);
            emit AuctionFinalized(listingId, address(0), 0);
        } else {
            l.status = EscrowStatus.Funded;
            l.price = l.escrowedAmount;
            l.deadline = uint64(block.timestamp) + 3 days;
            emit AuctionFinalized(listingId, l.buyer, l.escrowedAmount);
        }
    }

    // ==================== REVIEWS & DISPUTES ====================

    function submitReview(uint256 listingId, uint8 rating, string calldata comment) external {
        Listing storage l = _getExistingListing(listingId);
        if (msg.sender != l.buyer) revert NotBuyer(msg.sender);
        if (l.status != EscrowStatus.Completed) revert InvalidStatus(l.status);
        if (l.reviewed) revert AlreadyReviewed();

        l.reviewed = true;
        bytes32 txRef = keccak256(abi.encodePacked("VERIASSET_DEAL", listingId, l.buyer, l.seller));
        attestationRegistry.recordReview(l.tokenId, l.seller, msg.sender, rating, comment, txRef);

        emit ReviewSubmitted(listingId, l.tokenId, msg.sender, rating);
    }

    function openDispute(uint256 listingId, string calldata evidenceURI) external {
        Listing storage l = _getExistingListing(listingId);
        if (msg.sender != l.buyer && msg.sender != l.seller) revert NotParticipant(msg.sender);
        if (
            l.status != EscrowStatus.Funded &&
            l.status != EscrowStatus.Delivered &&
            l.status != EscrowStatus.CheckoutRequested
        ) {
            revert InvalidStatus(l.status);
        }
        if (
            (l.status == EscrowStatus.Delivered || l.status == EscrowStatus.CheckoutRequested) &&
            block.timestamp >= l.deadline
        ) {
            revert DisputeWindowClosed();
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
        activeListingByToken[l.tokenId] = 0;

        if (buyerPayout > 0) {
            _creditFunds(l.buyer, l.paymentToken, buyerPayout);
        }

        if (l.mode == ListingMode.Rent) {
            l.status = buyerShareBps >= 5000 ? EscrowStatus.Refunded : EscrowStatus.Completed;
            if (sellerPayout > 0) {
                _creditFunds(l.seller, l.paymentToken, sellerPayout);
            }
            _deliverNFT(l.tokenId, l.seller);
        } else {
            if (buyerShareBps >= 5000) {
                l.status = EscrowStatus.Refunded;
                if (sellerPayout > 0) {
                    _creditFunds(l.seller, l.paymentToken, sellerPayout);
                }
                _deliverNFT(l.tokenId, l.seller);
            } else {
                l.status = EscrowStatus.Completed;
                if (sellerPayout > 0) {
                    _settlePayoutWithRoyalty(l.tokenId, l.seller, l.paymentToken, sellerPayout);
                }
                _deliverNFT(l.tokenId, l.buyer);
                _onDealCompleted(l.seller, l.buyer, l.paymentToken, sellerPayout);
            }
        }

        emit DisputeResolved(listingId, buyerShareBps, buyerPayout, sellerPayout);
    }

    // ==================== PULL-PAYMENT & PULL-NFT WITHDRAWALS ====================

    function withdraw() external nonReentrant {
        uint256 amount = pendingWithdrawals[msg.sender];
        if (amount == 0) revert NothingToWithdraw();

        pendingWithdrawals[msg.sender] = 0;
        (bool success, ) = payable(msg.sender).call{ value: amount }("");
        if (!success) revert TransferFailed();

        emit FundsWithdrawn(msg.sender, amount);
    }

    function withdrawToken(address token) external nonReentrant {
        if (token == address(0)) revert InvalidPaymentToken();
        uint256 amount = pendingTokenWithdrawals[msg.sender][token];
        if (amount == 0) revert NothingToWithdraw();

        pendingTokenWithdrawals[msg.sender][token] = 0;
        IERC20(token).safeTransfer(msg.sender, amount);

        emit TokenFundsWithdrawn(msg.sender, token, amount);
    }

    function claimNFT(uint256 tokenId) external nonReentrant {
        address recipient = claimableNFT[tokenId];
        if (recipient == address(0) || recipient != msg.sender) revert NothingToClaim();

        claimableNFT[tokenId] = address(0);
        assetNFT.transferFrom(address(this), msg.sender, tokenId);

        emit NFTClaimed(tokenId, msg.sender);
    }

    // ==================== INTERNAL & ADMIN ====================

    function _creditFunds(address recipient, address token, uint256 amount) internal {
        if (token == address(0)) {
            pendingWithdrawals[recipient] += amount;
        } else {
            pendingTokenWithdrawals[recipient][token] += amount;
        }
    }

    function _deliverNFT(uint256 tokenId, address recipient) internal {
        try assetNFT.safeTransferFrom(address(this), recipient, tokenId) {} catch {
            claimableNFT[tokenId] = recipient;
            emit NFTClaimQueued(tokenId, recipient);
        }
    }

    function _settlePayoutWithRoyalty(
        uint256 tokenId,
        address seller,
        address token,
        uint256 grossAmount
    ) internal {
        uint256 fee = (grossAmount * uint256(protocolFeeBps)) / 10000;
        if (fee > 0 && feeRecipient != address(0)) {
            _creditFunds(feeRecipient, token, fee);
        }
        uint256 afterFee = grossAmount - fee;

        (address royaltyReceiver, uint256 royaltyAmount) = assetNFT.royaltyInfo(tokenId, afterFee);
        if (royaltyAmount > 0 && royaltyReceiver != address(0) && royaltyReceiver != seller) {
            if (royaltyAmount > afterFee) royaltyAmount = afterFee;
            _creditFunds(royaltyReceiver, token, royaltyAmount);
            _creditFunds(seller, token, afterFee - royaltyAmount);
        } else {
            _creditFunds(seller, token, afterFee);
        }
    }

    function _onDealCompleted(address seller, address buyer, address token, uint256 dealValue) internal {
        attestationRegistry.recordCompletedDeal(seller, buyer);

        uint256 threshold = minimumBadgeValue[token];
        if (threshold == 0 || dealValue < threshold) {
            return;
        }

        if (!reputationSBT.hasBadge(seller, uint8(ReputationSBT.BadgeType.TrustedSeller))) {
            try reputationSBT.mintBadge(seller, ReputationSBT.BadgeType.TrustedSeller, "") {} catch {}
        }
        if (!reputationSBT.hasBadge(buyer, uint8(ReputationSBT.BadgeType.VerifiedParticipant))) {
            try reputationSBT.mintBadge(buyer, ReputationSBT.BadgeType.VerifiedParticipant, "") {} catch {}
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

    function getListingSellerByToken(uint256 tokenId) external view returns (address) {
        uint256 listingId = activeListingByToken[tokenId];
        if (listingId == 0) return address(0);
        return _listings[listingId].seller;
    }

    function getAllListings() external view returns (Listing[] memory result) {
        uint256 total = _nextListingId - 1;
        result = new Listing[](total);
        for (uint256 i = 0; i < total; i++) {
            result[i] = _listings[i + 1];
        }
    }

    function getListingsPaginated(uint256 offset, uint256 limit) external view returns (Listing[] memory result) {
        uint256 total = _nextListingId - 1;
        if (offset >= total || limit == 0) {
            return new Listing[](0);
        }
        uint256 end = offset + limit;
        if (end > total) end = total;
        uint256 count = end - offset;
        result = new Listing[](count);
        for (uint256 i = 0; i < count; i++) {
            result[i] = _listings[offset + i + 1];
        }
    }
}
