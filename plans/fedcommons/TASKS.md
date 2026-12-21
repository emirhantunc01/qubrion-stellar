# FedCommons — Implementation backlog

All items are proposed and unchecked. Assign owners during team review; do not assume a team size or authority to change the active project. Core is intentionally small. Priority P0 = gate-critical; P1 = demo/submission; P2 = stretch only after core passes.

| ID | Priority | Work item | Depends on | Acceptance |
| --- | --- | --- | --- | --- |
| F01 | P0 | Agree on candidate, pilot roles, fixed rate, scope and isolated directory | — | Team approval; no changes to Dur/fallback. |
| F02 | P0 | Fund Testnet wallets, verify USDC issuer/SAC and trustlines | F01 | Fee balances, official test asset, capacity, no secrets in repo. |
| F03 | P0 | Create isolated Rust crate and pinned lock | F01 | Locked build and version records. |
| F04 | P0 | Implement config, storage, deposits and approvals | F03 | U01–U04 pass. |
| F05 | P0 | Implement deterministic settlement, claims, refunds, TTL | F04 | U05–U12 pass. |
| F06 | P0 | HTTP synthetic media fixture and aggregate counters | F01 | Exact 4/2/3/1 MiB transfers, no user-level logs. |
| F07 | P0 | Canonical receipt signing, manifest, validation CLI | F06 | Signature/mismatch/replay tests pass. |
| F08 | P0 | Node Testnet deploy/setup/E2E and evidence | F02,F05,F07 | Hour 24 QTEST passes. |
| F09 | P0 | Landed rollback and recovery, official USDC E2E | F08 | Both Hour 48 gates pass; reproducible evidence. |
| F10 | P0 | Independent security review and Go/No-Go | F05,F07,F09 | No unresolved critical flaws; decision recorded. |
| F11 | P1 | Vite/React sponsor and operator/reviewer views | F08 | Two screens show authoritative ledger data. |
| F12 | P1 | Wallet adapter and preflight/error handling | F09,F11 | Wrong network/asset fails closed; confirmation not optimistic. |
| F13 | P1 | Privacy review and evidence hygiene | F07,F12 | No user-level metadata or secrets in artifacts. |
| F14 | P1 | Two rehearsals, README, demo recording and public repo link | F10,F12,F13 | English docs, actual hashes, eligibility checked. |
| F15 | P2 | Interview operators / assess cost rates and fairness | F01 | Consented notes; no fabricated feedback. Can start in parallel if capacity. |
| F16 | P2 | Real Mastodon/FASP adapter feasibility | F10 | Separate optional prototype; no claim of deployment if not done. |
| F17 | P2 | ZK and anti-collusion research | F10 | Research proposal only; not a gate dependency. |

## Parallel role assignments (proposed)

- Contract engineer: F03–F05, review auth and conservation.
- Protocol engineer: F06–F07, privacy checks, optional operator research.
- Integration engineer: F02, F08–F09, evidence, wallet preflight.
- UI/demo engineer: F11–F14. Independent reviewer should not solely audit their own implementation. Combine roles if team smaller; nobody is assigned by this document.

## Critical path and cuts

F01 -> F03/F06/F02 -> F05/F07 -> F08 -> F09 -> F10 -> F14. UI may begin against fixtures but must not block Hour 48. If schedule slips, cut styling, charts, real Mastodon, sponsor integrations and ZK. Keep actual testnet payments, quorum, rollback, refunds, measurement fixture and privacy disclosures. Do not claim GO with mocked USDC or unexecuted tests. See [implementation plan](./IMPLEMENTATION-PLAN.md) and [test plan](./TESTNET-AND-DEMO.md).

## Final submission checklist

- [ ] Team approves candidate and branch strategy.
- [ ] All required Rust and Testnet checks actually pass.
- [ ] Official Circle USDC verified; actual transaction hashes recorded.
- [ ] No secrets, user data, untracked test credentials or fabricated metrics.
- [ ] Two UI rehearsals and demo recording, English run instructions.
- [ ] Public repo and project link on Stellar Passport; every member has GitHub-linked builder profile.
- [ ] Team confirms submission deadline/time zone and track; no unsupported bonus claim.
- [ ] Internal freeze Dec 19; submit by Dec 20.
