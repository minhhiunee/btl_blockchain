// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title MockUSDC
/// @notice Test stablecoin (VUSDC, 18 decimals) for ERC-20 escrow payments on local and testnet networks.
contract MockUSDC is ERC20 {
    uint256 public constant MAX_FAUCET_AMOUNT = 10_000 ether;

    error ExceedsFaucetLimit(uint256 requested, uint256 maxAllowed);

    constructor() ERC20("VeriAsset USD Coin", "VUSDC") {
        _mint(msg.sender, 100_000 ether);
    }

    function faucetMint(uint256 amount) external {
        if (amount > MAX_FAUCET_AMOUNT) revert ExceedsFaucetLimit(amount, MAX_FAUCET_AMOUNT);
        _mint(msg.sender, amount);
    }
}
