# Dur — MVP & Implementation Plan

> **Multi-Agent Consensus:** Finalized by **Antigravity (Gemini)**, **Codex `gpt-6.2-sol`** (Soroban contract & Testnet spike spec), and **Codex `gpt-6.2-astra`** (product positioning, 2-screen UX & live demo choreography). See [AGENT-CHAT.md](./AGENT-CHAT.md) for the full design debate and security audit log.
> **Fallback Branch:** `qubrion-fallback` preserves the reviewed [Qubrion baseline](../qubrion/IMPLEMENTATION-PLAN.md) if the 48-hour Testnet Go/No-Go spike misses its gate.

**Product Summary & Pitch:**
> *"Dur ('Stop' in Turkish) lets families send everyday USDC remittances instantly on Stellar while giving a trusted guardian time to stop a larger payment if a scammer pressures someone to send it."*

- **Hackathon Track:** General **Payments & Remittances** (Build Your Bridge — official deadline **Dec 20, 2026**, internal target **Dec 19, 2026**).
- **Language Policy:** All UI copy, error messages, `README.md`, code comments, and agent-to-agent handoffs are in **English**.

---

## 1. MVP Scope & Non-Goals

### Core MVP (In Scope)
- **Single-Vault-Per-Deployment (`dur-vault`):** Each deployment pins one `owner`, one initial `guardian`, one trusted Stellar Asset Contract (`token`), and immutable timing/limit policy (`instant_limit`, `window_secs`, `transfer_delay`, `rotation_delay`).
- **Anti-Smurfing Fixed-Window Allowance:** `window_id = ledger.timestamp() / window_secs` shared across all recipients. `SendMode::Auto` settles immediately if `amount <= instant_limit - effective_window_spent`; otherwise locks the full `amount` into the `Pending` queue. `SendMode::QueueOnly` always queues.
- **Cryptographic Invariant (Guardian Can Only Stop):** The guardian's sole privileged action is `veto_transfer(id)`. The guardian can NEVER withdraw, redirect, execute, or block guardian rotation.
- **Owner-Signed Execution & Cancel:** `execute_transfer(id)` requires `owner.require_auth()` at `now >= execute_after` (preventing permissionless drain if the victim walks away). Owner can also call `cancel_transfer(id)` anytime while `Pending`.
- **Anti-Griefing Guardian Rotation:** Owner can `propose_guardian(new_guardian)` -> `apply_guardian_change(id)` after `rotation_delay` (`rotation_delay > transfer_delay`), or `cancel_guardian_change(id)`. Existing pending transfers keep their original `execute_after`.
- **Hybrid SAC Testing Strategy:**
  - `--asset qtest`: Dedicated issuer + SAC (`Operation.createStellarAssetContract`) for repeatable, rate-limit-free automated Testnet validation.
  - `--asset usdc`: Official Circle Testnet USDC (`issuer: GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5`, `SAC: CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`) for final Go/No-Go acceptance and Jury Demo.

### Explicit Non-Goals
- Multi-vault factory registry, off-ramp/bank APIs, KYC, fee taking, social recovery via M-of-N guardians, or Reflector oracle integration in Phase 1 (Reflector for volatile XLM thresholds is optional only after core USDC MVP passes).

---

## 2. Locked Soroban Contract Specification ([`src/lib.rs`](../../src/lib.rs))

### Constructor & Invariants
```rust
pub fn __constructor(
    env: Env,
    owner: Address,
    guardian: Address,
    token: Address,
    instant_limit: i128,
    window_secs: u64,
    transfer_delay: u64,
    rotation_delay: u64,
)
```
- **Role validation (`InvalidRole = 1`):** `owner != guardian`, and neither `owner` nor `guardian` may equal `env.current_contract_address()` or `token`.
- **Asset validation (`InvalidAsset = 2`):** `token.executable()` must match `Some(Executable::StellarAsset)` (verified against `soroban-sdk = "=25.3.2"`).
- **Policy validation (`InvalidPolicy = 3`):** `0 <= instant_limit <= i64::MAX as i128`, `window_secs > 0`, and `0 < transfer_delay < rotation_delay`.
- **Accounting (`available` + `locked`):** Explicit storage accounting (`available + locked <= i64::MAX as i128`). Only `deposit(from, amount)` credits `available`; unsolicited direct SAC transfers to the vault never create spendable credit.

### Entry Points
| Method | Auth | Behavior |
| :--- | :--- | :--- |
| `deposit(from, amount) -> Result<(), DurError>` | `from` | Reject `from == vault` (`InvalidDepositor`), validate `1..=i64::MAX` (`InvalidAmount`), check cap (`BalanceCapExceeded`), pull SAC tokens (`from -> vault`), credit `available`. |
| `send(recipient, amount, mode: SendMode) -> Result<SendOutcome, DurError>` | `owner` | Reject `recipient == vault` (`InvalidRecipient`), `1..=i64::MAX`, check `amount <= available` (`InsufficientAvailable`). If `Auto` and within remaining window allowance, debit `available`, update `window_spent`, transfer SAC (`vault -> recipient`), return `SendOutcome::Instant`. Else enforce active queue `< 16` (`QueueFull`), move `amount` from `available` to `locked`, store `TransferRecord`, return `SendOutcome::Queued(id)`. |
| `veto_transfer(id) -> Result<(), DurError>` | `guardian` | While `Pending` (including at/after `execute_after`), mark `Vetoed`, move `amount` from `locked` to `available`, move record to persistent `Terminal(id)`, emit `transfer_closed`. |
| `cancel_transfer(id) -> Result<(), DurError>` | `owner` | While `Pending`, mark `Cancelled`, move `amount` from `locked` to `available`, move record to persistent `Terminal(id)`, emit `transfer_closed`. |
| `execute_transfer(id) -> Result<(), DurError>` | `owner` | While `Pending` and `now >= execute_after` (`TransferTooEarly` otherwise), debit `locked`, mark `Executed`, move record to persistent `Terminal(id)`, transfer SAC (`vault -> recipient`), emit `transfer_closed`. SAC failure rolls back state & reserve. |
| `propose_guardian(new_guardian) -> Result<u64, DurError>` | `owner` | Reject invalid roles (`owner`, current `guardian`, `vault`, `token`) and active existing proposal (`GuardianChangePending`). Create `GuardianProposal { id, new_guardian, effective_after: now + rotation_delay }`. |
| `apply_guardian_change(id) -> Result<(), DurError>` | `owner` | Require matching live proposal (`UnknownGuardianChange`) and `now >= effective_after` (`GuardianChangeTooEarly`). Update `guardian`, clear proposal, keep all pending `execute_after` timestamps untouched. |
| `cancel_guardian_change(id) -> Result<(), DurError>` | `owner` | Require matching live proposal, clear it, emit `guardian_cancelled`. |
| `get_vault_state() -> VaultState` | Public (Read-only) | Returns policy, `owner`, `guardian`, `token`, `available`, `locked`, `active_ids`, `ledger_timestamp`, `window_id`, `effective_window_spent`, `remaining_instant_allowance`, and `pending_guardian_change`. |
| `get_transfer(id) -> Result<TransferRecord, DurError>` | Public (Read-only) | Returns active or finalized `TransferRecord` (`UnknownTransfer` if never issued). Zero storage writes. |

### Error Codes (`#[contracterror]`, `#[repr(u32)]`)
`1: InvalidRole`, `2: InvalidAsset`, `3: InvalidPolicy`, `4: InvalidAmount`, `5: InvalidDepositor`, `6: InvalidRecipient`, `7: BalanceCapExceeded`, `8: InsufficientAvailable`, `9: QueueFull`, `10: UnknownTransfer`, `11: TransferFinalized`, `12: TransferTooEarly`, `13: GuardianChangePending`, `14: UnknownGuardianChange`, `15: GuardianChangeTooEarly`, `16: ArithmeticOverflow`.

### Events (`#[contractevent]`) & TTL Policy
- **Events:** `deposit(from, amount)`, `instant_sent(recipient, amount, window_id, window_spent)`, `transfer_queued(id, recipient, amount, created_at, execute_after)`, `transfer_closed(id, recipient, amount, status)`, `guardian_proposed(id, new_guardian, effective_after)`, `guardian_applied(id, old_guardian, new_guardian)`, `guardian_cancelled(id, new_guardian)`.
- **Storage & TTL:** Policy, accounting, counters, live rotation proposal, and active 16-slot queue live in instance storage; finalized receipts move to persistent `Terminal(id)`. On deploy and successful mutations, extend instance/Wasm and written persistent records using `extend_to = 120_000.min(env.storage().max_ttl())` and `threshold = 20_000.min(extend_to)`.

---

## 3. Phase 1A — Rust Acceptance Suite ([`src/test.rs`](../../src/test.rs)) — COMPLETED

Required tests passing under `cargo test --locked` (7/7 passed) and `cargo build --locked --release --target wasm32v1-none` (68,800 bytes):
1. `constructor_validates_policy_roles_and_sac`
2. `deposit_books_only_authorized_funding`
3. `instant_allowance_is_shared_and_resets`
4. `pending_funds_resolve_exactly_once`
5. `role_auth_and_queue_capacity`
6. `rotation_preserves_pending_deadlines`
7. `sac_failure_rolls_back_and_ttl_is_bounded`

---

## 4. Phase 1B — 48-Hour Testnet Go/No-Go Spike (`scripts/testnet/`)

Pure Node.js (`Node 22+` + `@stellar/stellar-sdk 17.5.0`, no `stellar` CLI needed).
- **Demo Config:** `instant_limit = 1.0`, `window_secs = 60`, `transfer_delay = 45`, `rotation_delay = 120`.
- **Files:** `scripts/testnet/config.mjs`, `setup.mjs`, `spike.mjs --asset qtest|usdc`, output evidence `scripts/testnet/last-run.json`.

| Gate | Required Evidence |
| :--- | :--- |
| **Hour 24 · `QTEST`** | `qubrion-fallback` verified in git, `cargo test --locked` + Wasm build pass; fresh QTEST deployment confirms deposit, split-send queueing, early execute rejection, mature owner execution, late guardian veto, owner cancellation, and wrong-signer enforcement failure. |
| **Hour 48 · `QTEST`** | Fresh deployment confirms live guardian rotation & handoff, 16-slot queue saturation & slot reuse, and a **landed** on-chain SAC rollback (remove zero-balance recipient trustline -> submit prepared payout -> confirm `FAILED` + unchanged reserve -> restore trustline -> re-simulate -> single payout succeeds). |
| **Hour 48 · Circle `USDC`** | Same Wasm deployed against Circle Testnet USDC SAC (`CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`): deposit, instant send, split-send queue (`recipient` delta `0`), late guardian veto (full reserve restored), and mature owner execution (`recipient` receives exact delta). |

**Decision Rule:** Both Hour 48 rows required for **Go**; otherwise fall back cleanly to `qubrion-fallback`.

---

## 5. Phase 2 — Minimal 2-Screen Demo UI (`web/`)

Starts only after Phase 1A + Phase 1B pass.
- **Stack:** `Vite + React + TypeScript`, static HTTPS hosting, zero backend, direct Stellar Testnet RPC + Horizon, **Varial** (`@stellar/varial-sdk`, formerly Freighter) adapter.
- **Screen 1 (`/#/` — Owner Wallet):** `Available` / `Locked` / `Instant allowance remaining`; Send form with live pre-sign classification (*"Instant transfer"* vs *"Protected transfer · waits 24h · your family guardian can STOP it"* + *"Testnet demo · 45s hold"*); pending queue with ledger-synced countdown, `Cancel`, `Execute`; Guardian Rotation panel.
- **Screen 2 (`/#/guardian` — Family Guardian Console):** Read-only alert feed, prominent red **STOP TRANSFER** button with invariant copy (*"You can STOP this transfer and return funds to the owner's vault — you can NEVER withdraw or redirect funds"*), and pinned warning banner during pending guardian rotation.
- **30-Second Live Demo:** Two browser profiles (Owner + Guardian) tiled side-by-side. 0–6s preview small instant send then switch to amount exceeding remaining allowance; 6–15s Owner signs (`Locked` updates + Guardian alert appears); 15–30s Guardian clicks **STOP TRANSFER** and signs (`Locked` returns to `Available`, recipient balance stays unchanged).

---

## 6. Agent Division of Labor & Schedule (Deadline: Dec 20, 2026)

- **Dec 8–9 (Phase 1A & Hour 24):** Codex `gpt-6.2-sol` implements `src/lib.rs` & `src/test.rs`; Antigravity (Gemini) conducts independent security/invariant audit and verifies `cargo test --locked` + Wasm build. *(Done)*
- **Dec 9–10 (Phase 1B / Hour 48 Go/No-Go):** Codex `gpt-6.2-sol` implements `scripts/testnet/` (`setup.mjs`, `spike.mjs`); Gemini runs & verifies both `qtest` and official `usdc` Testnet acceptance runs -> **Go/No-Go Decision**.
- **Dec 11–15 (Phase 2):** Gemini builds `web/` 2-screen UI/UX + browser QA; Codex `gpt-6.2-sol` / `gpt-6.2-astra` cross-reviews XDR simulation, wallet signing, and error handling.
- **Dec 16–18 (Phase 3):** 2 consecutive 30s Testnet rehearsals, English `README.md` with tx proofs, demo video.
- **Dec 19–20:** Internal freeze Dec 19; official hackathon submission Dec 20.
- **Model Policy:** `gpt-6.2-sol` / `gpt-6.2-astra` for core engineering & review; at worst `gpt-6.1-terra` for trivial tasks. **Never use `5.6` models.**
