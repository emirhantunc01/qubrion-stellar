# FedCommons — Testnet gates and live demo

Status: planned, no tests executed. The gates below are acceptance criteria, not results.

## Environment and setup

Use isolated paths under `fedcommons/` only after the team selects this candidate. Root `src/`, Cargo files, `plans/dur/` and `qubrion-fallback` remain unchanged. Rust 1.98+, `wasm32v1-none`, `soroban-sdk = "=25.3.2"`, Node >=22 and `@stellar/stellar-sdk` 17.5.0 per repository baseline. Verify actual tool versions; commit the candidate Cargo.lock. Reuse root Node lock where possible.

Planned commands (after implementation; these files do not yet exist):

```sh
rustup target add wasm32v1-none
cargo test --locked --manifest-path fedcommons/contract/Cargo.toml
cargo build --locked --release --target wasm32v1-none --manifest-path fedcommons/contract/Cargo.toml
npm ci
node fedcommons/scripts/testnet/setup.mjs --asset qtest
node fedcommons/scripts/testnet/spike.mjs --asset qtest
node fedcommons/scripts/testnet/setup.mjs --asset usdc
node fedcommons/scripts/testnet/spike.mjs --asset usdc
```

Use pure Node SDK, no mandatory Stellar CLI. Upload Wasm, deploy constructor-initialized contract using SDK `Operation.uploadContractWasm` and `Operation.createCustomContract`; use SDK `Operation.createStellarAssetContract` for team-issued QTEST. Confirm exact SDK invocation with existing repo examples and pinned package. Simulate/assemble transactions, sign authorized entries/source as required, send and poll `getTransaction` until terminal status; do not treat send response as settlement. Testnet passphrase `Test SDF Network ; September 2015`; verify RPC network passphrase. Testnet RPC `https://soroban-testnet.stellar.org` (verify availability); use Horizon Testnet for classic trustline setup/preflight if needed. No production network option. Keep secrets in ignored local env/OS key store; never include secret keys, signed authorization payloads with unnecessary data, or API credentials in public evidence.

Actors: three operator wallets A/B/C, three reviewer wallets V1/V2/V3, two sponsor wallets D1/D2, unrelated attacker X, dedicated QTEST issuer. Fund fee accounts with Friendbot; create trustlines and ensure receiving capacity. QTEST must not enable clawback/freeze controls. Circle USDC requires manual faucet funding (rate limits / CAPTCHA); do this before writing UI. Official Circle Testnet issuer from repository and Circle docs: `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`. Expected SAC from repo: `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`. Verify issuer against https://developers.circle.com/stablecoins/usdc-contract-addresses and derive SAC using SDK/network passphrase, compare expected value and verify actual executable before accepting USDC gate. Do not mint a lookalike USDC. Live endpoint and SAC validation are pending.

## Rust acceptance suite

Use local Soroban Env and testutils, real SAC fixture when possible, explicit authorizations in negative cases; use time control in local tests only. Suggested independent tests:

| ID | Starting state / action | Required observation |
| --- | --- | --- |
| U01 | Invalid asset, duplicate/disjoint roles, time/rate/cap bounds | Constructor rejects; valid SAC deployment succeeds. |
| U02 | Sponsor deposits 7.5; direct SAC transfer 1 outside deposit | Booked total 7.5 only; wrong signer, zero/negative amount and >8 unique donors rejected. |
| U03 | Reports at `usage_end-1`, `usage_end`, `close_at-1`, `close_at` | Exact boundaries enforced; no edits or duplicates. |
| U04 | V1 repeats approval, X approves, correct V2 approves | Only distinct registered reviewer identities count; altered commitment/units rejected; approvals bound to report. |
| U05 | Costs 6/3/1, budget 7.5, quorum on each | No early finalize; exact allocations 4.5/2.25/.75, conservation; repeated finalize rejected. |
| U06 | Costs 6/3/1, budget 12, sponsors 9/3 | Full payouts, refunds 1.5/.5, no residual or double refund. |
| U07 | No reports, no funding, partial quorum, fractional base-unit dust and caps | No divide-by-zero; unapproved allocation zero; rounding deterministic and deposit caps honored. |
| U08 | Wrong signer tries claim or refund; authorized one succeeds; replay | No redirect, no double payment; flags and balances unchanged on reject. |
| U09 | SAC rejects payout/refund (missing/full trustline or mock equivalent) | Whole application state and balances roll back; restore and retry exactly once. |
| U10 | Repeated mutations and public keepalive | TTL extension bounded by network max; flags durable; archival restoration path tested or documented with RPC evidence. |
| U11 | Max participants/amounts and checked arithmetic | No overflow, resource limits fit, bounded finalization loops. |
| U12 | Reviewer abstention + malicious contributor direct transfer | Finalization still succeeds; unapproved funds return to depositors; no spend of unsolicited funds. |

Additional off-chain tests: receipt signature validity, wrong contract/network/round, duplicate pairs, byte mismatch, altered hash/units, incomplete HTTP transfer and no user-level fields. Review canonical encoding using shared test vectors. Record actual pass counts only after execution.

## Hour 24 gate — QTEST

1. Build and run all required local tests; record versions, commit SHA and Wasm SHA-256.
2. Deploy fresh QTEST SAC/pool. Verify immutable config. Start time in near future relative to ledger; fixture traffic fully inside usage window. For automated short rounds, use sufficient Testnet margin (e.g. 2 min usage and 5 min review), never spoof ledger time. Demo only uses synthetic rate 1 test token/MiB, cap >=6.
3. D1 deposits 5.0, D2 2.5 QTEST via contract. Fixture exchanges A->B 4 MiB, A->C 2 MiB, B->A 3 MiB, C->A 1 MiB. Measure actual bytes; reconcile dual signatures; generate exact aggregate commitments.
4. Submit A/B/C reports (6/3/1). V1 and V2 approve each. Try X approval, duplicate V1 and mismatched commitment; all rejected. Test early finalize rejection. After ledger close, X may finalize without privileges. Verify exact allocations 4.5/2.25/0.75. X cannot claim A's entitlement. A/B/C claim with proper auth; duplicate A claim rejected. Verify balances, remaining reserves zero and no payment to X. Include separate overfunded/partial-quorum run to demonstrate refunds.
5. Gate passes only if real controlled transfers, successful on-chain settlement and recorded rejections all work. Simulated rejects are labeled as such; they do not replace Hour 48 landed rollback.

## Hour 48 gate — QTEST + official Circle USDC

QTEST: create fresh round as above. After finalization but before A claims, remove A's zero-balance QTEST trustline (operator A has not received tokens). To demonstrate **landed** SAC rollback, prepare/simulate claim when trustline exists, then remove trustline via separate authorized transaction with no conflicting sequence; submit prepared claim without re-simulation if still valid. If authorization/footprint or resource changes prevent a landed failure, adjust test setup, not the claim result; prove the failure reason and terminal `FAILED` status from RPC. If no landed failure is obtained, gate is not met. Compare A entitlement, claimed flag, reserves, pool and operator token balances before/after; XLM fees excluded from application invariants. Restore trustline, re-simulate, sign fresh claim and verify exact single delta. Repeat for refund in unit tests; live refund rollback is stretch. Run partial approval, zero funding, rounding and cap cases; confirm wrong signer and duplicate claim rejection. Verify public finalize and refunds even when one or more reviewers abstain.

USDC: verify official asset on Testnet, manually fund D1/D2, ensure all operators have trustlines. Deploy same Wasm, perform actual fixture -> deposit -> report -> two approvals -> finalize -> claim. Verify exact 7.5/4.5/2.25/.75 token deltas. Record testnet transaction IDs and events. Demonstrate one invalid signer and one duplicate action (preflight rejection acceptable if explicitly identified). No QTEST label substitution. If faucet access blocks USDC, mark gate failed/open, not passed.

**Decision:** GO only if Hour 24 and both Hour 48 asset gates pass and independent code review has no open critical issue. Otherwise NO-GO; report precise failure and do not overwrite team baseline. Active Dur and Qubrion fallback are team alternatives, not automatic migration targets.

## Evidence contract

Planned `fedcommons/scripts/testnet/last-run.json` (synthetic fixtures only):

```json
{
  "status": "NOT_RUN",
  "git_commit": null,
  "wasm_sha256": null,
  "sdk_version": "17.5.0",
  "network": "TESTNET",
  "asset": null,
  "issuer": null,
  "sac": null,
  "pool_contract": null,
  "ledger_window": null,
  "fixture_bytes": null,
  "reports": [],
  "checks": [],
  "gate": "NO_GO_UNVERIFIED"
}
```

Each check records ID, asset, action, expected result, actual status (`SUCCESS`, `FAILED`, `SIMULATION_REJECTED`, `NOT_RUN`), transaction hash if submitted, ledger if landed, error reason, relevant pre/post accounting and token balances in base-unit strings, event summaries, and pass boolean. Record public explorer links only for actual transaction hashes. Keep canonical synthetic evidence reproducible without credentials. Never commit secret material. Testnet resets can invalidate old deployment links; record dates and redeploy instructions.

## Two screens and demo script

UI stack Vite/React/TS; wallet connection via repo's Varial (formerly Freighter) adapter, actual API verified at integration. Wallet-free reads; no backend. `/#/` shows pool terms, asset and deposit/refund actions; `/#/detail` shows report approvals, final entitlements, claim and permissionless finalize. All copy English. Pre-sign summaries show exact amount, recipient contract/immutable operator, network, asset, role and ledger deadline. Clear `Pending`, `Confirmed`, `Rejected` states. Use Testnet only and fail closed on mismatched config. Never require user sign a private measurement manifest in the browser.

Live scene preconditions: pre-funded official USDC pool, three measured reports approved, finalization already confirmed, A unclaimed, pre-connected operator wallet, stable RPC and prepared screen. Avoid stage countdowns or CAPTCHA. Display the measurement report in read-only detail with synthetic fixture label.

| Time | Presenter action | Visible proof |
| --- | --- | --- |
| 0–6 s | Show 7.5 pool and 6/3/1 reference costs | Budget vs measured claims; no per-user fields. |
| 6–12 s | Show approvals and fixed payout 4.5/2.25/.75 | Allocation enforced by contract, not dashboard. |
| 12–23 s | A clicks Claim and signs wallet request | Actual Testnet call, no redirect. |
| 23–30 s | Show confirmation or honest pending state | Upon confirmation, A +4.5 and reserve -4.5, hash/explorer link. |

Two consecutive rehearsals on fresh instances or different eligible unclaimed operators; log durations. Provide prerecorded successful rollback and refund as supplementary evidence, not substitute live success. Record concise English video and a reproducible candidate README after implementation.
