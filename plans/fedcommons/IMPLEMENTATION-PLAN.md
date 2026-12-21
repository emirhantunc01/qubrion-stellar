# FedCommons — MVP & Implementation Plan

> Status: proposed candidate; design only, not implemented or audited. Prepared 2026-12-11 for Build Your Bridge. Target branch: `idea/fedcommons`. Follow the repository's [planning template](../TEMPLATE.md). Do not modify Dur, Qubrion or root source files. All project-facing material is in English.

## 1. One-sentence pitch & hackathon track fit

**Pitch:** Independent Fediverse operators can jointly finance the media bandwidth they provide to one another, using a Stellar USDC pool that reimburses independently approved aggregate costs without tracking individual social-media users.

**Track:** General Payments & Remittances (community infrastructure payments). This is not a remittance product; the fit is the payments portion of the track. Open / Builder Tools is a possible alternative only if the organizers confirm fit. No sponsored-track or multi-tool bonus is claimed.

**Problem:** Fediverse services such as Mastodon use federation between independently operated servers. Federation does not eliminate hosting bills: remote media copies, network transfer, maintenance and moderation consume resources. Mastodon explicitly documents recurring media storage and bandwidth costs; GFSC shut down its instance citing cost, effort and other safety/community challenges. This proposal addresses only a narrow portion of the cost problem, not all reasons for closure. See [evidence and alternatives](./RESEARCH.md).

**User:** Administrators of small, independent ActivityPub instances and their community sponsors. They need a common reimbursement budget that no single fund manager can arbitrarily redirect after funds are deposited.

**Why Soroban:** A database can calculate costs, but a database administrator controlling the payment account can change allocations or divert funds. A deployed, non-upgradeable Soroban contract (no upgrade or arbitrary withdrawal entry point) holds one pinned Stellar Asset Contract (SAC) asset, enforces immutable membership, rate, limits, distinct reviewer approvals, deterministic allocations and exactly-once claims. The ledger can enforce spending rules even if the dashboard or deployer misbehaves. It cannot establish whether off-chain traffic was real. Trust is bounded, not eliminated.

**Contribution hypothesis:** A small opt-in reimbursement protocol for inter-instance media delivery, with signed aggregate reconciliation and constrained on-chain settlement, may provide a useful complement to donations and shared Fediverse infrastructure. It is not claimed to be the first Fediverse funding system or an established standard.

## 2. MVP scope & explicit non-goals

### In scope

- One immutable funding round per deployment, three registered operator addresses, three distinct independent reviewer addresses, at most eight unique contributors. Operators and reviewers must be disjoint. Anyone with the pinned asset may fund up to the contributor limit; contributing grants no governance authority.
- One measurement window and one reporting/approval window. Three controlled HTTP media nodes exchange actual synthetic files. The nodes emulate the media delivery part of federation; they are NOT full ActivityPub servers. A real Mastodon adapter is a stretch goal.
- Eligible resource: successfully delivered media response-body bytes to registered peers. No CPU, disk, user count, local traffic, invoices or per-user payment in v1. Each direction is counted once for the provider, not both provider and consumer.
- An operator submits one immutable aggregate report. Two of three reviewers approve its exact report. Reviewers compare signed sender/receiver receipts off-chain. Contradictions are not approved. An unavailable or dishonest reviewer may delay approval; unapproved claims receive zero.
- Fixed reference rate per whole MiB; capped reimbursement per operator; proportional allocation when oversubscribed. Unallocated funds are refundable to original contributors, not the deployer. Funds can be claimed by their intended recipients only; no payout redirection.
- QTEST (team-issued classic test asset + SAC) for repeatable runs; official Circle Testnet USDC for final acceptance. All balances are test assets; no real money.
- Two-screen wallet-connected static UI plus local measurement/review CLI scripts. No hosted backend or signing service.

### Explicit non-goals

Production deployment, compulsory payment to federate, user subscriptions, replacing ActivityPub, exact reimbursement of actual hosting invoices, full anonymity, proof of physical resource usage, Sybil-proof membership, collusion prevention, real KYC/on/off ramps, sponsored APIs, token speculation, DAO voting, multi-round rollover, shared media storage itself, ZK circuits, Reflector, Trustless Work, lending and fees. The contract must not charge users for viewing or posting. FedCommons does not change content delivery or moderation policies.

### Frozen design decisions (proposed, require team review)

Use a grant-style pool, not bilateral debts: receiving media does not obligate a peer to pay. This avoids access barriers and simplifies settlement. Contributions finance approved provider costs only. One round per deployment removes cross-round replay and accounting complexity. Reviewers and operators are chosen by the pilot consortium off-chain. Use a fixed rate rather than a price oracle. These are MVP choices, not claims of universal economic fairness.

## 3. Soroban smart contract specification

### 3.1 Deployment and constructor

Proposed Rust interface (design signatures, not compiled code):

```rust
pub fn __constructor(
    env: Env,
    token: Address,
    operators: Vec<Address>,
    reviewers: Vec<Address>,
    start_at: u64,
    usage_end: u64,
    close_at: u64,
    rate_per_mib: i128,
    max_mib_per_operator: u64,
    max_cost_per_operator: i128,
)
```

- Require `token.executable() == Some(Executable::StellarAsset)` as in the repository's pinned SDK pattern. Token is immutable; SAC validation is not proof of Circle issuance. Deployment script and UI must independently pin network, asset code, issuer and derived SAC ID. Reject unsupported deployment in preflight.
- Exactly three unique operators and three unique reviewers, mutually disjoint, none equal to token or current contract. CLI preflights funded classic G-addresses, asset issuer excluded, required trustlines and capacity. Do not use `Address::executable()` to reject classic recipient accounts.
- `now <= start_at < usage_end < close_at`; use ledger timestamps and bounded duration (e.g. max 30 days). No timestamp from browser can authorize transitions. `1 <= rate_per_mib`, `1 <= max_cost_per_operator`, both at most `i64::MAX` as i128; `1 <= max_mib_per_operator <= 1_000_000_000`. Check every product and sum; use i128 and `checked_*`. Bound total booked deposits to `i64::MAX`, approved total to `3*i64::MAX` (i128). Use checked multiplication for proportional allocation and refunds.
- Fixed quorum 2/3, fixed contributor bound 8. No admin/owner setter, upgrade entry point, recipient change, or early withdrawal. Use unique deployment salt. One contract = one round; deployment ID and network bind reports.

### 3.2 State & storage

All bounded live state and terminal flags in instance storage (no user identities or per-request telemetry). Verify serialized footprint and instruction limits under pinned SDK during spike. Suggested `#[contracttype]` keys and records:

| Key | Value |
| --- | --- |
| `Config` | Immutable asset, participants in constructor order, timestamps, rate, caps |
| `Phase` | Open or Finalized (effective sub-phase derived from ledger time) |
| `Accounting` | `booked_total`, `paid_total`, `refunded_total`, `reserved_payout`, `reserved_refund` (i128) |
| `Contributors` | Bounded ordered list (max 8; first successful deposit order) |
| `Contribution(Address)` | Deposited amount, finalized refund entitlement, refunded flag |
| `Report(Address)` | `mib: u64`, `commitment: BytesN<32>`, approvals bitmask; one per operator |
| `Allocation(Address)` | Final entitlement, claimed flag |

No externally supplied unbounded vector or loop. Read only methods return bounded views. Extend instance/Wasm TTL on successful mutation (including constructor and public `keepalive`): `extend_to = min(120_000, env.storage().max_ttl())`, `threshold = min(20_000, extend_to)`. Use pinned SDK `extend_ttl` semantics; ensure archival restoration is tested or documented with actual RPC restore preamble. Do not reset accounting or reinitialize if archived. No automatic forfeiture; claim/refund rights remain in state. Long-term maintenance and archival restoration need operational funding. Avoid temporary storage for financial flags.

### 3.3 Entry points & authorization

All methods except views return `Result<..., PoolError>` where appropriate. `Env` omitted from table. Rust types: `Address`, `i128`, `u64`, `BytesN<32>`; define contract types before implementation.

| Method | Authorization | Preconditions and effect |
| --- | --- | --- |
| `deposit(from: Address, amount: i128) -> Result<(), PoolError>` | `from.require_auth()` | Open and `now < close_at`; positive amount, cap, contributor limit, no self/token deposit. Transfer `from -> pool` via pinned SAC, then book amount and contributor. Existing contributors may top up before close. |
| `submit_report(operator: Address, mib: u64, commitment: BytesN<32>) -> Result<(), PoolError>` | registered operator | `usage_end <= now < close_at`; one report per operator; positive bounded MiB, nonzero commitment. Store immutable report; no edits. |
| `approve_report(reviewer: Address, operator: Address, mib: u64, commitment: BytesN<32>) -> Result<(), PoolError>` | registered reviewer | Reporting window; report exists and both values match; reviewer bit not already set. Set exactly one bit; distinct reviewers only. |
| `finalize() -> Result<(), PoolError>` | public | `now >= close_at`, not finalized. Compute eligible costs, payouts and refund entitlements; freeze all allocations. No token transfers in this call. Finalization succeeds even if nobody reported or funded. |
| `claim(operator: Address) -> Result<i128, PoolError>` | registered operator | Finalized, positive unclaimed entitlement. Update accounting/claimed flag and transfer to same immutable address. SAC failure must roll back flag, accounting and balance. No caller-selected recipient. |
| `refund(contributor: Address) -> Result<i128, PoolError>` | original contributor | Finalized, positive unrefunded entitlement. Update flag/accounting and transfer to original address. SAC failure rolls back, retry possible. |
| `get_state() -> PoolView` | public read | Config, ledger timestamp, phase, accounting, bounded contributor summary and operator status. |
| `get_report(operator: Address) -> Result<ReportView, PoolError>` | public read | Aggregate units, hash, approval count/bitmask, entitlement, claim status. |
| `keepalive() -> Result<(), PoolError>` | public | Extend TTL only; no accounting change. |

Authorization must cover nested SAC calls during deposit. Use `require_auth` (not just transaction source equality) and test wrong-signer paths without blanket `mock_all_auths`. Permissionless finalize eliminates coordinator veto after deadline. Reject duplicated approval, report, finalize and payout. Approval explicitly binds the same aggregate and commitment, preventing report substitution. No claim deadlines or cancellation routes in MVP; lost signing keys cannot be recovered by an admin.

### 3.4 Deterministic settlement algorithm

Use 7-decimal classic asset base units (1 USDC = 10,000,000 units). Let `B` be booked deposits at finalization; unsolicited direct SAC transfers do not increment `B` and are unrecoverable in this MVP (warn UI users). For each operator in constructor order:

```
C_i = min(mib_i * rate_per_mib, max_cost_per_operator) if approvals >= 2
      0 otherwise
S = sum(C_i)
P_i = 0                         if S == 0 or B == 0
      C_i                       if B >= S
      floor(B * C_i / S)         otherwise
R = B - sum(P_i)
```

If `B > 0`, contributor j's refund is `floor(R * deposit_j / B)`. Allocate any remaining integer dust in original deposit order, up to each contributor's unused deposit capacity (dust < contributor count; disclose this rule). If `B == 0`, refund total is zero. Allocations do not depend on claim order. Example: approved costs 6, 3, 1 USDC, 7.5 USDC budget -> 4.5, 2.25, 0.75 USDC; no refunds. With budget 12 USDC -> full costs and 2 USDC refunds. Test zero reports, zero deposits, partial quorum and base-unit rounding. This is a reference-cost reimbursement, not an invoice or guaranteed cost coverage. The policy can favor high-volume providers; caps limit concentration but do not prove fairness.

### 3.5 Invariants & failure behavior

- All amounts nonnegative. Before finalization, no payout/refund and no reserve allocation. After finalization: `booked_total == paid_total + refunded_total + reserved_payout + reserved_refund`.
- `sum(P_i) <= min(B,S)`; no operator receives more than its approved capped cost. No report without quorum receives funds. No contributor can receive more than its contribution. Dust policy must preserve this last bound: assign residual only to contributors with remaining capacity in original order (iterate at most eight), starting with the first; never exceed deposited amount.
- No spend from raw SAC balance, no withdrawals to arbitrary addresses, no duplicate approvals or claims. Unsolicited transfers are excluded from book accounting. A standard non-clawback QTEST asset is used for dev; the issuer/network's own freezing, clawback or other asset controls remain external risks, not contract guarantees.
- If token transfer fails (trustline missing/full, freeze, insufficient balance), entire invocation fails atomically. Other recipients can claim independently. Restore trustline/capacity and re-simulate before retry; a failed claim does not advance accounting. Distinguish simulation rejection from a landed failed transaction; fees are not refunded by application rollback.
- At `now == usage_end`, reports allowed; at `now == close_at`, funding/report/approval prohibited, finalize permitted. No off-chain scheduler is trusted for time. If fewer than two reviewers approve, those reports expire economically and the corresponding unallocated pool is refundable.
- Authenticity of signed receipts and reviewer quorum do not prove that physical traffic occurred. Two reviewers can collude; providers can generate useless traffic. Admission, caps and manual evidence review are pilot trust assumptions. No automated slashing or claim of trustless metering.

### 3.6 Typed errors and events

`#[contracterror]`, `#[repr(u32)]`: `1 InvalidRole`, `2 InvalidAsset`, `3 InvalidPolicy`, `4 InvalidAmount`, `5 WrongPhase`, `6 ContributorLimit`, `7 BalanceCapExceeded`, `8 UnknownOperator`, `9 UnknownReviewer`, `10 ReportExists`, `11 UnknownReport`, `12 ReportMismatch`, `13 DuplicateApproval`, `14 AlreadyFinalized`, `15 NotFinalized`, `16 NoEntitlement`, `17 AlreadyClaimed`, `18 AlreadyRefunded`, `19 ArithmeticOverflow`, `20 InvalidCommitment`, `21 UnknownContributor`. Host authorization/SAC failures may surface as host errors rather than typed codes.

Use `#[contractevent]` with short stable topics and bounded payloads (confirm macro syntax against SDK 25.3.2): `deposit(from, amount)`, `report_submitted(operator, mib, commitment)`, `report_approved(operator, reviewer, approval_count)`, `round_finalized(booked, approved_cost, reserved_payout, reserved_refund)`, `payout_claimed(operator, amount)`, `refund_claimed(contributor, amount)`. Index relevant role addresses; do not emit peer pairs or user metadata. Events/arguments and transaction timing are public.

## 4. 48-hour Testnet Go/No-Go spike

Follow [TESTNET-AND-DEMO.md](./TESTNET-AND-DEMO.md) for exact test fixtures, commands, gates and evidence fields. All tests are currently **not run**.

- Hour 24: isolated Rust crate tests/build, repeatable QTEST deployment, measured synthetic workload, funding, report/approval, finalization, payout and refund happy paths; wrong signer and duplicate actions rejected.
- Hour 48: QTEST landed SAC failure/rollback and recovery, edge cases and official Circle USDC core flow. Verify Circle issuer from official docs and derive SAC using pinned SDK. Obtain Circle test funds manually early; QTEST is not a substitute for final USDC evidence.
- Go only if both gates pass, artifacts are reproducible and independent review finds no unresolved critical invariant failure. Otherwise No-Go for this candidate; report to team and leave active Dur / Qubrion fallback untouched. No automatic switch of team project.

## 5. Minimal two-screen UI & 30-second live demo

Stack: Vite + React + TypeScript, static HTTPS, `@stellar/stellar-sdk` 17.5.0, Varial (`@stellar/varial-sdk`, formerly Freighter per repository notes; confirm package API in spike). No hosted backend, no embedded secrets. Scripts run locally for measuring and reviewing. UI reads ledger state directly via configured Testnet RPC. Pin the network passphrase, contract, SAC and issuer; show all to reviewers. Validate trustline and available capacity before signing; simulate, prepare, sign with wallet, submit, poll until success/failure, refresh authoritative state. Do not show success on pending response. All copy English.

- `/#/`: sponsor dashboard with asset, available funding window, caps, approved eligible cost, deposits and refund action when eligible. Show terms and expected transaction effects before signing. Wallet-free read view.
- `/#/detail`: operators and reviewer status, aggregate MiB, reference cost, approval status, phase and immutable allocations. Reviewer can approve exact selected report; operator can claim; anyone can finalize at ledger deadline. Display public hashes and clearly mark simulated media workload. No user analytics.

30-second rehearsal: pre-fund and preapprove real synthetic-workload reports, finalize in advance so no live timer. 0–6s show three capped costs and 7.5 USDC pooled; 6–12s show deterministic allocations and two reviewer approvals; 12–23s operator A signs `claim` for 4.5 USDC; 23–30s show confirmed wallet delta, updated reserve and transaction hash. If RPC confirmation exceeds stage time, show pending honestly and separate previously recorded successful evidence; do not present recording as live. See detailed demo plan.

## 6. Risks, dependencies & mitigations

| Risk | Mitigation / acceptance limit |
| --- | --- |
| Dishonest or colluding meters | Bilateral signed receipts, distinct 2/3 reviewers, immutable caps, explicit trust model; no real-world proof claim. |
| Funding shortfall or reviewer abstention | Proportional distribution, zero for unapproved reports, deterministic refunds, public finalize. No guarantee of funding sufficiency. |
| Fake workload or operator Sybil | Pilot allowlist of independently verified organizations, rate/cap, reviewers reject suspicious synthetic padding. Collusion remains unsolved. |
| Public metadata | Aggregate per provider only, fixed windows, salted commitments, restricted off-chain manifests; public addresses, values, times and possible correlation remain. |
| Missing trustline / SAC failure | Preflight; atomic rollback test; independently retry claim/refund after correction. |
| Asset issuer control / lost key / TTL | Testnet only; no issuer-control bypass; disclose lost keys, archival restoration and direct-transfer limitations. |
| RPC/wallet/faucet availability | Pinned config, pre-fund Circle test accounts immediately, QTEST dev fallback, rehearse, record evidence. No false USDC pass. |
| FASP / FediPay overlap | Differentiate reference bandwidth reimbursement from shared storage and usage-based user funding. Interview operators; no first-ever claim. |
| Sponsor APIs / external price feeds | Out of scope. No sponsor-prize or multi-tool bonus claim. |
| Schedule | Freeze scope; one contract, local HTTP fixture, two UI screens. No real Mastodon install before core gate. |

## 7. Definition of done (DoD)

1. Isolated candidate crate builds without warnings (`cargo test --locked --manifest-path fedcommons/contract/Cargo.toml`; release Wasm build same manifest), leaving existing `src/` unchanged. SDK `=25.3.2`, Rust 1.98+ / `wasm32v1-none`, Node 22+, Stellar SDK 17.5.0 as repository baseline; verify actual local versions and record lockfiles. Do not claim Dur tests as FedCommons tests.
2. All Hour 24 and 48 checks pass with inspectable QTEST and official USDC transaction evidence, exact balance deltas, rejection/rollback evidence and reproducible instructions. No secret keys in Git.
3. Actual measured fixture emits no user fields, mismatched receipts are rejected, two independent approval identities are enforced. Review data-minimization claims and document remaining leakage.
4. Two clean live rehearsals and a recorded demo; English candidate README states how to run, tools used, real user problem and limits. Final submission README/branch changes require team decision; the plan-only push does not replace root README.
5. Public repo linked on Stellar Passport; every teammate has own builder profile connected to GitHub. Confirm final submission branch/URL with organizer/team. Internal freeze Dec 19, submit by Dec 20 (time zone/hour unconfirmed; do not rely on Dec 23 card). Sponsor requirements only if opting into sponsor track.

### Proposed execution schedule (Dec 11–20, 2026)

| Dates | Deliverables | Owner role (assign in team) |
| --- | --- | --- |
| Dec 11 | Review this plan; secure Testnet USDC; agree on trust model and rate | All / integration |
| Dec 11–12 | Rust contract and unit tests; HTTP meter and fixtures in parallel; Hour 24 QTEST | Contract + protocol |
| Dec 12–13 | Hour 48 rollback, USDC, independent review; binary Go/No-Go | Integration + reviewer |
| Dec 14–16 | Two screens, wallet integration, evidence display | Frontend + integration |
| Dec 17–18 | End-to-end regression, operator feedback if available, docs/video and rehearsal | All |
| Dec 19–20 | Internal freeze, submission and eligibility check | Team lead |

Proposed isolated implementation tree (future, not included in this plan-only package): `fedcommons/contract/`, `fedcommons/meter/`, `fedcommons/scripts/testnet/`, `fedcommons/web/`, `fedcommons/README.md`. Reuse root SDK/lockfile for Node scripts where practical; pin frontend dependencies separately. No edits to existing root Cargo or package files without team approval.

Companion docs: [measurement and privacy protocol](./MEASUREMENT-PROTOCOL.md), [Testnet and demo](./TESTNET-AND-DEMO.md), [research and eligibility](./RESEARCH.md), [task checklist](./TASKS.md).

