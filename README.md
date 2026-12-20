# Dur · A family USDC vault on Stellar

[Open the live app](https://qubrion-stellar.vercel.app/) · [Download the English demo (MP4, 2 min 25 s)](https://raw.githubusercontent.com/emirhantunc01/qubrion-stellar/dur/Dur-Albedo-Testnet-EN.mp4) · [Demo receipts](./Dur-Testnet-evidence.json) · [Live retest receipts](./Dur-Testnet-retest.json)

Dur means *stop* in Turkish. Small payments go through immediately. When a payment exceeds the remaining allowance, the vault holds it so a trusted guardian has time to intervene. Only the owner can release the funds. The guardian can stop a pending transfer but cannot spend or redirect it.

**Stellar Testnet only.** The app uses test XLM and Circle Testnet USDC. The recorded accounts were created for the demo. Use your own Testnet accounts to sign transactions.

## Live retest · 2026-12-20

We tested [build 5d058d0](https://github.com/emirhantunc01/qubrion-stellar/commit/5d058d0b733e38fbbd54a0127627834527cda49c) on the deployed app with two fresh Albedo accounts and a separate recipient. All seven transactions succeeded. The guardian stopped the second payment **10 seconds** after it entered the queue. Both views showed the funds returning to the vault.

[View the seven receipts](./Dur-Testnet-retest.json) · [Inspect the retest vault](https://qubrion-stellar.vercel.app/?vault=CBIGKYYOWK3WTMVFM72NMOMCKHDQRP2WY4SB2SSACKL7OBXJWSKFKS36) · [Open the guardian view](https://qubrion-stellar.vercel.app/?vault=CBIGKYYOWK3WTMVFM72NMOMCKHDQRP2WY4SB2SSACKL7OBXJWSKFKS36#/guardian)

| Action | Testnet ledger | Available USDC | Locked USDC | Recipient USDC |
| --- | ---: | ---: | ---: | ---: |
| Create vault and assign guardian | [6349930](https://stellar.expert/explorer/testnet/tx/c24e4d9fe34689f130138883918ef453c27385ba38f216a02ad7d11e9ab78041) | 0.00 | 0.00 | 0.00 |
| Enable USDC | [6349931](https://stellar.expert/explorer/testnet/tx/529a0517812eda86e4d17cf3decdac46f9f53987c260da178cdabc8e00fdc0ec) | 0.00 | 0.00 | 0.00 |
| Claim 5.00 USDC | [6349932](https://stellar.expert/explorer/testnet/tx/8496072554cbf6da17033ebbc80e614911f4482e928ccadb241057769cdf3bf5) | 0.00 | 0.00 | 0.00 |
| Deposit 3.20 USDC | [6349934](https://stellar.expert/explorer/testnet/tx/90eca37d9eae30ebdeab9d27a7408cd4784fc6af6510379986304923eab4aa33) | 3.20 | 0.00 | 0.00 |
| Send 0.50 USDC instantly | [6349937](https://stellar.expert/explorer/testnet/tx/d15a0b2a7b3a7aa0e04ad70e7b0590f9197eed860d7a9377420b9386cb95a8aa) | 2.70 | 0.00 | 0.50 |
| Hold 1.20 USDC | [6349939](https://stellar.expert/explorer/testnet/tx/270a1f94b64fc04151d4f6c25e8e682af51f185511983b078c2e9587493b2946) | 1.50 | 1.20 | 0.50 |
| Guardian stops transfer #1 | [6349941](https://stellar.expert/explorer/testnet/tx/ad57d41ec13d8696a68ac178363f9c56d877dc645c743968bbd05f58209f5ee4) | 2.70 | 0.00 | 0.50 |

Of the 5.00 test USDC claimed, 1.80 remained in the owner's wallet, 2.70 remained in the vault and 0.50 reached the recipient. The contract marked transfer #1 as `Vetoed`.

## Recorded demo

Two new Albedo accounts took the roles of owner and guardian. A separate recipient received the first payment. The guardian stopped the second payment **10 seconds after it entered the queue**. The recipient's balance stayed at 0.50 USDC and the owner regained access to the full 1.20 USDC on hold.

[Watch or download the recording](./Dur-Albedo-Testnet-EN.mp4) · [Inspect the recorded vault](https://qubrion-stellar.vercel.app/?vault=CDESN5TGGUJPSVNBYTJ4PQX3A3RYLAIWTZEV4VG52DJXPS5NFDU4Q64Y) · [Open its guardian view](https://qubrion-stellar.vercel.app/?vault=CDESN5TGGUJPSVNBYTJ4PQX3A3RYLAIWTZEV4VG52DJXPS5NFDU4Q64Y#/guardian)

| Action | Testnet ledger | Available USDC | Locked USDC | Recipient USDC |
| --- | ---: | ---: | ---: | ---: |
| Create the vault and assign the guardian | [6348540](https://stellar.expert/explorer/testnet/tx/4f6d4fa27a17975f188ab39d2b01bddcc9397048acc0cd70a808c09d99e8aac3) | — | — | — |
| Enable Circle USDC | [6348542](https://stellar.expert/explorer/testnet/tx/b90554dbf56e453110b5af8afda3ed8f2100bebdf3560a7a408ca453853730a5) | — | — | — |
| Claim 5.00 test USDC | [6348543](https://stellar.expert/explorer/testnet/tx/5df6b63a5c72b2855f00886830ba1980802fb9fa30dde44a8e95a75f3cc62a12) | — | — | — |
| Deposit 3.20 USDC | [6348545](https://stellar.expert/explorer/testnet/tx/11ae26071580e6e17019492c281301e377ccdfed88314a8e7a79df38fd1fc476) | 3.20 | 0.00 | 0.00 |
| Send 0.50 USDC instantly | [6348549](https://stellar.expert/explorer/testnet/tx/db9da92ba2a3078d9169c8299d4a63b9d7c7884b65fa72af1cfe88c723b8e2d3) | 2.70 | 0.00 | 0.50 |
| Hold 1.20 USDC | [6348552](https://stellar.expert/explorer/testnet/tx/f2f3d0870edb021bcbc117ce19d0bf62b7815584791eec90dcd9f2012dc16c0b) | 1.50 | 1.20 | 0.50 |
| Stop transfer #1 | [6348554](https://stellar.expert/explorer/testnet/tx/1ab1d946a6534194999cb8790271055dd9d7809bb7187e0576ed125c330f0aac) | 2.70 | 0.00 | 0.50 |

Each ledger link opens the corresponding transaction. The [JSON report](./Dur-Testnet-evidence.json) includes public addresses, transaction hashes, ledger timestamps, contract arguments and balance checks. Contract amounts use seven decimal places, so `12000000` represents 1.20 USDC. The 10 seconds are the difference between the two ledger timestamps. The video uses English captions, shortens network waits and omits password and recovery screens.

## Try it yourself

1. **Connect two wallets.** Open [Dur](https://qubrion-stellar.vercel.app/) in two browser profiles. Choose **Connect wallet → Albedo** in each and create separate accounts. Varial is also supported. Choose **Get test XLM** for each new account to cover network fees.
2. **Create a vault.** Copy the guardian's public Stellar address into the owner's **Guardian address** field. Check the address, choose **Create vault**, then approve in the owner's wallet. Reconnecting the same owner from the home page finds the same personal vault.
3. **Get test USDC.** Select **Get 5 test USDC**. On first use, approve the USDC trustline in your wallet. The sponsored payment goes to the wallet, once per address every 24 hours, subject to Testnet liquidity and sponsor funds.
4. **Deposit and share.** Enter 3.20 and select **Deposit into vault**. Approve the transaction. Open **Guardian link** and share the link with the assigned guardian. The guardian connects their own account on that page.
5. **Send a payment.** Use an activated recipient with a USDC trustline. Select **Send USDC**, enter the recipient and amount, review the full address and fee cap, then sign. Try 0.50 USDC followed by 1.20 USDC.
6. **Stop the second payment.** The guardian selects **STOP TRANSFER** and signs. Both screens show the returned balance and the 3D vault closes.

### Vault rules

- Each 60-second window has a 1.00 USDC instant allowance. A protected review uses `QueueOnly` so a window reset during signing cannot turn it into an instant payment.
- The owner can execute a held payment after 45 seconds. There is no automatic payout. The guardian can veto until execution, even after the timer expires. The owner can also cancel.
- Changing the guardian takes 120 seconds. The current guardian retains veto authority until the owner applies the change.
- Without a wallet, explore the sample vault, drag the 3D model, or use **See how STOP works** in an empty Guardian view. Practice never submits a transaction.

## Development

Use Node.js 22.12+ and npm. From the repository root run

```sh
npm ci
npm run dev
```

Open [Wallet](http://localhost:5173/#/) or [Guardian](http://localhost:5173/#/guardian). For a specific deployment, put `?vault=CONTRACT_ID` before the hash. The default demo vault and recipient come from [the Testnet acceptance report](./scripts/testnet/last-run.json).

| Component | Implementation |
| --- | --- |
| Soroban vault and tests | [Rust contract](./src/lib.rs) · [Contract tests](./src/test.rs) |
| Wallet and guardian screens | [React and TypeScript](./web/src/App.tsx) · [Stellar transactions](./web/src/stellar.ts) |
| Signing | [Wallet adapters](./web/src/wallet.ts) · [Albedo dialog](./web/src/albedo.ts) |
| Interactive vault | [Three.js model](./web/src/vaultModel.ts) · [GSAP animations and input](./web/src/Vault.tsx) |
| Test USDC distribution | [Vercel function](./api/test-usdc.mjs) |

### Build and deploy

`npm run build` type-checks the frontend and writes the Vite build to `web/dist`. Deploy the repository root with [Vercel](./vercel.json) to include the `POST /api/test-usdc` function. Vite alone serves the UI. For a separate deployment, configure the function's allowed origin and set `DUR_TESTNET_FAUCET` as a sensitive server-side variable for a dedicated, funded Testnet sponsor. Never put it in the client bundle or commit it. The function signs only the sponsored Testnet payment. Owners and guardians sign their own vault actions.

The frontend checks the expected vault Wasm hash before signing contract calls. If Testnet resets, upload the release Wasm again, refresh the sample deployment and rebuild. Historical explorer links and live balances depend on Testnet data retention.

### Verification

```sh
npm run build
npm run check:ui
node scripts/check-mobile.mjs
npm run verify -- --offline
```

The UI checks use Chrome. The mobile script defaults to the live site and emulates iPhone 13 and Pixel 7. Offline verification checks [contract acceptance evidence](./scripts/testnet/last-run.json). The Albedo recording has its own [seven transaction receipts](./Dur-Testnet-evidence.json).

<details>
<summary>Rebuild the contract and reproduce the Testnet acceptance runs</summary>

Install Rust with the `wasm32v1-none` target. Run the two asset scenarios sequentially. They submit Testnet transactions and replace the local acceptance report.

```sh
cargo test --locked
cargo build --locked --release --target wasm32v1-none
npm run spike -- --asset qtest
npm run spike -- --asset usdc
npm run verify
```

The scripts use only Stellar Testnet. Friendbot funds a new owner, who creates the remaining accounts and trustlines. QTEST uses a fresh issuer. For USDC the owner requests a strict-receive quote for the shortfall up to 5 Circle Testnet USDC, capped at 500 Testnet XLM. If no route is available, follow the printed Circle faucet instructions and rerun the same command. The setup resumes with the same owner until deployment.

Private Testnet seeds stay under the ignored `scripts/testnet/.local/` directory. Never publish this directory or use these accounts on other networks. After deployment the filename is the vault contract ID. The public [evidence report](./scripts/testnet/last-run.json) contains transaction hashes, ledger numbers and amounts in units of 10⁻⁷ tokens. A failed transaction is expected for the missing trustline and wrong signatures. A rejected simulation alone cannot prove rollback. The live verifier depends on RPC history retention. Use `npm.cmd run verify -- --offline` for local consistency checks after history expires.

The [earlier Varial rehearsal video](./demo.mp4) and [rehearsal report](./scripts/rehearsal.json) used a test-only extension bridge with local Testnet signers. After both scenarios, rebuild the app and run `npm run rehearse` to replace those two rehearsal files. The English Albedo demo and its JSON report remain separate.

</details>

## Project notes

Dur is the active Build Your Bridge Hackathon project on the `dur` branch. See the [implementation plan](./plans/dur/IMPLEMENTATION-PLAN.md), [design discussion](./plans/dur/AGENT-CHAT.md) and [Turkish hackathon notes](./HACKATHON-NOTLARI.md). The [Qubrion fallback](./plans/qubrion/IMPLEMENTATION-PLAN.md) is preserved on `qubrion-fallback`.

<details>
<summary>Planning other hackathon ideas</summary>

If you and your AI coding agent are drafting a plan for another hackathon idea from our shortlist (e.g., *Fay*, *Canasta*, *Bordrosuz*, *Escrow Crash Test*, *Uzaktan QR*, or a new concept), follow these rules so plans stay comparable, realistic, and conflict-free:

### Workflow & Branch Rules
1. **Do not edit `plans/dur/`, `src/`, or `qubrion-fallback`.** Create your own branch (`idea/<idea-slug>` or `plan/<idea-slug>`).
2. **Place your plan at `plans/<idea-slug>/IMPLEMENTATION-PLAN.md`** (and optionally `plans/<idea-slug>/AGENT-CHAT.md`) using [`plans/TEMPLATE.md`](./plans/TEMPLATE.md).
3. **Match the engineering bar of [`plans/dur/IMPLEMENTATION-PLAN.md`](./plans/dur/IMPLEMENTATION-PLAN.md):** every plan must specify concrete on-chain invariants, failure/rollback behavior, a 48-hour Testnet Go/No-Go bar, and a 30-second live demo script — not just high-level product slides.
4. **Write all plans, code, UI copy, and agent-to-agent handoffs in English** (Build Your Bridge is an international hackathon).
5. **Compare & rank ideas objectively in Codex:** invoke `$evaluate-hackathon-ideas` (or select it from `/skills`) to score competing `plans/*/IMPLEMENTATION-PLAN.md` files or raw pitches against the shared 100-point rubric.

</details>
