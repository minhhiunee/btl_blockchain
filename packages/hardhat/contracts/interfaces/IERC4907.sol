// SPDX-License-Identifier: MIT
pragma solidity ^0.8.17;

/// @title IERC4907 Rentable NFT Interface
/// @dev Standard Ethereum interface for time-limited NFT usage rights.
interface IERC4907 {
    /// @notice Emitted when the `user` of an NFT or the `expires` of the `user` is changed.
    event UpdateUser(uint256 indexed tokenId, address indexed user, uint64 expires);

    /// @notice Set the user and expires of an NFT.
    /// @param tokenId The NFT to set the user for.
    /// @param user The new user of the NFT.
    /// @param expires Unix timestamp after which the user loses access.
    function setUser(uint256 tokenId, address user, uint64 expires) external;

    /// @notice Get the user address of an NFT (returns address(0) if expired).
    function userOf(uint256 tokenId) external view returns (address);

    /// @notice Get the user expires timestamp of an NFT.
    function userExpires(uint256 tokenId) external view returns (uint256);
}
