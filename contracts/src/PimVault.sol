// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @title PimVault
/// @notice ERC-4626 vault of the settlement token. Liquidity providers (at first the anchor buyer of a supply chain)
///         deposit; Gordion borrows from it inside `settle` to close debt chains that cannot close with the members'
///         own cash, and repays from the borrowers' later payouts. Fees stay in the vault and raise the share price.
/// @dev    totalAssets = idle balance + principal lent out. Withdrawals are limited to idle assets, so liquidity that
///         is lent out cannot be pulled. A vault serves exactly one cluster, which only its deployer can create.
///         Loan losses (no write-off path) are out of scope for the hackathon build; see README risks.
contract PimVault is ERC4626 {
    using SafeERC20 for IERC20;

    /// @notice Account allowed to wire the borrower once.
    address public immutable deployer;
    /// @notice The Gordion contract; the only account that can borrow.
    address public borrower;
    /// @notice Principal currently lent out.
    uint256 public totalLent;
    /// @notice The one Gordion cluster this vault lends to; 0 until bound.
    uint256 public clusterId;

    event BorrowerSet(address indexed borrower);
    event ClusterBound(uint256 indexed clusterId);
    event Lent(uint256 amount);
    event Repaid(uint256 principal, uint256 fee);

    error NotBorrower();
    error BorrowerNotSet();
    error NotDeployer();
    error BorrowerAlreadySet();
    error AlreadyBound();
    error InsufficientLiquidity(uint256 idle, uint256 wanted);
    error RepayExceedsLent(uint256 lent, uint256 principal);

    constructor(IERC20 asset_, string memory name_, string memory symbol_) ERC20(name_, symbol_) ERC4626(asset_) {
        deployer = msg.sender;
    }

    modifier onlyBorrower() {
        if (msg.sender != borrower) revert NotBorrower();
        _;
    }

    /// @notice Wires the Gordion contract as the borrower. Can be called once, by the deployer.
    function setBorrower(address borrower_) external {
        if (msg.sender != deployer) revert NotDeployer();
        if (borrower != address(0)) revert BorrowerAlreadySet();
        borrower = borrower_;
        emit BorrowerSet(borrower_);
    }

    /// @notice Binds the vault to the cluster Gordion is creating. Once; only the borrower (Gordion) can call it, and
    ///         Gordion only does so for a cluster created by this vault's deployer.
    function bindCluster(uint256 clusterId_) external onlyBorrower {
        if (clusterId != 0) revert AlreadyBound();
        clusterId = clusterId_;
        emit ClusterBound(clusterId_);
    }

    /// @notice Assets held by the vault and available to lend or withdraw.
    function idle() public view returns (uint256) {
        return IERC20(asset()).balanceOf(address(this));
    }

    function totalAssets() public view override returns (uint256) {
        return idle() + totalLent;
    }

    function maxWithdraw(address owner) public view override returns (uint256) {
        return Math.min(super.maxWithdraw(owner), idle());
    }

    function maxRedeem(address owner) public view override returns (uint256) {
        return Math.min(super.maxRedeem(owner), _convertToShares(idle(), Math.Rounding.Floor));
    }

    /// @notice Sends `amount` to the borrower and records it as lent.
    function lend(uint256 amount) external onlyBorrower {
        uint256 available = idle();
        if (amount > available) revert InsufficientLiquidity(available, amount);
        totalLent += amount;
        IERC20(asset()).safeTransfer(msg.sender, amount);
        emit Lent(amount);
    }

    /// @notice Records a repayment the borrower has already transferred to this vault (principal + fee).
    function onRepay(uint256 principal, uint256 fee) external onlyBorrower {
        if (principal > totalLent) revert RepayExceedsLent(totalLent, principal);
        totalLent -= principal;
        emit Repaid(principal, fee);
    }

    /// @dev No deposits (or mints) before the borrower is wired: the vault must not hold money it cannot lend.
    function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal override {
        if (borrower == address(0)) revert BorrowerNotSet();
        super._deposit(caller, receiver, assets, shares);
    }

    /// @dev Virtual shares against the donation/inflation attack on an empty vault.
    function _decimalsOffset() internal pure override returns (uint8) {
        return 6;
    }
}
