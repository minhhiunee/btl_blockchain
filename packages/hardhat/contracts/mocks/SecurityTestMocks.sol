// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";

interface IMarketplaceTarget {
    function withdraw() external;
    function fundPurchase(uint256 listingId) external payable;
    function placeBid(uint256 listingId) external payable;
    function confirmReceipt(uint256 listingId) external;
}

/// @notice Malicious contract attempting reentrancy on AssetMarketplaceEscrow.withdraw().
contract ReentrancyAttacker {
    IMarketplaceTarget public immutable target;
    uint256 public attackCount;

    constructor(address _target) {
        target = IMarketplaceTarget(_target);
    }

    function attackBid(uint256 listingId) external payable {
        target.placeBid{ value: msg.value }(listingId);
    }

    function attackWithdraw() external {
        attackCount = 0;
        target.withdraw();
    }

    receive() external payable {
        if (attackCount < 2) {
            attackCount++;
            try target.withdraw() {} catch {}
        }
    }
}

/// @notice Contract that buys an NFT then reverts inside onERC721Received to grief escrow settlement.
contract MaliciousNFTReceiver is IERC721Receiver {
    IMarketplaceTarget public immutable target;
    bool public rejectNFT = true;

    constructor(address _target) {
        target = IMarketplaceTarget(_target);
    }

    function setRejectNFT(bool _reject) external {
        rejectNFT = _reject;
    }

    function buyListing(uint256 listingId) external payable {
        target.fundPurchase{ value: msg.value }(listingId);
    }

    function onERC721Received(address, address, uint256, bytes calldata) external view override returns (bytes4) {
        if (rejectNFT) {
            revert("MaliciousReceiver: reject NFT");
        }
        return IERC721Receiver.onERC721Received.selector;
    }
}
