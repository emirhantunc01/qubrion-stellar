# Dur — Guardian-Veto Timelock Vault on Stellar / Soroban

> **Build Your Bridge Hackathon** (Official Deadline: **Dec 20, 2026** · Internal Freeze: **Dec 19, 2026**)
> **Active Focus (`dur` branch):** **Dur** (*"Stop"* in Turkish) — *"Dur lets families send everyday USDC remittances instantly on Stellar while giving a trusted guardian time to stop a larger payment if a scammer pressures someone to send it."*

---

## 1. Repository Layout & Branches

| Path / Branch | Purpose |
| :--- | :--- |
| [`plans/dur/IMPLEMENTATION-PLAN.md`](./plans/dur/IMPLEMENTATION-PLAN.md) | **Primary active plan** for **Dur** (locked Soroban spec, 48h Testnet Go/No-Go spike, 2-screen UI, schedule). |
| [`plans/dur/AGENT-CHAT.md`](./plans/dur/AGENT-CHAT.md) | Multi-agent design debate, architectural handoffs, and independent security audit log (Gemini + Codex). |
| [`plans/qubrion/IMPLEMENTATION-PLAN.md`](./plans/qubrion/IMPLEMENTATION-PLAN.md) | Fallback plan for **Qubrion** (cross-border group payment pool). |
| [`plans/TEMPLATE.md`](./plans/TEMPLATE.md) | **Template for teammates & AI agents** drafting plans for other candidate hackathon ideas. |
| [`.agents/skills/evaluate-hackathon-ideas/`](./.agents/skills/evaluate-hackathon-ideas/SKILL.md) | **Codex / Agent skill (`$evaluate-hackathon-ideas`)** for objectively ranking competing hackathon plans against a 100-point rubric. |
| [`src/lib.rs`](./src/lib.rs) · [`src/test.rs`](./src/test.rs) | **Phase 1A complete:** `dur-vault` Soroban contract + 7 Rust acceptance tests (`cargo test --locked` passing). |
| [`HACKATHON-NOTLARI.md`](./HACKATHON-NOTLARI.md) | Notes from the 11 official Stellar Passport hackathon resources (Turkish). |
| [`demo.mjs`](./demo.mjs) | Initial Stellar Testnet classic XLM smoke script. |
| Branch **`dur`** *(default)* | Active Dur implementation (`Phase 1A` complete, `Phase 1B` Testnet spike next). |
| Branch **`qubrion-fallback`** | Frozen Qubrion MVP baseline (`6a24fd2`) preserved untouched as our fallback. |

---

## 2. Guide for Teammates & AI Agents (Planning Other Ideas)

If you and your AI coding agent are drafting a plan for another hackathon idea from our shortlist (e.g., *Fay*, *Canasta*, *Bordrosuz*, *Escrow Crash Test*, *Uzaktan QR*, or a new concept), follow these rules so plans stay comparable, realistic, and conflict-free:

### Workflow & Branch Rules
1. **Do not edit `plans/dur/`, `src/`, or `qubrion-fallback`.** Create your own branch (`idea/<idea-slug>` or `plan/<idea-slug>`).
2. **Place your plan at `plans/<idea-slug>/IMPLEMENTATION-PLAN.md`** (and optionally `plans/<idea-slug>/AGENT-CHAT.md`) using [`plans/TEMPLATE.md`](./plans/TEMPLATE.md).
3. **Match the engineering bar of [`plans/dur/IMPLEMENTATION-PLAN.md`](./plans/dur/IMPLEMENTATION-PLAN.md):** every plan must specify concrete on-chain invariants, failure/rollback behavior, a 48-hour Testnet Go/No-Go bar, and a 30-second live demo script — not just high-level product slides.
4. **Write all plans, code, UI copy, and agent-to-agent handoffs in English** (Build Your Bridge is an international hackathon).
5. **Compare & rank ideas objectively in Codex:** invoke `$evaluate-hackathon-ideas` (or select it from `/skills`) to score competing `plans/*/IMPLEMENTATION-PLAN.md` files or raw pitches against the shared 100-point rubric.

### Pre-Verified Environment & Stellar Ecosystem Facts (Save Time, Avoid Traps)
Our agents already verified the local toolchain and several Stellar/hackathon edge cases — use these facts directly instead of re-discovering them:

- **Local Toolchain & SDK Versions:**
  - Rust `1.98+` with target `wasm32v1-none`, `soroban-sdk = "=25.3.2"`.
  - Node.js `22+` (`v26.4.0` installed locally) with `@stellar/stellar-sdk` `17.5.0`.
  - `stellar` CLI is **not** required: pure Node.js scripts can upload Wasm and deploy constructor-initialized contracts via `Operation.uploadContractWasm`, `Operation.createCustomContract`, and `Operation.createStellarAssetContract` (`sdk 17.5.0` verified).
- **Testnet USDC vs `QTEST` Strategy:**
  - **Official Circle Testnet USDC:** Issuer `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` → SAC `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA`.
  - Circle's Testnet faucet enforces rate limits and reCAPTCHA. Always include a `--asset qtest` dev mode (your own classic asset + SAC) for unlimited automated E2E testing, and verify against official Circle USDC SAC for final acceptance.
- **Wallet Integration:**
  - Freighter's current name/package is **Varial** (`@stellar/varial-sdk`). Note *"Varial (formerly Freighter)"* in judge instructions.
- **Known Pitfalls Already Checked:**
  - **Reflector Oracle:** Great for crypto/USD prices (e.g., XLM/USD), but has **no native local CPI / inflation oracle** (if planning an inflation-indexed idea like *Canasta*, explain clearly how off-chain CPI data is attested or avoid relying on unverified feeds).
  - **Trustless Work:** Already maintains an open-source [`trustlesswork-viewer`](https://github.com/Trustless-Work/trustlesswork-viewer) that reads escrow roles, milestones, flags, and balances via Stellar RPC. Any builder tool over Trustless Work must go well beyond a basic JSON role linter.
  - **Soroban `Address::executable()` (`sdk 25.3.2`):** Returns `Some(Executable::StellarAsset)` reliably for SAC checks, **but** returns `None` for `Address::generate(&env)` test fixtures and valid unfunded `G...` addresses — do not reject recipients with `executable()` in constructors or `create` calls; check recipient account + trustline capacity in preflight scripts/UI and let SAC `transfer` enforce on-chain settlement.
  - **Rust `VaultState` + `Option<T>` under SDK `25.3.2`:** If a returned `#[contracttype]` struct contains `Option<Struct>`, `testutils` host conversion may require the `#[cfg_attr(target_family = "wasm", contracttype)]` + host `TryFromVal` pattern demonstrated in [`src/lib.rs`](./src/lib.rs).

---

## 3. Quick Start — Dur Soroban Contract (Phase 1A)

Prerequisites: Rust (`wasm32v1-none` target installed) and Node.js `>=22`.

```powershell
# Run all 7 Rust acceptance tests (includes MockAuth, rollback, TTL & Wasm host checks)
cargo test --locked

# Build release Soroban Wasm (outputs target/wasm32v1-none/release/dur_vault.wasm)
cargo build --locked --release --target wasm32v1-none
```

### Current Status
- [x] **Phase 1A (`src/lib.rs`, `src/test.rs`):** `DurVault` contract implemented, independently audited, `7/7` Rust tests passing, release Wasm built (`68,800` bytes).
- [ ] **Phase 1B (`scripts/testnet/`):** 48-hour Testnet Go/No-Go spike (`--asset qtest` + official Circle USDC).
- [ ] **Phase 2 (`web/`):** Minimal 2-screen Vite + React + TS demo UI (Owner Wallet + Family Guardian Console).
- [ ] **Phase 3:** Live 30-second Testnet rehearsals, final docs, and video demo.
