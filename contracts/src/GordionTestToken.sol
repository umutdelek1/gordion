// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title GordionTestToken
/// @notice Test token with 6 decimals for the Fuji sandbox. Anyone can mint up to `MAX_MINT` per call.
///         Testnet only: it has no value. Gordion itself accepts any plain 6-decimal ERC-20 (e.g. Circle USDC).
contract GordionTestToken is ERC20 {
    uint256 public constant MAX_MINT = 10_000_000 * 1e6;

    error MintTooLarge(uint256 amount, uint256 max);

    constructor(string memory name_, string memory symbol_) ERC20(name_, symbol_) {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        if (amount > MAX_MINT) revert MintTooLarge(amount, MAX_MINT);
        _mint(to, amount);
    }
}
