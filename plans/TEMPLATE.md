# Idea Implementation Plan Template (`plans/<idea-slug>/IMPLEMENTATION-PLAN.md`)

> **Instructions for Teammates & AI Agents:** Copy this template to `plans/<idea-slug>/IMPLEMENTATION-PLAN.md` on a dedicated branch (`idea/<idea-slug>`). Match the concrete, testable engineering rigor of [`plans/dur/IMPLEMENTATION-PLAN.md`](./dur/IMPLEMENTATION-PLAN.md) — avoid vague product slides and verify all Stellar/Soroban assumptions against our pinned toolchain before proposing a design.

---

## 1. One-Sentence Pitch & Hackathon Track Fit
- **Idea Name:** `<Name>`
- **One-Sentence Pitch:** *"<Who uses it, what happens on-chain, and what concrete user outcome is guaranteed?>"*
- **Target Track:** (`Payments & Remittances` / `Builder Tools` / Sponsored `Fystack` or `Gaian`)
- **Why Stellar / Soroban Is Required:** Explain what fails or cannot be trusted without a Soroban smart contract (e.g., cryptographic invariant, atomic multi-party state transition, or non-custodial timelock).

---

## 2. MVP Scope & Explicit Non-Goals
### In Scope (Core 2-Week MVP)
- List exact user flows, roles, supported assets (default: Testnet USDC SAC + `QTEST` dev mode), and minimal assumptions.

### Explicit Non-Goals
- List what is intentionally excluded (off-ramp/banking, KYC, admin backdoors, extra oracle/API layers that do not directly prove the core claim).

---

## 3. Soroban Smart Contract Specification
- **Deployment & Constructor:** Exact `__constructor(...)` parameters, immutable configuration, and asset checks (`token.executable() == Some(Executable::StellarAsset)`).
- **State & Storage Layout:** Instance vs persistent storage keys, bounded collections (e.g., max queue/slot limits), explicit vault accounting (never trust raw token balance for spendable credit), and TTL policy (`extend_ttl` clamped to `max_ttl()`).
- **Entry Points & Auth Matrix:** Exact signatures, `require_auth()` rules, and who can vs cannot trigger each state transition.
- **Cryptographic Invariants & Edge Cases:** What is mathematically impossible (e.g., griefing, double-spend, silent admin redirect, deadline boundary `==` vs `>`).
- **Typed Errors (`#[contracterror]`) & Events (`#[contractevent]`):** Numbered error enum and indexed event schemas.

---

## 4. 48-Hour Testnet Go/No-Go Spike (`scripts/testnet/`)
Define the exact binary bar that proves the idea works end-to-end on Stellar Testnet within 48 hours:
- **Rust Unit Tests (`cargo test --locked`):** Required positive, negative, auth (`MockAuth`), rollback, and TTL tests.
- **Hour 24 Gate (`QTEST`):** Deploy via pure Node.js (`@stellar/stellar-sdk 17.5.0`, no `stellar` CLI needed) and prove core happy path + failure rejections.
- **Hour 48 Gate (`QTEST` + Official Circle USDC):** Prove edge-case recovery/rollback (e.g., removed trustline `FAILED` rollback) and repeat the core flow against official Circle Testnet USDC SAC (`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`).
- **Fallback Plan:** State clearly when to pivot back if Hour 48 misses its gate.

---

## 5. Minimal 2-Screen Demo UI & 30-Second Live Demo Choreography
- **Stack:** `Vite + React + TypeScript`, static HTTPS, zero backend, Varial (`@stellar/varial-sdk`, formerly Freighter) adapter.
- **Screen 1 (`/#/`):** Inputs, pre-sign invariant summary, preflight checks.
- **Screen 2 (`/#/detail` or role console):** Wallet-free read view, ledger-synced countdown/state, single clear primary action.
- **30-Second Live Demo Script:** Step-by-step choreography across pre-funded browser profiles without waiting on long timers on stage.

---

## 6. Top Risks, Oracle/API Dependencies & Concrete Mitigations
| # | Risk / External Dependency | Concrete Mitigation |
| :--- | :--- | :--- |
| **1** | *(e.g., external oracle/API downtime or rate limit)* | *(concrete fallback or proof of Testnet availability)* |
| **2** | *(e.g., trustline / clock skew / double-submit)* | *(concrete preflight & ledger-time check)* |

---

## 7. Definition of Done (DoD)
1. `cargo test --locked` and `cargo build --locked --release --target wasm32v1-none` pass cleanly with zero warnings in `src/`.
2. Repeatable Testnet E2E evidence (`last-run.json`) records hashes, ledgers, events, and exact balance deltas.
3. 2-screen UI runs two consecutive 30-second Testnet rehearsals cleanly with Varial/Freighter.
4. Repository, English `README.md`, and demo recording meet Build Your Bridge submission requirements (deadline **Dec 20, 2026**).
