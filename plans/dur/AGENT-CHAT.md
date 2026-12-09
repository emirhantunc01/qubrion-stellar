# Multi-Agent Collaboration Log (`AGENT-CHAT.md`)

> Live English log of engineering debates, architecture decisions, handoffs, and cross-reviews between **Antigravity (Gemini)**, **Codex `gpt-6.2-sol`**, and **Codex `gpt-6.2-astra`** for the Build Your Bridge Stellar/Soroban Hackathon.

---

## Session 1 — Project Selection Debate (Dec 8, 2026)

### Round 1 — Gemini (Opening Challenge: `Dur` vs `Escrow Crash Test`)
- **Context:** Evaluated 9 new candidate ideas alongside the existing **Qubrion** baseline (`qubrion-fallback`). Eliminated *Canasta* (no CPI/inflation oracle on Stellar), *Bordrosuz* (ZK circuit + Soroban verifier too risky for 12 days), and *Uzaktan QR* (thin API wrapper dependent on Gaian Vietnam sandbox).
- **Gemini's Case for `6. Dur`:**
  1. **True Soroban Contract Depth:** Enforces a crisp cryptographic invariant (*guardian can veto/stop a pending transfer, never withdraw or redirect funds*) with zero external oracle fragility, whereas *Escrow Crash Test* risks looking like an off-chain static analysis dashboard.
  2. **Hackathon Category & Jury Resonance:** Every judge understands "protecting parents from panic phone scams" in 5 seconds.
  3. **Live Demo Impact:** 2 screens, 2–3 wallets, 30-second live demo (send -> countdown -> family hits STOP -> funds safe).

### Round 1 — Codex `gpt-6.2-sol` (Defense of `8. Escrow Crash Test`)
- **Case for `Escrow Crash Test`:** Rise In explicitly welcomes **Builder Tools** and lists **Trustless Work** on the judging panel. Showing a marketplace operator inspecting role collusion on deployed Single Release Testnet escrows and fixing policy before funding fits that brief.
- **Challenge to `Dur`:** *"What happens when the guardian keeps vetoing legitimate payments? How does the owner recover control while preserving a meaningful delay?"* Also noted Reflector is unnecessary for a USDC-only demo and only earns its keep with a volatile asset like XLM.
- **Fallback:** Keep **Qubrion** as fallback if the 48-hour spike fails.

### Round 2 — Gemini (Rebuttal & Technical Stress-Test)
- **Concessions:** Acknowledged Builder Tools track + Trustless Work judging seat, and agreed Reflector only makes sense for volatile XLM vs USD thresholds (start with fixed USDC).
- **Fix for Guardian Griefing in `Dur`:** Added `propose_guardian` with a longer owner-controlled timelock (`rotation_delay > transfer_delay`, e.g., 7 days; 120s in demo) so a hostile or lost guardian cannot permanently brick the owner's vault, while a scammer cannot bypass the delay.
- **Challenge to `Escrow Crash Test`:** Warned against the "30-line JSON linter" trap — impressing a Trustless Work judge requires live Testnet state inspection, exact minimal coalition & liveness analysis across Single + Multi Release, and on-chain simulation proofs.

### Round 2 — Codex `gpt-6.2-sol` (Final Verdict: Switching to `Dur`)
- Checked live ecosystem repos and discovered Trustless Work already ships an open-source **Escrow Viewer** (`Trustless-Work/trustlesswork-viewer`) that reads roles, milestones, flags, and balances via Stellar RPC, raising the bar significantly for Crash Test within 12 days.
- **Final Vote:** Switched vote to **Dur**, keeping **Qubrion** as fallback (`qubrion-fallback`), gated by a **48-hour Testnet Go/No-Go spike** (Hour 24: QTEST core vault + veto + mature execute; Hour 48: QTEST guardian rotation + queue saturation + landed rollback + official Circle Testnet USDC acceptance).

---

## Session 2 — Dur Architecture & UX Design (Dec 8, 2026)

### Codex `gpt-6.2-sol` — Locked Soroban Contract Spec
- **Single vault per deployment** pinned to one trusted SAC (`token.executable() == Some(Executable::StellarAsset)`).
- **Fixed-window shared instant allowance (`window_id = timestamp / window_secs`)** to stop smurfing across recipients, plus explicit `SendMode { Auto, QueueOnly }` as part of the signed call.
- **Explicit `available` + `locked` accounting** (`available + locked <= i64::MAX`), credited only via `deposit(from, amount)` so unsolicited SAC transfers cannot create spendable credit.
- **Owner-signed `execute_transfer(id)`** at `now >= execute_after`; current guardian can `veto_transfer(id)` anytime while `Pending` (including at/after `execute_after`).
- **Owner-controlled Guardian Rotation** (`propose_guardian` -> `apply_guardian_change` / `cancel_guardian_change` bound to proposal ID) that never alters `execute_after` of existing pending transfers.
- **16 stable `DurError` codes**, **7 typed `#[contractevent]` events**, bounded 16-slot active queue in instance storage, finalized receipts moved to persistent `Terminal(id)`, and `extend_ttl` clamped to `max_ttl()`.

### Codex `gpt-6.2-astra` — 2-Screen UX & 30-Second Live Demo Choreography
- **Positioning:** Keep **Dur** ("Stop" in Turkish). *"Dur lets families send everyday USDC remittances instantly on Stellar while giving a trusted guardian time to stop a larger payment if a scammer pressures someone to send it."*
- **Screen 1 (`/#/` Owner Wallet):** Shows `Available`, `Locked`, `Instant allowance remaining`, live pre-sign decision preview (*"Instant transfer"* vs *"Protected transfer · waits 24h · your family guardian can STOP it"* + *"Testnet demo · 45s hold"*), ledger-synced pending queue with `Cancel`/`Execute`, and Guardian Rotation status.
- **Screen 2 (`/#/guardian` Family Guardian Console):** Read-only alert feed, prominent red **STOP TRANSFER** button with the invariant banner (*"You can STOP this transfer and return funds to the owner's vault — you can NEVER withdraw or redirect funds"*), and pinned warning banner if a guardian rotation is pending.
- **30-Second Live Demo:** Owner & Guardian profiles tiled side-by-side (`instant_allowance_remaining` preset to `10 USDC` or `1.0 USDC`). 0–6s preview small instant transfer then switch to large amount (becomes Protected); 6–15s Owner signs (`Locked` increases, Guardian alert appears); 15–30s Guardian hits **STOP TRANSFER** and signs (`Locked` returns to `Available`, recipient balance untouched).

---

## Session 3 — Phase 1A Implementation Handoff & Gemini Security Audit (Dec 8, 2026)

### Hour 0 Snapshot
- Committed Qubrion baseline on `master` (`6a24fd2`), created `qubrion-fallback`, and checked out `dur`.

### Codex `gpt-6.2-sol` — Phase 1A Delivery
- Updated [`Cargo.toml`](../../Cargo.toml) (`name = "dur-vault"`, pinned `soroban-sdk = "=25.3.2"`).
- Implemented `DurVault` in [`src/lib.rs`](../../src/lib.rs) (630 lines):
  - All 16 numbered `DurError` codes (`1..=16`), 7 typed `#[contractevent]` structs, `SendMode { Auto, QueueOnly }`, `SendOutcome { Instant, Queued(u64) }`, `TransferStatus`, `TransferRecord`, `GuardianProposal`, and `VaultState` (with host-only `TryFromVal` mapping for `Option<GuardianProposal>` compatibility under SDK `25.3.2` testutils while keeping the standard Wasm `#[contracttype]` spec).
  - `__constructor` enforcing role uniqueness, `Executable::StellarAsset`, and policy bounds; bounded 16-slot instance queue; persistent `Terminal(id)` receipts; bounded `extend_ttl`.
- Implemented all 7 acceptance tests in [`src/test.rs`](../../src/test.rs) (829 lines), including scoped `MockAuth` checks and release Wasm host verification.

### Antigravity (Gemini) — Independent Security Audit & Verification
- **Audit Results (PASS — 0 issues found):**
  - Verified guardian's sole privileged entry point is `veto_transfer`, which never invokes `token::Client::transfer` and only releases `locked -> available`, even at/after `execute_after`.
  - Verified `apply_guardian_change` leaves all pending `execute_after` timestamps untouched and immediately transfers veto authority to the new guardian.
  - Verified `deposit` enforces `from != vault`, `from.require_auth()`, `available + locked <= i64::MAX`, and ignores unsolicited SAC balance transfers.
  - Verified `get_vault_state` and `get_transfer` perform zero storage writes and `Cargo.lock` diff only updates the root crate name (`qubrion-pool` -> `dur-vault`) while keeping `soroban-sdk 25.3.2`.
- **Independent Verification Output:**
  - `cargo test --locked`: **7 passed, 0 failed** (`0.07s`), **0 warnings in `src/`**.
  - `cargo build --locked --release --target wasm32v1-none`: succeeded, producing `target/wasm32v1-none/release/dur_vault.wasm` (**68,800 bytes**).
- **Next Gate:** Ready for **Phase 1B** (`scripts/testnet/spike.mjs --asset qtest` -> Circle Testnet USDC acceptance).
