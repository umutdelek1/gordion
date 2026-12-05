// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {MessageHashUtils} from "@openzeppelin/contracts/utils/cryptography/MessageHashUtils.sol";
import {PimVault} from "./PimVault.sol";

/// @title Gordion
/// @notice Multilateral set-off of debtor-accepted invoices, settled atomically, with cycle-locked Pim credit.
///
///         A cluster groups member firms that sign one framework set-off agreement. Sellers register invoices,
///         debtors accept them. In a round, members may deposit a budget; after the funding window the solver submits
///         one leg (invoice, amount) per closed invoice. `settle` checks every leg and every member's position and
///         either applies all of them or reverts. A member that must pay in more than its own budget draws the rest
///         from the Pim vault, up to a credit line backed by its accepted receivables. Each member claims
///         budget + net + draw once; while it owes the vault, its payouts repay the loan first.
///
/// @dev    Amounts are token units of a 6-decimal token; every invoice amount and leg is a whole cent (10,000 units).
///         Member key = the member's admin address. Invoice and round records are never deleted.
contract Gordion is ReentrancyGuard {
    using SafeERC20 for IERC20;
    using SafeCast for uint256;
    using SafeCast for int256;

    // ------------------------------------------------------------------ constants

    uint256 public constant CENT = 10_000;
    uint256 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 500;
    /// @notice Highest LTV a cluster may set. With fee <= MAX_FEE_BPS, principal + fee stays below the collateral.
    uint16 public constant MAX_LTV_BPS = 9_000;
    uint64 public constant MIN_ELIGIBILITY_DELAY = 15;
    uint64 public constant MIN_WINDOW = 10;
    uint64 public constant MAX_ELIGIBILITY_DELAY = 30 days;
    /// @notice Longest funding or settle window a round can have.
    uint64 public constant MAX_WINDOW = 30 days;
    /// @notice Most members a cluster can have: keeps the cost of a settle bounded.
    uint256 public constant MAX_MEMBERS = 50;
    /// @notice A Pim loan still open this long after it was taken can be written off by the operator.
    uint64 public constant LOAN_TERM = 90 days;

    // ------------------------------------------------------------------ types

    enum InvoiceStatus {
        None,
        Created,
        Accepted,
        Vetoed
    }

    enum Phase {
        None,
        Funding,
        Settled,
        Aborted
    }

    struct Cluster {
        address operator;
        address solver;
        IERC20 token;
        PimVault pim; // address(0): netting without Pim credit
        uint64 eligibilityDelay;
        uint16 ltvBps;
        uint16 feeBps;
        uint128 creditCap; // per member
        bytes32 agreementHash; // framework set-off agreement every member signs on joining
        uint64 roundCounter;
        uint64 activeRound; // 0 when no round is in Funding
    }

    struct Member {
        address ops;
        address payout;
        bytes32 vatHash;
        bool exists;
        /// @dev Set by the operator at joining: receivables owed BY this member back Pim credit. Fixed for good.
        bool rated;
        /// @dev A Pim loan of this member was written off: it gets no more credit in this cluster.
        bool defaulted;
    }

    struct Invoice {
        uint256 clusterId;
        address seller;
        address debtor;
        uint128 amount;
        uint128 outstanding;
        uint64 dueTs;
        uint64 acceptedAt;
        InvoiceStatus status;
        /// @dev Fixed at acceptance: the debtor was rated and had not defaulted, so this invoice backs Pim credit.
        bool collateral;
    }

    struct Round {
        uint64 cutoff;
        uint64 fundingDeadline;
        uint64 settleDeadline;
        Phase phase;
        uint128 closed;
        uint128 cashUsed;
        uint128 pimUsed;
    }

    struct MemberRound {
        uint128 budget;
        int128 net;
        uint128 draw;
        bool claimed;
    }

    struct Loan {
        uint128 principal;
        uint128 fee;
        /// @dev When the loan last went from zero to open; the term for a write-off runs from here. Later draws on
        ///      an open loan do not restart it.
        uint64 since;
        /// @dev Written off but still owed: later payouts go to the vault until it is recovered.
        uint128 writtenOff;
    }

    struct Leg {
        bytes32 invoiceId;
        uint128 x;
    }

    /// @dev Per-member scratch values while settling.
    struct Position {
        address member;
        int256 net;
        uint256 sold;
        /// @dev Everything this member collected in the settle, collateral or not.
        uint256 received;
    }

    // ------------------------------------------------------------------ storage

    uint256 public clusterCount;
    mapping(uint256 => Cluster) public clusters;
    mapping(uint256 => mapping(address => Member)) public members;
    mapping(uint256 => address[]) internal _memberList;
    mapping(uint256 => mapping(bytes32 => bool)) public vatTaken;
    /// @notice Per member admin: how many payout changes it has signed (see `payoutMessage`).
    mapping(uint256 => mapping(address => uint256)) public payoutNonce;
    mapping(bytes32 => Invoice) public invoices;
    mapping(uint256 => mapping(uint64 => Round)) public rounds;
    mapping(uint256 => mapping(uint64 => mapping(address => MemberRound))) public memberRounds;
    /// @notice Σ outstanding of accepted invoices owed by rated debtors, by seller: the collateral behind Pim credit.
    ///         Invoices from unrated debtors close in rounds like any other but back no credit, so two members cannot
    ///         borrow against invoices they wrote each other.
    mapping(uint256 => mapping(address => uint256)) public receivables;
    /// @notice Receivables accepted so recently that the debtor can still veto them; they back no credit until
    ///         `youngUntil`. One bucket per seller: a new acceptance while the bucket is young extends it.
    mapping(uint256 => mapping(address => uint256)) public youngReceivables;
    mapping(uint256 => mapping(address => uint64)) public youngUntil;
    mapping(uint256 => mapping(address => Loan)) public loans;

    // ------------------------------------------------------------------ events

    event ClusterCreated(
        uint256 indexed clusterId,
        address indexed operator,
        address solver,
        address token,
        address pim,
        uint64 eligibilityDelay,
        uint16 ltvBps,
        uint16 feeBps,
        uint128 creditCap,
        bytes32 agreementHash
    );
    event MemberAdded(
        uint256 indexed clusterId,
        address indexed admin,
        address ops,
        address payout,
        bytes32 vatHash,
        bytes32 agreementHash
    );
    event OpsKeySet(uint256 indexed clusterId, address indexed admin, address ops);
    event PayoutSet(uint256 indexed clusterId, address indexed admin, address payout);
    event DebtorRated(uint256 indexed clusterId, address indexed member);
    event LoanWrittenOff(uint256 indexed clusterId, address indexed member, uint128 principal, uint128 fee);
    event LoanRecovered(uint256 indexed clusterId, address indexed member, address indexed payer, uint128 amount);
    event InvoiceCreated(
        uint256 indexed clusterId,
        bytes32 indexed invoiceId,
        address seller,
        address debtor,
        uint128 amount,
        uint64 dueTs,
        bytes32 numberHash
    );
    event InvoiceAccepted(uint256 indexed clusterId, bytes32 indexed invoiceId, uint64 acceptedAt);
    event InvoiceVetoed(uint256 indexed clusterId, bytes32 indexed invoiceId);
    event InvoiceReduced(uint256 indexed clusterId, bytes32 indexed invoiceId, uint128 amount, uint128 outstanding);
    event RoundOpened(
        uint256 indexed clusterId, uint64 indexed roundId, uint64 cutoff, uint64 fundingDeadline, uint64 settleDeadline
    );
    event BudgetDeposited(
        uint256 indexed clusterId, uint64 indexed roundId, address indexed member, uint128 amount, uint128 budget
    );
    event MemberSettled(
        uint256 indexed clusterId, uint64 indexed roundId, address indexed member, int128 net, uint128 draw, uint128 fee
    );
    event RoundSettled(
        uint256 indexed clusterId, uint64 indexed roundId, uint128 closed, uint128 cashUsed, uint128 pimUsed, Leg[] legs
    );
    event RoundAborted(uint256 indexed clusterId, uint64 indexed roundId);
    event Claimed(
        uint256 indexed clusterId,
        uint64 indexed roundId,
        address indexed member,
        address to,
        uint128 amount,
        uint128 repaid
    );
    event LoanRepaid(uint256 indexed clusterId, address indexed member, address payer, uint128 principal, uint128 fee);

    // ------------------------------------------------------------------ errors

    error Unauthorized();
    error NotSolver();
    error NotMember(address account);
    error MemberExists(address admin);
    error VatTaken();
    error BadSignature();
    error UnsupportedToken();
    error InvalidParam();
    error WrongCluster();
    error WrongPhase();
    error WrongStatus();
    error RoundAlreadyActive();
    error FundingOpen();
    error DeadlinePassed();
    error DuplicateInvoice();
    error SelfInvoice();
    error NotCentMultiple();
    error ExceedsOutstanding();
    error NotYetEligible(bytes32 invoiceId);
    error NotDue(bytes32 invoiceId);
    error LegsNotSorted();
    error BudgetDeficit(address member);
    error CreditExceeded(address member);
    error AlreadyClaimed();
    error WrongPayoutAccount();
    error PimShortfall(uint256 expected, uint256 received);
    error ClusterFull();
    error LoanNotDue();
    error NoLoan();

    // ------------------------------------------------------------------ clusters and members

    /// @notice Creates a cluster; the caller becomes its operator.
    /// @param pim Pim vault over `token`, wired to this contract and deployed by the caller, or address(0) for netting
    ///        without credit. The vault is bound to this cluster for good, so no other cluster can borrow from it.
    function createCluster(
        IERC20 token,
        PimVault pim,
        address solver,
        uint64 eligibilityDelay,
        uint16 ltvBps,
        uint16 feeBps,
        uint128 creditCap,
        bytes32 agreementHash
    ) external returns (uint256 clusterId) {
        if (address(token) == address(0) || IERC20Metadata(address(token)).decimals() != 6) {
            revert UnsupportedToken();
        }
        if (
            address(pim) != address(0)
                && (pim.asset() != address(token) || pim.borrower() != address(this) || pim.deployer() != msg.sender)
        ) {
            revert UnsupportedToken();
        }
        if (
            solver == address(0) || eligibilityDelay < MIN_ELIGIBILITY_DELAY || eligibilityDelay > MAX_ELIGIBILITY_DELAY
                || ltvBps > MAX_LTV_BPS || feeBps > MAX_FEE_BPS
        ) {
            revert InvalidParam();
        }
        clusterId = ++clusterCount;
        Cluster storage c = clusters[clusterId];
        c.operator = msg.sender;
        c.solver = solver;
        c.token = token;
        c.pim = pim;
        c.eligibilityDelay = eligibilityDelay;
        c.ltvBps = ltvBps;
        c.feeBps = feeBps;
        c.creditCap = creditCap;
        c.agreementHash = agreementHash;
        if (address(pim) != address(0)) pim.bindCluster(clusterId);
        emit ClusterCreated(
            clusterId,
            msg.sender,
            solver,
            address(token),
            address(pim),
            eligibilityDelay,
            ltvBps,
            feeBps,
            creditCap,
            agreementHash
        );
    }

    /// @notice Message a member admin signs (EIP-191) to join: it accepts the cluster's framework agreement and fixes
    ///         the member's ops key and payout address.
    function joinMessage(uint256 clusterId, address admin, address ops, address payout, bytes32 vatHash)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(
                "Gordion join",
                block.chainid,
                address(this),
                clusterId,
                clusters[clusterId].agreementHash,
                admin,
                ops,
                payout,
                vatHash
            )
        );
    }

    /// @notice Operator registers a member; `adminSig` is the admin's signature over `joinMessage(...)`.
    /// @param rated whether receivables this member owes can back Pim credit (the vault's view of it as a debtor, e.g.
    ///        the anchor buyer). Fixed for good, so the collateral accounting never has to be rebuilt.
    function addMember(
        uint256 clusterId,
        address admin,
        address ops,
        address payout,
        bytes32 vatHash,
        bool rated,
        bytes calldata adminSig
    ) external {
        Cluster storage c = clusters[clusterId];
        if (msg.sender != c.operator) revert Unauthorized();
        if (admin == address(0) || ops == address(0) || payout == address(0)) revert InvalidParam();
        if (members[clusterId][admin].exists) revert MemberExists(admin);
        if (_memberList[clusterId].length >= MAX_MEMBERS) revert ClusterFull();
        if (vatTaken[clusterId][vatHash]) revert VatTaken();
        bytes32 digest = MessageHashUtils.toEthSignedMessageHash(joinMessage(clusterId, admin, ops, payout, vatHash));
        if (ECDSA.recover(digest, adminSig) != admin) revert BadSignature();

        members[clusterId][admin] =
            Member({ops: ops, payout: payout, vatHash: vatHash, exists: true, rated: rated, defaulted: false});
        vatTaken[clusterId][vatHash] = true;
        _memberList[clusterId].push(admin);
        emit MemberAdded(clusterId, admin, ops, payout, vatHash, c.agreementHash);
        if (rated) emit DebtorRated(clusterId, admin);
    }

    /// @notice A member admin replaces its ops key (e.g. after the key was stolen).
    function setOpsKey(uint256 clusterId, address newOps) external {
        Member storage m = members[clusterId][msg.sender];
        if (!m.exists) revert NotMember(msg.sender);
        if (newOps == address(0)) revert InvalidParam();
        m.ops = newOps;
        emit OpsKeySet(clusterId, msg.sender, newOps);
    }

    /// @notice The message a member admin signs to move its payouts to `newPayout`. The nonce makes each signature
    ///         good for one change only.
    function payoutMessage(uint256 clusterId, address admin, address newPayout, uint64 deadline)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(
                "Gordion payout",
                block.chainid,
                address(this),
                clusterId,
                admin,
                newPayout,
                deadline,
                payoutNonce[clusterId][admin]
            )
        );
    }

    /// @notice A member admin cancels every payout change it has signed and not yet seen used.
    function cancelPayoutSignatures(uint256 clusterId) external {
        if (!members[clusterId][msg.sender].exists) revert NotMember(msg.sender);
        payoutNonce[clusterId][msg.sender]++;
    }

    /// @notice Moves a member's payouts to another account (e.g. when a token blocks the old one). Needs both the
    ///         operator (who sends it) and the member admin's signature: a stolen admin key alone cannot redirect
    ///         payouts, and neither can the operator.
    function setPayout(uint256 clusterId, address admin, address newPayout, uint64 deadline, bytes calldata adminSig)
        external
    {
        if (msg.sender != clusters[clusterId].operator) revert Unauthorized();
        if (block.timestamp > deadline) revert DeadlinePassed();
        Member storage m = members[clusterId][admin];
        if (!m.exists) revert NotMember(admin);
        if (newPayout == address(0)) revert InvalidParam();
        bytes32 digest = MessageHashUtils.toEthSignedMessageHash(payoutMessage(clusterId, admin, newPayout, deadline));
        if (ECDSA.recover(digest, adminSig) != admin) revert BadSignature();
        payoutNonce[clusterId][admin]++;
        m.payout = newPayout;
        emit PayoutSet(clusterId, admin, newPayout);
    }

    function memberList(uint256 clusterId) external view returns (address[] memory) {
        return _memberList[clusterId];
    }

    // ------------------------------------------------------------------ invoices

    function invoiceId(uint256 clusterId, address seller, bytes32 numberHash) public pure returns (bytes32) {
        return keccak256(abi.encode(clusterId, seller, numberHash));
    }

    /// @notice The seller's ops key registers an invoice to `debtor`. The id binds cluster, seller and the normalized
    ///         invoice number, so the same number cannot be registered twice and no one can take a seller's id.
    function createInvoice(
        uint256 clusterId,
        address seller,
        address debtor,
        bytes32 numberHash,
        uint128 amount,
        uint64 dueTs
    ) external returns (bytes32 id) {
        Member storage s = members[clusterId][seller];
        if (!s.exists) revert NotMember(seller);
        if (msg.sender != s.ops) revert Unauthorized();
        if (!members[clusterId][debtor].exists) revert NotMember(debtor);
        if (seller == debtor) revert SelfInvoice();
        if (amount == 0) revert InvalidParam();
        if (amount % CENT != 0) revert NotCentMultiple();

        id = invoiceId(clusterId, seller, numberHash);
        Invoice storage inv = invoices[id];
        if (inv.status != InvoiceStatus.None) revert DuplicateInvoice();
        inv.clusterId = clusterId;
        inv.seller = seller;
        inv.debtor = debtor;
        inv.amount = amount;
        inv.outstanding = amount;
        inv.dueTs = dueTs;
        inv.status = InvoiceStatus.Created;
        emit InvoiceCreated(clusterId, id, seller, debtor, amount, dueTs, numberHash);
    }

    /// @notice The debtor's ops key accepts an invoice. It becomes eligible after the cluster's eligibility delay.
    function acceptInvoice(bytes32 id) external {
        Invoice storage inv = invoices[id];
        if (inv.status != InvoiceStatus.Created) revert WrongStatus();
        if (msg.sender != members[inv.clusterId][inv.debtor].ops) revert Unauthorized();
        inv.status = InvoiceStatus.Accepted;
        inv.acceptedAt = uint64(block.timestamp);
        Member storage d = members[inv.clusterId][inv.debtor];
        if (d.rated && !d.defaulted) {
            inv.collateral = true;
            receivables[inv.clusterId][inv.seller] += inv.outstanding;
            // Until the veto window closes, the new receivable backs no credit.
            if (block.timestamp >= youngUntil[inv.clusterId][inv.seller]) {
                youngReceivables[inv.clusterId][inv.seller] = 0;
            }
            youngReceivables[inv.clusterId][inv.seller] += inv.outstanding;
            youngUntil[inv.clusterId][inv.seller] = inv.acceptedAt + clusters[inv.clusterId].eligibilityDelay;
        }
        emit InvoiceAccepted(inv.clusterId, id, inv.acceptedAt);
    }

    /// @notice The debtor's admin can veto an acceptance inside the eligibility delay (defence against a stolen ops key).
    function vetoInvoice(bytes32 id) external {
        Invoice storage inv = invoices[id];
        if (inv.status != InvoiceStatus.Accepted) revert WrongStatus();
        if (msg.sender != inv.debtor) revert Unauthorized();
        if (block.timestamp >= uint256(inv.acceptedAt) + clusters[inv.clusterId].eligibilityDelay) {
            revert DeadlinePassed();
        }
        inv.status = InvoiceStatus.Vetoed;
        if (inv.collateral) {
            receivables[inv.clusterId][inv.seller] -= inv.outstanding;
            uint256 young = youngReceivables[inv.clusterId][inv.seller];
            youngReceivables[inv.clusterId][inv.seller] = young > inv.outstanding ? young - inv.outstanding : 0;
        }
        emit InvoiceVetoed(inv.clusterId, id);
    }

    /// @notice The seller's ops key lowers an invoice (credit note), only while no round is funding.
    function reduceInvoice(bytes32 id, uint128 amount) external {
        Invoice storage inv = invoices[id];
        if (inv.status != InvoiceStatus.Created && inv.status != InvoiceStatus.Accepted) revert WrongStatus();
        if (msg.sender != members[inv.clusterId][inv.seller].ops) revert Unauthorized();
        if (clusters[inv.clusterId].activeRound != 0) revert RoundAlreadyActive();
        if (amount == 0) revert InvalidParam();
        if (amount % CENT != 0) revert NotCentMultiple();
        if (amount > inv.outstanding) revert ExceedsOutstanding();
        // A written-off member's receivables are the vault's recovery: no credit notes on them.
        if (loans[inv.clusterId][inv.seller].writtenOff > 0) revert CreditExceeded(inv.seller);
        inv.outstanding -= amount;
        if (inv.status == InvoiceStatus.Accepted && inv.collateral) {
            receivables[inv.clusterId][inv.seller] -= amount;
            // Still inside the veto window: the amount is also part of the young bucket.
            if (block.timestamp < uint256(inv.acceptedAt) + clusters[inv.clusterId].eligibilityDelay) {
                uint256 young = youngReceivables[inv.clusterId][inv.seller];
                youngReceivables[inv.clusterId][inv.seller] = young > amount ? young - amount : 0;
            }
            // A seller that owes the Pim vault cannot lower the receivables that back the loan below its limit.
            // Principal only: the LTV cap keeps principal + fee below the collateral.
            if (loans[inv.clusterId][inv.seller].principal > creditLimit(inv.clusterId, inv.seller, 0)) {
                revert CreditExceeded(inv.seller);
            }
        }
        emit InvoiceReduced(inv.clusterId, id, amount, inv.outstanding);
    }

    // ------------------------------------------------------------------ rounds

    /// @notice Opens a round. Invoices accepted and due by now (minus the eligibility delay) can be settled in it.
    function openRound(uint256 clusterId, uint64 fundingWindow, uint64 settleWindow) external returns (uint64 roundId) {
        Cluster storage c = clusters[clusterId];
        if (msg.sender != c.operator) revert Unauthorized();
        if (c.activeRound != 0) revert RoundAlreadyActive();
        if (
            fundingWindow < MIN_WINDOW || settleWindow < MIN_WINDOW || fundingWindow > MAX_WINDOW
                || settleWindow > MAX_WINDOW
        ) revert InvalidParam();
        roundId = ++c.roundCounter;
        c.activeRound = roundId;
        Round storage r = rounds[clusterId][roundId];
        r.cutoff = uint64(block.timestamp);
        r.fundingDeadline = r.cutoff + fundingWindow;
        r.settleDeadline = r.fundingDeadline + settleWindow;
        r.phase = Phase.Funding;
        emit RoundOpened(clusterId, roundId, r.cutoff, r.fundingDeadline, r.settleDeadline);
    }

    /// @notice A member's ops key adds to its budget for the active round. The budget is the actual balance increase.
    function deposit(uint256 clusterId, address member, uint128 amount) external nonReentrant {
        Cluster storage c = clusters[clusterId];
        if (msg.sender != members[clusterId][member].ops) revert Unauthorized();
        uint64 roundId = c.activeRound;
        Round storage r = rounds[clusterId][roundId];
        if (roundId == 0 || r.phase != Phase.Funding) revert WrongPhase();
        if (block.timestamp >= r.fundingDeadline) revert DeadlinePassed();
        if (amount == 0) return;

        uint256 before = c.token.balanceOf(address(this));
        c.token.safeTransferFrom(msg.sender, address(this), amount);
        uint128 received = (c.token.balanceOf(address(this)) - before).toUint128();
        MemberRound storage mr = memberRounds[clusterId][roundId][member];
        mr.budget += received;
        emit BudgetDeposited(clusterId, roundId, member, received, mr.budget);
    }

    /// @notice Most a member may owe the Pim vault: min(LTV × collateral, cap). Collateral is its accepted receivables
    ///         minus those still inside the veto window, minus `sold`: receivables this settle collects, which stop
    ///         backing anything once paid.
    function creditLimit(uint256 clusterId, address member, uint256 sold) public view returns (uint256) {
        Cluster storage c = clusters[clusterId];
        if (address(c.pim) == address(0) || members[clusterId][member].defaulted) return 0;
        uint256 collateral = receivables[clusterId][member];
        if (block.timestamp < youngUntil[clusterId][member]) {
            uint256 young = youngReceivables[clusterId][member];
            collateral = collateral > young ? collateral - young : 0;
        }
        collateral = collateral > sold ? collateral - sold : 0;
        uint256 byLtv = collateral * c.ltvBps / BPS;
        return byLtv < c.creditCap ? byLtv : c.creditCap;
    }

    /// @notice Pim credit a member can still draw if this settle collects `sold` of its receivables.
    function creditLineAfter(uint256 clusterId, address member, uint256 sold) public view returns (uint256) {
        uint256 limit = creditLimit(clusterId, member, sold);
        Loan storage l = loans[clusterId][member];
        uint256 owed = uint256(l.principal) + l.fee;
        return limit > owed ? limit - owed : 0;
    }

    /// @notice Pim credit a member can draw today, before any settle.
    function creditLine(uint256 clusterId, address member) external view returns (uint256) {
        return creditLineAfter(clusterId, member, 0);
    }

    /// @notice The solver applies the round's set-off. Every leg and every member position is checked; any failure
    ///         reverts the whole call, so either the full set-off happens or nothing does.
    /// @param legs one leg per closed invoice, strictly ascending by invoice id.
    function settle(uint256 clusterId, uint64 roundId, Leg[] calldata legs) external nonReentrant {
        Cluster storage c = clusters[clusterId];
        if (msg.sender != c.solver) revert NotSolver();
        Round storage r = rounds[clusterId][roundId];
        if (r.phase != Phase.Funding) revert WrongPhase();
        if (block.timestamp < r.fundingDeadline) revert FundingOpen();
        if (block.timestamp >= r.settleDeadline) revert DeadlinePassed();

        (Position[] memory pos, uint256 n, uint256 closed) = _applyLegs(clusterId, r, c.eligibilityDelay, legs);
        (uint256 cashUsed, uint256 pimUsed) = _checkPositions(clusterId, roundId, c, pos, n);

        if (pimUsed > 0) {
            // Trust the token balance, not the vault: the loan must actually arrive.
            uint256 before = c.token.balanceOf(address(this));
            c.pim.lend(pimUsed);
            uint256 received = c.token.balanceOf(address(this)) - before;
            if (received < pimUsed) revert PimShortfall(pimUsed, received);
        }

        r.phase = Phase.Settled;
        r.closed = closed.toUint128();
        r.cashUsed = cashUsed.toUint128();
        r.pimUsed = pimUsed.toUint128();
        c.activeRound = 0;
        emit RoundSettled(clusterId, roundId, r.closed, r.cashUsed, r.pimUsed, legs);
    }

    function _applyLegs(uint256 clusterId, Round storage r, uint64 delay, Leg[] calldata legs)
        internal
        returns (Position[] memory pos, uint256 n, uint256 closed)
    {
        pos = new Position[](legs.length * 2);
        bytes32 prev;
        for (uint256 i = 0; i < legs.length; i++) {
            Leg calldata leg = legs[i];
            if (i > 0 && uint256(leg.invoiceId) <= uint256(prev)) revert LegsNotSorted();
            prev = leg.invoiceId;

            Invoice storage inv = invoices[leg.invoiceId];
            if (inv.clusterId != clusterId) revert WrongCluster();
            if (inv.status != InvoiceStatus.Accepted) revert WrongStatus();
            if (uint256(inv.acceptedAt) + delay > r.cutoff) revert NotYetEligible(leg.invoiceId);
            if (inv.dueTs > r.cutoff) revert NotDue(leg.invoiceId);
            if (leg.x == 0) revert InvalidParam();
            if (leg.x % CENT != 0) revert NotCentMultiple();
            if (leg.x > inv.outstanding) revert ExceedsOutstanding();

            inv.outstanding -= leg.x;
            closed += leg.x;
            uint256 si;
            (si, n) = _slot(pos, n, inv.seller);
            pos[si].net += int256(uint256(leg.x));
            pos[si].received += leg.x;
            // Only receivables from rated debtors are collateral, so only they leave the collateral when collected.
            if (inv.collateral) pos[si].sold += leg.x;
            uint256 di;
            (di, n) = _slot(pos, n, inv.debtor);
            pos[di].net -= int256(uint256(leg.x));
        }
    }

    function _slot(Position[] memory pos, uint256 n, address member) internal pure returns (uint256 i, uint256 newN) {
        for (i = 0; i < n; i++) {
            if (pos[i].member == member) return (i, n);
        }
        pos[n].member = member;
        return (n, n + 1);
    }

    function _checkPositions(uint256 clusterId, uint64 roundId, Cluster storage c, Position[] memory pos, uint256 n)
        internal
        returns (uint256 cashUsed, uint256 pimUsed)
    {
        // Credit lines are read before any receivable changes and exclude what this settle collects, so a draw is
        // always backed by receivables that are still open after the round (the solver applies the same rule).
        uint256[] memory lines = new uint256[](n);
        for (uint256 i = 0; i < n; i++) {
            lines[i] = creditLineAfter(clusterId, pos[i].member, pos[i].sold);
        }
        uint16 feeBps = c.feeBps;
        for (uint256 i = 0; i < n; i++) {
            uint256 draw = _settleMember(clusterId, roundId, feeBps, pos[i], lines[i]);
            pimUsed += draw;
            if (pos[i].net > 0) cashUsed += uint256(pos[i].net);
        }
    }

    /// @dev Checks one member's position against its budget and credit line, records net and draw, books the loan.
    function _settleMember(uint256 clusterId, uint64 roundId, uint16 feeBps, Position memory p, uint256 line)
        internal
        returns (uint256 draw)
    {
        MemberRound storage mr = memberRounds[clusterId][roundId][p.member];
        uint256 ownFloor = mr.budget - mr.budget % CENT;
        uint256 payIn = p.net < 0 ? uint256(-p.net) : 0;
        if (payIn > ownFloor + line) {
            if (line == 0) revert BudgetDeficit(p.member);
            revert CreditExceeded(p.member);
        }
        draw = payIn > ownFloor ? payIn - ownFloor : 0;
        uint256 fee;
        if (draw > 0) {
            fee = draw * feeBps / BPS;
            Loan storage l = loans[clusterId][p.member];
            if (l.principal == 0 && l.fee == 0) l.since = uint64(block.timestamp);
            l.principal += draw.toUint128();
            l.fee += fee.toUint128();
        }
        mr.net = p.net.toInt128();
        mr.draw = draw.toUint128();
        _checkCollateral(clusterId, mr, p, draw);
        if (p.sold > 0) receivables[clusterId][p.member] -= p.sold;
        emit MemberSettled(clusterId, roundId, p.member, mr.net, mr.draw, fee.toUint128());
    }

    /// @dev A member with an open loan that sells receivables or draws in this settle must keep the loan covered:
    ///      principal after booking <= credit limit on what stays open + the payout `claim` uses to repay first.
    ///      Must run before `receivables` is reduced by `sold` (creditLimit subtracts it itself).
    function _checkCollateral(uint256 clusterId, MemberRound storage mr, Position memory p, uint256 draw)
        internal
        view
    {
        Loan storage l = loans[clusterId][p.member];
        // settle guarantees budget + net + draw >= 0
        uint256 payoutAmount = (int256(uint256(mr.budget)) + p.net + draw.toInt256()).toUint256();
        // A written-off member must take what it collects as payout (recovered by claim) up to what it still owes: it
        // cannot net its receivables against new payables and leave the vault nothing.
        if (l.writtenOff > 0 && p.received > 0) {
            uint256 need = p.received < l.writtenOff ? p.received : l.writtenOff;
            if (payoutAmount < need) revert CreditExceeded(p.member);
        }
        if (p.sold == 0 && draw == 0) return;
        uint256 principal = l.principal;
        if (principal == 0) return;
        if (principal > creditLimit(clusterId, p.member, p.sold) + payoutAmount) revert CreditExceeded(p.member);
    }

    /// @notice Aborts a funding round: the operator at any time, anyone after the settle deadline. Budgets are refunded
    ///         through `claim`.
    function abortRound(uint256 clusterId, uint64 roundId) external {
        Cluster storage c = clusters[clusterId];
        Round storage r = rounds[clusterId][roundId];
        if (r.phase != Phase.Funding) revert WrongPhase();
        if (msg.sender != c.operator && block.timestamp < r.settleDeadline) revert Unauthorized();
        r.phase = Phase.Aborted;
        c.activeRound = 0;
        emit RoundAborted(clusterId, roundId);
    }

    // ------------------------------------------------------------------ claims and loans

    /// @notice Pays a member's result for a round to its fixed payout address: budget + net + draw (Settled) or the
    ///         budget (Aborted). While the member owes the Pim vault, a settled payout repays the loan before anything
    ///         else reaches the member.
    /// @param to must equal the member's payout address; checked before anything else.
    function claim(uint256 clusterId, uint64 roundId, address member, address to) external nonReentrant {
        Member storage m = members[clusterId][member];
        if (!m.exists) revert NotMember(member);
        if (to != m.payout) revert WrongPayoutAccount();
        // Only the member's own keys or the operator trigger a claim, so a claim to the old payout account cannot be
        // pushed through ahead of a payout change.
        if (msg.sender != member && msg.sender != m.ops && msg.sender != clusters[clusterId].operator) {
            revert Unauthorized();
        }
        Round storage r = rounds[clusterId][roundId];
        if (r.phase != Phase.Settled && r.phase != Phase.Aborted) revert WrongPhase();
        MemberRound storage mr = memberRounds[clusterId][roundId][member];
        if (mr.claimed) revert AlreadyClaimed();
        mr.claimed = true;

        uint256 amount = mr.budget;
        if (r.phase == Phase.Settled) {
            // settle guarantees budget + net + draw >= 0
            amount = (int256(uint256(mr.budget)) + mr.net + int256(uint256(mr.draw))).toUint256();
        }
        Cluster storage c = clusters[clusterId];
        // Payouts of settled rounds repay an open Pim loan first; a refund of an aborted round is the member's own cash.
        uint256 repaid = r.phase == Phase.Settled ? _repay(clusterId, member, amount, address(this)) : 0;
        if (amount > repaid) c.token.safeTransfer(to, amount - repaid);
        emit Claimed(clusterId, roundId, member, to, amount.toUint128(), repaid.toUint128());
    }

    /// @notice Anyone can repay a member's Pim loan from their own tokens (needs an allowance).
    function repayLoan(uint256 clusterId, address member, uint128 amount) external nonReentrant {
        if (!members[clusterId][member].exists) revert NotMember(member);
        _repay(clusterId, member, amount, msg.sender);
    }

    /// @notice The operator writes off a Pim loan still open `LOAN_TERM` after it was first taken. The vault absorbs the
    ///         principal (its loss reserve first, then the liquidity providers); the member gets no more credit here,
    ///         its new invoices back nobody's credit, and the debt stays: every later payout of the member goes to the
    ///         vault until principal and fee are recovered.
    function writeOff(uint256 clusterId, address member) external nonReentrant {
        Cluster storage c = clusters[clusterId];
        if (msg.sender != c.operator) revert Unauthorized();
        Loan storage l = loans[clusterId][member];
        if (l.principal == 0 && l.fee == 0) revert NoLoan();
        if (block.timestamp < uint256(l.since) + LOAN_TERM) revert LoanNotDue();
        uint128 principal = l.principal;
        uint128 fee = l.fee;
        l.principal = 0;
        l.fee = 0;
        l.writtenOff += principal + fee;
        members[clusterId][member].defaulted = true;
        c.pim.onWriteOff(principal);
        emit LoanWrittenOff(clusterId, member, principal, fee);
    }

    /// @dev Repays up to `available` of the member's loan, principal first, then any written-off debt. `from` is this
    ///      contract (payout) or a payer. Returns the total sent to the vault.
    function _repay(uint256 clusterId, address member, uint256 available, address from)
        internal
        returns (uint256 repaid)
    {
        Loan storage l = loans[clusterId][member];
        Cluster storage c = clusters[clusterId];
        uint256 owed = uint256(l.principal) + l.fee;
        if (owed > 0 && available > 0) {
            repaid = available < owed ? available : owed;
            uint256 principal = repaid < l.principal ? repaid : l.principal;
            uint256 fee = repaid - principal;
            l.principal -= principal.toUint128();
            l.fee -= fee.toUint128();
            _toVault(c, from, repaid);
            c.pim.onRepay(principal, fee);
            emit LoanRepaid(clusterId, member, from, principal.toUint128(), fee.toUint128());
        }
        uint256 rest = available - repaid;
        if (l.writtenOff > 0 && rest > 0) {
            // A recovery is plain tokens back in the vault: they raise its idle assets, so the share price.
            uint256 recovered = rest < l.writtenOff ? rest : l.writtenOff;
            l.writtenOff -= recovered.toUint128();
            _toVault(c, from, recovered);
            emit LoanRecovered(clusterId, member, from, recovered.toUint128());
            repaid += recovered;
        }
    }

    function _toVault(Cluster storage c, address from, uint256 amount) internal {
        if (from == address(this)) c.token.safeTransfer(address(c.pim), amount);
        else c.token.safeTransferFrom(from, address(c.pim), amount);
    }
}
