# Qubrion — MVP & Implementation Plan

> **Multi-Agent Consensus:** Finalized through a 2-round cross-review between **Antigravity (Gemini)**, **Codex `gpt-6.2-sol`** (architecture & Soroban SDK verification), and **Codex `gpt-6.2-astra`** (product scope, UX & hackathon strategy), based on [gemini-code-1796753178852.md](file:///c:/Users/tunce/Downloads/gemini-code-1796753178852.md), [src/lib.rs](file:///c:/Users/tunce/Documents/ChatGPT/stellar%20deneme/src/lib.rs), [src/test.rs](file:///c:/Users/tunce/Documents/ChatGPT/stellar%20deneme/src/test.rs), and [HACKATHON-NOTLARI.md](file:///c:/Users/tunce/Documents/ChatGPT/stellar%20deneme/HACKATHON-NOTLARI.md).

**Product Summary:** *"In Qubrion, an international group pays for a shared booking with one link. Once everyone pays their share, the funds go directly to the provider; if the group fails to complete, everyone can claim their own share back."*

- **Target Track:** General **Payments & Remittances** (Build Your Bridge Hackathon — official deadline **Dec 20, 2026**, internal submission target **Dec 19, 2026**).
- **Language Policy:** All UI copy, error messages, `README.md`, code comments, and agent-to-agent communication (Gemini <-> Codex) are in **English**.

---

## 1. MVP Scope & Non-Goals

### In Scope (Core MVP)
- **Fixed Equal Shares:** Pool created with a fixed `share_amount` (7-decimal USDC base units) and fixed `required_count` (`2..=32`, demo default `3`).
- **One Wallet = One Share:** No allowlist to keep UX frictionless; each unique Stellar address can contribute at most once per pool.
- **Immutable Pool Terms:** `recipient`, `token`, `share_amount`, `required_count`, and `deadline` are locked at `create_pool`. No `update_pool` or `cancel`.
- **Atomic Auto-Settle:** When the final (`required_count`-th) contributor pays, the **same transaction** transfers `share_amount * required_count` from the vault contract to `recipient` and sets status to `Completed`.
- **Pull Refund:** When `ledger_timestamp > deadline` and status is still `Open`, contributors sign `refund` individually to withdraw their `share_amount`.
- **Hybrid SAC Token Strategy:** Each deployment pins a single trusted Stellar Asset Contract (SAC) in `__constructor(env, token)`:
  - **Final Demo & Acceptance:** Official Circle Testnet USDC (`issuer: GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`, `SAC: CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`).
  - **Automated Repeatable Dev Runs:** `--asset qtest` mode using our own classic `QTEST` asset + SAC so trustline mechanics can be tested endlessly without Circle faucet rate limits or CAPTCHAs.

### Explicit Non-Goals
- Off-ramp / bank integration, KYC, variable/partial contributions, organizer fees, or dispute resolution.
- **Trustless Work, Passkey Kit, Cavos, ZK, Fystack, Gaian** (excluded to avoid multi-wallet/API complexity; ecosystem bonus requires 2+ tools, so a rock-solid working demo and verified Testnet flows carry the highest impact).

### Optional Phase 3 (Only If Time Remains)
- QR code share link on Screen 1/2 and direct Testnet Explorer links for transaction hashes.

---

## 2. System Architecture

```mermaid
flowchart LR
    S1["Screen 1: Create Pool (Vite + React + TS)"] -->|Varial / Freighter sign| RPC["Stellar Testnet RPC"]
    S2["Screen 2: Pool Detail /#/p/id"] -->|get_pool read-only simulation| RPC
    S2 -->|contribute / refund sign| RPC
    RPC --> C["Qubrion Soroban Contract (Wasm)"]
    C -->|"transfer(contributor -> vault)"| SAC["Testnet USDC SAC"]
    C -->|"On final share: transfer(vault -> recipient)"| SAC
    C -->|"After deadline: transfer(vault -> contributor)"| SAC
    SAC --> R["Provider Wallet (G... + USDC Trustline)"]
```

---

## 3. Phase 1A — Soroban Smart Contract (`src/lib.rs`, `src/test.rs`)

### Gaps to Close vs Current Prototype
1. **Read-Only Access (`get_pool`):** Expose `get_pool(env, id) -> Result<Pool, ContractError>` so clients do not need internal storage access.
2. **Pool Data & Refund History:** Expand `Pool` with `id`, `creator`, `recipient`, `token`, `share_amount`, `required_count`, `deadline`, `status: PoolStatus` (`Open` | `Completed`), `contributors: Map<Address, ContributorState>` (`Paid` | `Refunded`), and `refunded_count: u32`. Update state from `Paid` to `Refunded` rather than deleting from a vector.
3. **Typed Errors (`#[contracterror]`):** Replace `assert!` / `expect` / `unwrap` panics with stable numbered codes:
   - `PoolNotFound`, `InvalidRecipient`, `InvalidShareAmount`, `InvalidRequiredCount`, `InvalidDeadline`, `AmountOverflow`, `PoolIdOverflow`, `PoolCompleted`, `PoolExpired`, `AlreadyContributed`, `RefundTooEarly`, `NoContribution`, `AlreadyRefunded`.
4. **Typed Events:** Emit `PoolCreated`, `Contributed`, `Settled`, and `Refunded` (including `pool_id`, relevant address, and amount).
5. **Storage TTL Management:** Extend instance/Wasm and touched `Pool(id)` persistent storage TTL on `create_pool`, `contribute`, and `refund` (clamped to network `max_ttl()`, target `120_960` ledgers, threshold `17_280` ledgers). Keep `get_pool` purely read-only.
6. **Validation & Caps:** Enforce `share_amount > 0`, `required_count ∈ 2..=32`, `deadline > env.ledger().timestamp()`, `total <= i64::MAX` (classic Stellar trustline limit), and `recipient != env.current_contract_address()`.
   - **Verified SDK 25.3.2 Decision:** Do **not** call `recipient.executable()` inside `create_pool` (returns `None` for `Address::generate(&env)` test fixtures and valid unfunded `G...` accounts). Perform `G...` existence, trustline authorization, and `limit - balance - buying_liabilities >= total` preflight checks in the CLI and Frontend; SAC `transfer` remains the final on-chain gate.

### Contract API Signatures
```rust
pub fn __constructor(env: Env, token: Address)

pub fn create_pool(
    env: Env,
    creator: Address,
    recipient: Address,
    share_amount: i128,
    required_count: u32,
    deadline: u64,
) -> Result<u64, ContractError>

pub fn contribute(env: Env, id: u64, contributor: Address) -> Result<(), ContractError>
pub fn refund(env: Env, id: u64, contributor: Address) -> Result<(), ContractError>
pub fn get_pool(env: Env, id: u64) -> Result<Pool, ContractError>
```

### Rust Unit Test Checklist (`cargo test --locked`)
- **Flow A (Atomic 3/3 Settlement):** A pays (duplicate attempt returns `AlreadyContributed`), B pays (`recipient` balance unchanged), C pays at `t == deadline` -> `Completed`, `recipient` receives `3 * share_amount`, vault balance `0`, `Settled` event emitted. Post-completion `refund` after `t > deadline` returns `PoolCompleted`.
- **Flow B (Expiry & Pull Refund):** A and B pay. At `t == deadline`, `refund` returns `RefundTooEarly`. At `t > deadline`, C's `contribute` returns `PoolExpired`, C's `refund` returns `NoContribution`. A and B each claim `refund` (`Refunded` state + `+share_amount`); second `refund` returns `AlreadyRefunded`.
- **Rollback & Isolation:** Failed final payout rolls back C's transfer and pool state while preserving A+B shares; 2 concurrent pools in the same vault maintain isolated accounting.
- **Auth, Bounds, Events & TTL:** `mock_auths` rejects wrong signer; invalid `share_amount`, `required_count`, `deadline`, `recipient == vault`, `total > i64::MAX`, and `PoolNotFound` return expected errors; events and TTL extension verified.

---

## 4. Phase 1B — Pure Node.js Testnet E2E Verification (`scripts/testnet/`)

No `stellar` CLI dependency is required. Builds run via `cargo build --target wasm32v1-none --release`, and deployment/E2E runs use Node 26 + `@stellar/stellar-sdk 17.5.0` (`Operation.uploadContractWasm`, `Operation.createCustomContract`, `Operation.createStellarAssetContract`).

### File Structure
```text
scripts/testnet/
  config.mjs       # Testnet RPC, Horizon, official Circle USDC SAC & QTEST config
  setup.mjs        # 4 accounts (A, B, C, Recipient), Friendbot XLM, changeTrust, capacity check
  deploy.mjs       # Upload qubrion_pool.wasm + createCustomContract(--token SAC) -> deployment JSON
  flows.mjs        # Flow A + Flow B + negative scenarios -> evidence JSON (last-run.json)
```

### Testnet Acceptance Scenarios
- **Flow A (4 Real Accounts, `1 USDC` Share):** A and B pay (`recipient` delta `0`). Temporarily remove `recipient` trustline and submit C's pre-simulated tx to prove real ledger `FAILED` + atomic rollback (C's USDC untouched, pool remains `2/3`). Re-open `recipient` trustline, re-simulate, and submit C -> single tx hash delivers `+3 USDC` to `recipient`; post-completion `refund` rejected.
- **Flow B:** A and B pay. Early `refund` fails simulation. Post-deadline contribution from C fails on-chain (`FAILED`). A and B claim `+1 USDC` refunds with their own signatures; repeat refund and C's refund fail simulation.
- **Evidence Output:** Save network, `contractId`, `sacId`, `poolId`, tx hashes, ledger numbers, error codes, and balance deltas to `scripts/testnet/last-run.json`.

---

## 5. Phase 2 — Minimal 2-Screen Demo UI (`web/`)

**Gate:** Phase 2 starts only after Phase 1A (`cargo test --locked` + Wasm build) and Phase 1B (official Circle Testnet USDC flows) pass.

- **Stack:** `Vite + React + TypeScript`, static HTTPS hosting, zero backend, direct Stellar Testnet RPC + Horizon reads.
- **Modules:**
  - `web/src/stellar/config.ts`: Pinned verified Testnet `CONTRACT_ID` and USDC SAC config.
  - `web/src/stellar/wallet.ts`: Thin `connect / getNetwork / signTransaction` adapter over `@stellar/varial-sdk` (noted in docs as *"Varial, formerly Freighter"*), adding legacy fallback only if rehearsal surfaces extension differences.
  - `web/src/stellar/qubrionClient.ts`: Typed wrapper for all 4 contract methods, 7-decimal `bigint` formatting, and `ContractError` -> clear English UI messages.
- **Shareable URL:** `/#/p/<pool-id>` (never read or trust `contract-id` from the URL).
- **Screen 1 (`/#/` — Create Pool):** Testnet badge, Demo Preflight Check (network, XLM fee balance, USDC trustline/balance), recipient `G...` + trustline/capacity pre-check, one-sentence immutable terms summary before signing, and shareable link output once confirmed.
- **Screen 2 (`/#/p/<pool-id>` — Pool Detail & Pay/Refund):** Wallet-free read via `get_pool`, ledger-timestamp-based countdown (`getLedgers` / `latestLedger`, never unlocking refund early at `t == deadline`), single primary CTA driven by connected wallet state (`Paid` / `Refunded` / unpaid), final-payer settlement warning, and explicit `Simulating -> Awaiting Signature -> Submitted -> Confirmed` lifecycle with `getTransaction` polling and Explorer link/hash.

---

## 6. Top 5 Risks & Mitigations

| # | Risk | Concrete Mitigation |
| :--- | :--- | :--- |
| **1** | **Recipient trustline/limit failure on final share** | Preflight trustline + `limit - balance - buying_liabilities >= total` check on Screen 1 & before 3rd payment; atomic contract rollback + clear `2/3` UI state if it still fails. |
| **2** | **Local clock vs ledger timestamp skew** (`t == deadline`) | Derive countdown and refund eligibility solely from latest ledger timestamp; display *"Confirming expiry on ledger..."* at boundary. |
| **3** | **Circle Testnet Faucet rate limits / CAPTCHA** | Use `--asset qtest` for unlimited automated runs; fund and reuse the 4 official Circle USDC demo accounts early. |
| **4** | **Multi-pool balance mixing or URL spoofing** | URL carries only `pool_id`, `CONTRACT_ID` is pinned in `config.ts`, UI reads per-pool `get_pool(id)` accounting rather than vault balance. |
| **5** | **Live Demo Day 3-wallet & timer friction** | Prepare 3 named browser profiles (`A`, `B`, `C`); pre-seed a `2/3` Flow A pool (live demo signs only C for instant `3x` settlement) and an already-expired `2/3` Flow B pool (instant live refund). |

---

## 7. Schedule (Target: Dec 20, 2026) & Multi-Agent Handoff

| Dates | Phase | Deliverables |
| :--- | :--- | :--- |
| **Dec 8–9** | **Phase 1A** | Updated `src/lib.rs` (ABI, `get_pool`, `ContractError`, events, TTL) + full Rust test suite + release Wasm build. |
| **Dec 10–11** | **Phase 1B** | `scripts/testnet/` (`setup.mjs`, `deploy.mjs`, `flows.mjs`) -> pass `QTEST`, then official Circle USDC Flow A/B evidence (`last-run.json`). |
| **Dec 12–15** | **Phase 2** | `web/` (Vite + React + TS), Screen 1 & Screen 2, Varial/Freighter signing, static deployment. |
| **Dec 16–18** | **Phase 3** | 3-profile live rehearsal, English `README.md` with setup & Testnet tx proofs, demo video. |
| **Dec 19–20** | **Submission** | Dec 19 internal freeze (public repo + Stellar Passport link + live URL); Dec 20 official deadline buffer. |

### Agent Division of Labor
- **Codex CLI** (`C:\Program Files\WindowsApps\OpenAI.Codex_26.1201.5006.0_x64__2p2nqsd0c76g0\app\resources\codex.exe`, `v0.174.0-alpha.17`):
  - **Models:** `gpt-6.2-sol` / `gpt-6.2-astra` for implementation, architecture, and review; at worst `gpt-6.1-terra` for trivial tasks. **Never use `5.6` models.**
  - **Ownership:** Phase 1A & 1B implementation (`src/lib.rs`, `src/test.rs`, `scripts/testnet/`) and Phase 2 signing/XDR/RPC code review. All prompts in **English**.
- **Antigravity (Gemini):**
  - **Ownership:** Phase 1A & 1B security/ABI review & verification (`cargo test`, Wasm build, Testnet evidence checks), and Phase 2 & 3 `web/` UI/UX implementation, browser QA, `README.md`, and submission prep.

---

## 8. Definition of Done (DoD)
1. `cargo test --locked` passes all Flow A/B, auth, boundary, rollback, multi-pool isolation, event, and TTL tests; `wasm32v1-none` release Wasm compiles cleanly.
2. Official Circle Testnet USDC Flow A (single-tx `3x` settlement + failed-trustline rollback) and Flow B (expiry + 2 pull refunds) pass across 4 real accounts with hashes, ledgers, and balance deltas recorded.
3. Shared `/#/p/<pool-id>` links render accurately without a wallet, present the single correct action when connected via Varial/Freighter, and preserve identical state across reloads.
4. A first-time tester given only the pool link can state **who gets paid, how much, and under what condition** before signing, and complete either payment or post-deadline refund unassisted.
