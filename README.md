# Dur — Guardian-Veto Timelock Vault on Stellar / Soroban

> **Build Your Bridge Hackathon** (Official Deadline: **Dec 20, 2026** · Internal Freeze: **Dec 19, 2026**)
> **Active Focus (`dur` branch):** **Dur** (*"Stop"* in Turkish) — *"Dur lets families send everyday USDC remittances instantly on Stellar while giving a trusted guardian time to stop a larger payment if a scammer pressures someone to send it."*

---

**Testnet GO · 20 December 2026** — Both acceptance runs passed with the same 68,800-byte Wasm. The verifier matched 47 transaction receipts against Stellar Testnet. [Watch the silent side-by-side demo](./demo.mp4) · [Acceptance evidence](./scripts/testnet/last-run.json) · [Browser rehearsal evidence](./scripts/rehearsal.json)

## Run the demo

Use Node 22.12+ and npm. Run `npm ci` and `npm run dev`. Open [Owner](http://localhost:5173/#/) and [Guardian](http://localhost:5173/#/guardian) side by side. Both screens can read the recorded USDC deployment without a wallet, while it remains on Testnet. The contract only accepts signatures from its configured roles. Use separate browser profiles with Varial (formerly Freighter) set to Stellar Testnet for manual signing. For another Dur vault, append `?vault=CONTRACT_ID` before the hash on both URLs.

Try the [interactive preview](./plans/dur/MOTION-UX.md) before connecting. Choose either suggested amount to see the projected route. The dashed preview moves no money. With an empty queue, a disconnected guardian can select **See how STOP works** and **Simulate STOP** to practice a return locally. A real pending transfer takes priority over practice.

1. Preview 0.50 USDC with a fresh 1.00 allowance, then change the amount to 1.20. The protected preview uses QueueOnly, so an allowance reset during signing cannot make it instant.
2. Choose **Review transfer**. Check the full address, USDC available after the transfer, new hold, immediate recipient amount and XLM fee cap. Sign as owner within 90 seconds. Available falls from 3.20 to 2.00 and 1.20 moves to Locked. The guardian sees the request.
3. Sign **STOP TRANSFER** as guardian. Available returns to 3.20. The recipient gets nothing. After the 45-second demo hold the owner can execute manually. There is no automatic payout, and veto remains possible until execution.

Run `npm run build` for a static HTTPS deployment. Publish only the contents of `web/dist/`. The bundle has no backend or private keys. A Testnet reset or expired deployment requires fresh acceptance runs and a rebuild.

Run `npm run check:ui` after building for read-only checks of both roles at 320, 390, 720 and 1440 CSS pixels.

### Browser evidence

The two consecutive Chrome runs used separate browser contexts, the real Varial SDK, and a **test-only extension bridge** with local Testnet signers. No installed extension or human confirmation time was measured. Both transfers and both vetoes landed on Testnet. The recipient stayed at 1.80 USDC.

| Run | Queue | STOP | UI completion |
| --- | --- | --- | --- |
| 1 | [Ledger 6347729](https://stellar.expert/explorer/testnet/tx/21721ac2d6589b0e64efcb5597a0e126c638163f26e254d6e23f1309a792d129) | [Ledger 6347731](https://stellar.expert/explorer/testnet/tx/fbfd0654c250f2f34f91839b36c01f972656e9c3a71431e83d437cf3cee3ffbe) | 23.69 s |
| 2 | [Ledger 6347734](https://stellar.expert/explorer/testnet/tx/2870d39ced033c96590b09bf884b1a49bd5c9e0305b426b0f3e41a2b5af555a9) | [Ledger 6347736](https://stellar.expert/explorer/testnet/tx/814de11b383e45a57fa826033173f0b974b659ac07b2bf2510d998de4cc05717) | 19.68 s |

To record your own runs, complete both spikes below on this machine, build the web app, then run `npm run rehearse` with Google Chrome installed. It starts a local preview, signs only the specified queue and veto calls, and replaces the local rehearsal report and MP4. A fresh checkout contains no signing keys.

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
| Branch **`dur`** *(default)* | Active Dur contract, Testnet scripts and two-screen wallet demo. |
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

## 4. Reproduce the Testnet gates

Build the release Wasm above, then run the commands in order. Each spike deploys a fresh vault. Run one asset at a time to avoid concurrent Wasm uploads and overlapping evidence writes.

```powershell
npm.cmd ci
npm.cmd run spike -- --asset qtest
npm.cmd run spike -- --asset usdc
npm.cmd run verify
```

The scripts use only Stellar Testnet. Friendbot funds a new owner, who creates the remaining accounts and trustlines. QTEST uses a fresh issuer. For USDC the owner requests a strict-receive quote for the shortfall up to 5 Circle Testnet USDC, capped at 500 Testnet XLM. If no route is available, follow the printed Circle faucet instructions and rerun the same command. The setup resumes with the same owner until deployment.

Private Testnet seeds stay under the ignored `scripts/testnet/.local/` directory. Never publish this directory or use these accounts on other networks. After deployment the filename is the vault contract ID. The public [evidence report](./scripts/testnet/last-run.json) contains transaction hashes, ledger numbers and amounts in units of 10⁻⁷ tokens. A failed transaction is expected for the missing trustline and wrong signatures. A rejected simulation alone cannot prove rollback. The live verifier depends on RPC history retention. Use `npm.cmd run verify -- --offline` for local consistency checks after history expires.

### Current Status
- [x] **Phase 1A (`src/lib.rs`, `src/test.rs`):** `DurVault` contract implemented, independently audited, `7/7` Rust tests passing, release Wasm built (`68,800` bytes).
- [x] **Phase 1B** — QTEST and Circle Testnet USDC passed, including [landed SAC rollback](https://stellar.expert/explorer/testnet/tx/a8d4dcb460fd5d620f2676e720ec0af90c6e51aaf584e7c9023e17192b1997c5) and [successful retry](https://stellar.expert/explorer/testnet/tx/6f02cb7ca960ffdee3bb2ab7d36b0b5b29e8ae370c45a09105f3bc0bf7b8d057).
- [x] **Phase 2** — Vite, React and TypeScript owner wallet and family guardian screens.
- [x] **Phase 3** — Two Testnet rehearsals within 30 seconds, docs and silent demo video.
- [ ] Public hosting and hackathon submission.
