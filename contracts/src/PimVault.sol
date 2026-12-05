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
/// @dev    totalAssets = idle balance + principal lent out − loss reserve. A share of every fee goes to the loss reserve,
///         which absorbs a written-off loan before the liquidity providers do; the reserve is neither lent nor
///         withdrawn. Withdrawals are limited to idle assets outside the reserve, so liquidity that is lent out cannot
///         be pulled, and a deposit stays locked for `LP_LOCK`, so liquidity cannot step in just before a settle and
///         out just after the repayment. A vault serves exactly one cluster, which only its deployer can create.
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
    /// @notice Part of the idle balance set aside from fees to absorb written-off loans; not the LPs' until used.
    uint256 public lossReserve;
    /// @notice Until when an account's shares can be neither redeemed nor transferred (set by its latest deposit).
    mapping(address => uint256) public lockedUntil;

    /// @notice Share of each fee that goes to the loss reserve.
    uint256 public constant RESERVE_BPS = 2_000;
    /// @notice How long a deposit stays in.
    uint256 public constant LP_LOCK = 7 days;

    event BorrowerSet(address indexed borrower);
    event ClusterBound(uint256 indexed clusterId);
    event Lent(uint256 amount);
    event Repaid(uint256 principal, uint256 fee);
    event WrittenOff(uint256 principal, uint256 fromReserve);

    error NotBorrower();
    error BorrowerNotSet();
    error NotDeployer();
    error BorrowerAlreadySet();
    error AlreadyBound();
    error InsufficientLiquidity(uint256 idle, uint256 wanted);
    error RepayExceedsLent(uint256 lent, uint256 principal);
    error SharesLocked(uint256 until);
    error DepositForOther();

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

    /// @notice Assets held by the vault and available to lend or withdraw (the loss reserve excluded).
    function idle() public view returns (uint256) {
        uint256 balance = IERC20(asset()).balanceOf(address(this));
        return balance > lossReserve ? balance - lossReserve : 0;
    }

    function totalAssets() public view override returns (uint256) {
        return idle() + totalLent;
    }

    /// @dev Nothing can be deposited before the borrower is wired (see `_deposit`); deposits are for the caller only.
    function maxDeposit(address receiver) public view override returns (uint256) {
        return borrower == address(0) ? 0 : super.maxDeposit(receiver);
    }

    function maxMint(address receiver) public view override returns (uint256) {
        return borrower == address(0) ? 0 : super.maxMint(receiver);
    }

    function maxWithdraw(address owner) public view override returns (uint256) {
        if (block.timestamp < lockedUntil[owner]) return 0;
        return Math.min(super.maxWithdraw(owner), idle());
    }

    function maxRedeem(address owner) public view override returns (uint256) {
        if (block.timestamp < lockedUntil[owner]) return 0;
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
        lossReserve += fee * RESERVE_BPS / 10_000;
        emit Repaid(principal, fee);
    }

    /// @notice Records a loan the borrower wrote off: the principal leaves the books, the loss reserve covers what it
    ///         can, and the rest lowers the share price.
    function onWriteOff(uint256 principal) external onlyBorrower {
        if (principal > totalLent) revert RepayExceedsLent(totalLent, principal);
        totalLent -= principal;
        uint256 fromReserve = principal < lossReserve ? principal : lossReserve;
        lossReserve -= fromReserve;
        emit WrittenOff(principal, fromReserve);
    }

    /// @dev No deposits (or mints) before the borrower is wired: the vault must not hold money it cannot lend.
    function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal override {
        if (borrower == address(0)) revert BorrowerNotSet();
        // Shares go to the depositor only: a deposit made for someone else could lock their shares, or pass
        // fresh, unlocked shares to an account the depositor controls.
        if (receiver != caller) revert DepositForOther();
        lockedUntil[receiver] = block.timestamp + LP_LOCK;
        super._deposit(caller, receiver, assets, shares);
    }

    /// @dev Locked shares cannot move, so a lock cannot be dodged by passing the shares to another account.
    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && block.timestamp < lockedUntil[from]) revert SharesLocked(lockedUntil[from]);
        super._update(from, to, value);
    }

    /// @dev Virtual shares against the donation/inflation attack on an empty vault.
    function _decimalsOffset() internal pure override returns (uint8) {
        return 6;
    }
}
