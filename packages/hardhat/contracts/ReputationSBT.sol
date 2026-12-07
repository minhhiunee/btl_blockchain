// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/access/AccessControl.sol";
import "./interfaces/IERC5192.sol";

/// @title ReputationSBT
/// @notice ERC-5192 Soulbound Reputation Badges earned by trustworthy sellers, verified buyers, and arbiters.
contract ReputationSBT is ERC721URIStorage, AccessControl, IERC5192 {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    enum BadgeType {
        VerifiedParticipant,
        TrustedSeller,
        TopArbitrator
    }

    struct BadgeInfo {
        uint256 tokenId;
        BadgeType badgeType;
        address holder;
        uint64 issuedAt;
    }

    uint256 private _nextTokenId = 1;
    mapping(address => mapping(uint8 => bool)) public hasBadge;
    mapping(uint256 => BadgeInfo) private _badges;
    mapping(address => uint256[]) private _userBadges;

    event BadgeMinted(uint256 indexed tokenId, address indexed recipient, BadgeType badgeType);

    error SoulboundNonTransferable();
    error BadgeAlreadyOwned(address recipient, BadgeType badgeType);
    error BadgeDoesNotExist(uint256 tokenId);
    error ZeroAddress();

    constructor() ERC721("VeriAsset Reputation Badge", "VRBADGE") {
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    function mintBadge(
        address to,
        BadgeType badgeType,
        string calldata uri
    ) external onlyRole(MINTER_ROLE) returns (uint256 tokenId) {
        if (to == address(0)) revert ZeroAddress();
        if (hasBadge[to][uint8(badgeType)]) {
            revert BadgeAlreadyOwned(to, badgeType);
        }

        tokenId = _nextTokenId++;
        hasBadge[to][uint8(badgeType)] = true;
        _badges[tokenId] = BadgeInfo({
            tokenId: tokenId,
            badgeType: badgeType,
            holder: to,
            issuedAt: uint64(block.timestamp)
        });
        _userBadges[to].push(tokenId);

        _safeMint(to, tokenId);
        if (bytes(uri).length > 0) {
            _setTokenURI(tokenId, uri);
        }

        emit Locked(tokenId);
        emit BadgeMinted(tokenId, to, badgeType);
    }

    function locked(uint256 tokenId) external view override returns (bool) {
        if (!_exists(tokenId)) revert BadgeDoesNotExist(tokenId);
        return true;
    }

    function getBadgesOf(address user) external view returns (BadgeInfo[] memory) {
        uint256[] storage ids = _userBadges[user];
        BadgeInfo[] memory result = new BadgeInfo[](ids.length);
        for (uint256 i = 0; i < ids.length; i++) {
            result[i] = _badges[ids[i]];
        }
        return result;
    }

    function approve(address, uint256) public pure override(ERC721, IERC721) {
        revert SoulboundNonTransferable();
    }

    function setApprovalForAll(address, bool) public pure override(ERC721, IERC721) {
        revert SoulboundNonTransferable();
    }

    function _beforeTokenTransfer(
        address from,
        address to,
        uint256 tokenId,
        uint256 batchSize
    ) internal override {
        if (from != address(0) && to != address(0)) {
            revert SoulboundNonTransferable();
        }
        super._beforeTokenTransfer(from, to, tokenId, batchSize);
    }

    function supportsInterface(
        bytes4 interfaceId
    ) public view override(ERC721URIStorage, AccessControl) returns (bool) {
        return interfaceId == type(IERC5192).interfaceId || super.supportsInterface(interfaceId);
    }
}
