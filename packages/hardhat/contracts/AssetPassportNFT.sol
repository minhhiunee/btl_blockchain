// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/token/common/ERC2981.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "./interfaces/IERC4907.sol";

/// @title AssetPassportNFT
/// @notice Digital Product Passport NFT supporting multi-category assets, ERC-4907 rentals,
///         ERC-2981 secondary-sale royalties, custody tracking, pagination, and SHA-256 verification.
contract AssetPassportNFT is ERC721URIStorage, ERC2981, AccessControl, Pausable, IERC4907 {
    bytes32 public constant MARKETPLACE_ROLE = keccak256("MARKETPLACE_ROLE");
    uint96 public constant MAX_ROYALTY_BPS = 1000; // 10%

    enum AssetCategory {
        RealEstate,
        Vehicle,
        Electronics,
        Luxury,
        Digital,
        Other
    }

    struct AssetInfo {
        uint256 tokenId;
        address originalCreator;
        AssetCategory category;
        uint64 createdAt;
        bytes32 documentHash;
    }

    struct UserInfo {
        address user;
        uint64 expires;
    }

    uint256 private _nextTokenId = 1;
    mapping(uint256 => AssetInfo) private _assets;
    mapping(uint256 => UserInfo) private _users;
    mapping(uint256 => address) public custodyDepositor;

    event AssetMinted(
        uint256 indexed tokenId,
        address indexed creator,
        AssetCategory indexed category,
        bytes32 documentHash,
        string tokenURI
    );
    event DocumentHashUpdated(uint256 indexed tokenId, bytes32 newDocumentHash);

    error AssetDoesNotExist(uint256 tokenId);
    error RoyaltyTooHigh(uint96 requestedBps, uint96 maxBps);
    error UnauthorizedOperator(address caller, uint256 tokenId);
    error EmptyTokenURI();

    constructor() ERC721("VeriAsset Passport", "VPASS") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    /// @notice Mint a new Digital Asset Passport NFT.
    function mintAsset(
        string calldata uri,
        AssetCategory category,
        bytes32 documentHash,
        uint96 royaltyBps
    ) external whenNotPaused returns (uint256 tokenId) {
        if (bytes(uri).length == 0) revert EmptyTokenURI();
        if (royaltyBps > MAX_ROYALTY_BPS) revert RoyaltyTooHigh(royaltyBps, MAX_ROYALTY_BPS);

        tokenId = _nextTokenId++;
        _safeMint(msg.sender, tokenId);
        _setTokenURI(tokenId, uri);

        if (royaltyBps > 0) {
            _setTokenRoyalty(tokenId, msg.sender, royaltyBps);
        }

        _assets[tokenId] = AssetInfo({
            tokenId: tokenId,
            originalCreator: msg.sender,
            category: category,
            createdAt: uint64(block.timestamp),
            documentHash: documentHash
        });

        emit AssetMinted(tokenId, msg.sender, category, documentHash, uri);
    }

    /// @notice Update the document hash attached to an asset (only owner or approved).
    function updateDocumentHash(uint256 tokenId, bytes32 newDocumentHash) external whenNotPaused {
        if (!_exists(tokenId)) revert AssetDoesNotExist(tokenId);
        if (!_isApprovedOrOwner(msg.sender, tokenId)) revert UnauthorizedOperator(msg.sender, tokenId);

        _assets[tokenId].documentHash = newDocumentHash;
        emit DocumentHashUpdated(tokenId, newDocumentHash);
    }

    /// @notice Proof-of-Existence check: verify if a document SHA-256 hash matches the onchain record.
    function verifyDocumentHash(uint256 tokenId, bytes32 documentHash) external view returns (bool) {
        if (!_exists(tokenId)) revert AssetDoesNotExist(tokenId);
        return documentHash != bytes32(0) && _assets[tokenId].documentHash == documentHash;
    }

    /// @notice Returns the true owner even when the NFT is temporarily held in Marketplace custody.
    function beneficialOwnerOf(uint256 tokenId) external view returns (address) {
        if (!_exists(tokenId)) revert AssetDoesNotExist(tokenId);
        address depositor = custodyDepositor[tokenId];
        return depositor != address(0) ? depositor : ownerOf(tokenId);
    }

    /// @notice ERC-4907: Set a temporary renter/user and expiry timestamp.
    function setUser(uint256 tokenId, address user, uint64 expires) public override whenNotPaused {
        if (!_exists(tokenId)) revert AssetDoesNotExist(tokenId);
        if (!_isApprovedOrOwner(msg.sender, tokenId) && !hasRole(MARKETPLACE_ROLE, msg.sender)) {
            revert UnauthorizedOperator(msg.sender, tokenId);
        }

        _users[tokenId] = UserInfo({ user: user, expires: expires });
        emit UpdateUser(tokenId, user, expires);
    }

    /// @notice ERC-4907: Returns active user address, or address(0) if expired.
    function userOf(uint256 tokenId) public view override returns (address) {
        if (uint256(_users[tokenId].expires) >= block.timestamp) {
            return _users[tokenId].user;
        }
        return address(0);
    }

    /// @notice ERC-4907: Returns expiration timestamp of current user.
    function userExpires(uint256 tokenId) public view override returns (uint256) {
        return _users[tokenId].expires;
    }

    function totalAssets() external view returns (uint256) {
        return _nextTokenId - 1;
    }

    function getAssetInfo(uint256 tokenId) external view returns (AssetInfo memory) {
        if (!_exists(tokenId)) revert AssetDoesNotExist(tokenId);
        return _assets[tokenId];
    }

    function getAllAssets() external view returns (AssetInfo[] memory result) {
        uint256 total = _nextTokenId - 1;
        result = new AssetInfo[](total);
        for (uint256 i = 0; i < total; i++) {
            result[i] = _assets[i + 1];
        }
    }

    /// @notice Paginated asset reader to avoid RPC/gas blowups at scale.
    function getAssetsPaginated(
        uint256 offset,
        uint256 limit
    ) external view returns (AssetInfo[] memory items, uint256 total) {
        total = _nextTokenId - 1;
        if (offset >= total || limit == 0) {
            return (new AssetInfo[](0), total);
        }
        uint256 count = total - offset;
        if (count > limit) {
            count = limit;
        }
        items = new AssetInfo[](count);
        for (uint256 i = 0; i < count; i++) {
            items[i] = _assets[offset + i + 1];
        }
    }

    function getAssetsByOwner(address owner) external view returns (AssetInfo[] memory) {
        uint256 total = _nextTokenId - 1;
        uint256 count = 0;
        for (uint256 i = 1; i <= total; i++) {
            if (_exists(i) && ownerOf(i) == owner) {
                count++;
            }
        }
        AssetInfo[] memory result = new AssetInfo[](count);
        uint256 idx = 0;
        for (uint256 i = 1; i <= total; i++) {
            if (_exists(i) && ownerOf(i) == owner) {
                result[idx++] = _assets[i];
            }
        }
        return result;
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 tokenId,
        uint256 batchSize
    ) internal override {
        super._beforeTokenTransfer(from, to, tokenId, batchSize);
        if (from != address(0) && to != address(0)) {
            if (hasRole(MARKETPLACE_ROLE, to)) {
                custodyDepositor[tokenId] = from;
            } else if (custodyDepositor[tokenId] != address(0)) {
                delete custodyDepositor[tokenId];
            }
        }
        if (from != to && _users[tokenId].user != address(0)) {
            delete _users[tokenId];
            emit UpdateUser(tokenId, address(0), 0);
        }
    }

    function _burn(uint256 tokenId) internal override(ERC721URIStorage) {
        super._burn(tokenId);
        _resetTokenRoyalty(tokenId);
    }

    function supportsInterface(
        bytes4 interfaceId
    ) public view override(ERC721URIStorage, ERC2981, AccessControl) returns (bool) {
        return interfaceId == type(IERC4907).interfaceId || super.supportsInterface(interfaceId);
    }
}
