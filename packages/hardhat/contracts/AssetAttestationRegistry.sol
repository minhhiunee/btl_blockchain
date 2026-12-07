// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/access/AccessControl.sol";
import "./AssetPassportNFT.sol";

/// @title AssetAttestationRegistry
/// @notice Onchain EAS-style attestation registry for category-scoped asset verification,
///         lifecycle maintenance logs, and verified post-escrow buyer reviews.
contract AssetAttestationRegistry is AccessControl {
    bytes32 public constant MARKETPLACE_ROLE = keccak256("MARKETPLACE_ROLE");

    enum AttestationType {
        OwnershipVerified,
        AuthenticityVerified,
        InspectionPassed,
        MaintenanceLog,
        TransactionReview
    }

    struct Attestation {
        bytes32 uid;
        uint256 assetId;
        address attester;
        AttestationType attType;
        uint8 rating;
        uint64 timestamp;
        bool revoked;
        address subject;
        bytes32 refUID;
        bytes32 dataHash;
        string summary;
    }

    struct UserReputation {
        uint256 completedDeals;
        uint256 totalReviews;
        uint256 totalScore;
    }

    struct VerifierInfo {
        address account;
        string orgName;
        uint8[] categories;
        bool active;
    }

    AssetPassportNFT public immutable assetNFT;
    uint256 private _nonce;

    mapping(address => string) public verifierOrgName;
    mapping(address => bool) public isRegisteredVerifier;
    mapping(address => mapping(uint8 => bool)) public isCategoryVerifier;
    mapping(address => uint8[]) private _verifierCategories;
    address[] private _verifierList;

    mapping(bytes32 => Attestation) public attestations;
    mapping(uint256 => bytes32[]) private _assetAttestationIds;
    mapping(uint256 => uint256) public activeVerificationCount;
    mapping(address => UserReputation) private _userReputation;

    event VerifierRegistered(address indexed verifier, string orgName, uint8[] categories);
    event VerifierRevoked(address indexed verifier);
    event AttestationIssued(
        bytes32 indexed uid,
        uint256 indexed assetId,
        AttestationType indexed attType,
        address attester,
        address subject,
        string summary
    );
    event AttestationRevoked(bytes32 indexed uid, address indexed revokedBy);

    error ZeroAddress();
    error InvalidVerifierAddress();
    error EmptyOrgName();
    error UnauthorizedCategoryVerifier(address verifier, uint8 category);
    error InvalidAttestationTypeForVerifier();
    error AttestationNotFound(bytes32 uid);
    error AttestationAlreadyRevoked(bytes32 uid);
    error NotAttesterOrAdmin(address caller);
    error InvalidRating(uint8 rating);
    error InvalidDocumentHash();

    constructor(address assetNFTAddress) {
        if (assetNFTAddress == address(0)) revert ZeroAddress();
        assetNFT = AssetPassportNFT(assetNFTAddress);
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /// @notice Register or update a category-authorized verifier organization.
    function registerVerifier(
        address verifier,
        string calldata orgName,
        uint8[] calldata categories
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (verifier == address(0)) revert InvalidVerifierAddress();
        if (bytes(orgName).length == 0) revert EmptyOrgName();

        if (!isRegisteredVerifier[verifier]) {
            _verifierList.push(verifier);
            isRegisteredVerifier[verifier] = true;
        } else {
            uint8[] memory prevCats = _verifierCategories[verifier];
            for (uint256 i = 0; i < prevCats.length; i++) {
                isCategoryVerifier[verifier][prevCats[i]] = false;
            }
            delete _verifierCategories[verifier];
        }

        verifierOrgName[verifier] = orgName;
        for (uint256 i = 0; i < categories.length; i++) {
            isCategoryVerifier[verifier][categories[i]] = true;
            _verifierCategories[verifier].push(categories[i]);
        }

        emit VerifierRegistered(verifier, orgName, categories);
    }

    /// @notice Deactivate a verifier across all categories.
    function revokeVerifier(address verifier) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (!isRegisteredVerifier[verifier]) revert InvalidVerifierAddress();
        uint8[] memory prevCats = _verifierCategories[verifier];
        for (uint256 i = 0; i < prevCats.length; i++) {
            isCategoryVerifier[verifier][prevCats[i]] = false;
        }
        delete _verifierCategories[verifier];
        isRegisteredVerifier[verifier] = false;
        emit VerifierRevoked(verifier);
    }

    /// @notice Issue a verification or maintenance attestation for an asset.
    ///         Uses beneficialOwnerOf so assets held in escrow still credit the real seller.
    function issueVerification(
        uint256 assetId,
        AttestationType attType,
        bytes32 dataHash,
        string calldata summary
    ) external returns (bytes32 uid) {
        if (attType == AttestationType.TransactionReview) {
            revert InvalidAttestationTypeForVerifier();
        }

        AssetPassportNFT.AssetInfo memory info = assetNFT.getAssetInfo(assetId);
        uint8 category = uint8(info.category);
        if (!isCategoryVerifier[msg.sender][category]) {
            revert UnauthorizedCategoryVerifier(msg.sender, category);
        }

        if (attType != AttestationType.MaintenanceLog &&
            (dataHash == bytes32(0) || dataHash != info.documentHash)) revert InvalidDocumentHash();

        address currentBeneficialOwner = assetNFT.beneficialOwnerOf(assetId);
        uid = keccak256(
            abi.encodePacked(assetId, uint8(attType), msg.sender, block.timestamp, _nonce++)
        );

        attestations[uid] = Attestation({
            uid: uid,
            assetId: assetId,
            attester: msg.sender,
            attType: attType,
            rating: 0,
            timestamp: uint64(block.timestamp),
            revoked: false,
            subject: currentBeneficialOwner,
            refUID: bytes32(0),
            dataHash: dataHash,
            summary: summary
        });

        _assetAttestationIds[assetId].push(uid);

        if (
            attType == AttestationType.OwnershipVerified ||
            attType == AttestationType.AuthenticityVerified ||
            attType == AttestationType.InspectionPassed
        ) {
            activeVerificationCount[assetId]++;
        }

        emit AttestationIssued(uid, assetId, attType, msg.sender, currentBeneficialOwner, summary);
    }

    /// @notice Revoke an existing attestation (attester or admin).
    function revokeAttestation(bytes32 uid) external {
        Attestation storage att = attestations[uid];
        if (att.timestamp == 0) revert AttestationNotFound(uid);
        if (att.revoked) revert AttestationAlreadyRevoked(uid);
        if (msg.sender != att.attester && !hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            revert NotAttesterOrAdmin(msg.sender);
        }

        att.revoked = true;
        if (
            att.attType == AttestationType.OwnershipVerified ||
            att.attType == AttestationType.AuthenticityVerified ||
            att.attType == AttestationType.InspectionPassed
        ) {
            if (activeVerificationCount[att.assetId] > 0) {
                activeVerificationCount[att.assetId]--;
            }
        }

        emit AttestationRevoked(uid, msg.sender);
    }

    /// @notice Record a completed deal for both seller and buyer (called by Marketplace).
    function recordCompletedDeal(address seller, address buyer) external onlyRole(MARKETPLACE_ROLE) {
        _userReputation[seller].completedDeals++;
        _userReputation[buyer].completedDeals++;
    }

    /// @notice Record a verified buyer review linked to a completed escrow transaction.
    function recordReview(
        uint256 assetId,
        address seller,
        address reviewer,
        uint8 rating,
        string calldata comment,
        bytes32 txRefUID
    ) external onlyRole(MARKETPLACE_ROLE) returns (bytes32 uid) {
        if (rating < 1 || rating > 5) revert InvalidRating(rating);

        uid = keccak256(
            abi.encodePacked(assetId, seller, reviewer, block.timestamp, _nonce++)
        );

        attestations[uid] = Attestation({
            uid: uid,
            assetId: assetId,
            attester: reviewer,
            attType: AttestationType.TransactionReview,
            rating: rating,
            timestamp: uint64(block.timestamp),
            revoked: false,
            subject: seller,
            refUID: txRefUID,
            dataHash: bytes32(0),
            summary: comment
        });

        _assetAttestationIds[assetId].push(uid);
        _userReputation[seller].totalReviews++;
        _userReputation[seller].totalScore += rating;

        emit AttestationIssued(
            uid,
            assetId,
            AttestationType.TransactionReview,
            reviewer,
            seller,
            comment
        );
    }

    function getAssetAttestations(uint256 assetId) external view returns (Attestation[] memory) {
        bytes32[] storage ids = _assetAttestationIds[assetId];
        Attestation[] memory result = new Attestation[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            result[i] = attestations[ids[i]];
        }
        return result;
    }

    /// @notice Returns true only if the asset holds an active, non-revoked verification
    ///         whose dataHash still matches the asset's current documentHash on AssetPassportNFT.
    function isAssetVerified(uint256 assetId) external view returns (bool) {
        bytes32[] storage ids = _assetAttestationIds[assetId];
        if (ids.length == 0 || activeVerificationCount[assetId] == 0) {
            return false;
        }
        bytes32 currentDocHash = assetNFT.getAssetInfo(assetId).documentHash;
        for (uint256 i = 0; i < ids.length; i++) {
            Attestation storage att = attestations[ids[i]];
            if (att.revoked) continue;
            bool isVerifType = att.attType == AttestationType.OwnershipVerified ||
                att.attType == AttestationType.AuthenticityVerified ||
                att.attType == AttestationType.InspectionPassed;
            if (!isVerifType) continue;
            if (att.attType == AttestationType.OwnershipVerified &&
                att.subject != assetNFT.beneficialOwnerOf(assetId)) continue;
            if (att.dataHash != bytes32(0) && att.dataHash == currentDocHash) {
                return true;
            }
        }
        return false;
    }

    function getUserReputation(address user) external view returns (UserReputation memory) {
        return _userReputation[user];
    }

    function getAllVerifiers() external view returns (VerifierInfo[] memory) {
        VerifierInfo[] memory result = new VerifierInfo[](_verifierList.length);
        for (uint256 i = 0; i < _verifierList.length; i++) {
            address account = _verifierList[i];
            result[i] = VerifierInfo({
                account: account,
                orgName: verifierOrgName[account],
                categories: _verifierCategories[account],
                active: isRegisteredVerifier[account]
            });
        }
        return result;
    }
}
