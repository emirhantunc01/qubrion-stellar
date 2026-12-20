import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import ffmpeg from "@ffmpeg-installer/ffmpeg";
import {
  Address,
  Keypair,
  Networks,
  StrKey,
  Transaction,
  TransactionBuilder,
  nativeToScVal,
  scValToNative,
} from "@stellar/stellar-sdk";
import { chromium } from "playwright";
import { usdc } from "./testnet/config.mjs";
import { read, server } from "./testnet/rpc.mjs";

import { preview } from "vite";
const ORIGIN = "http://127.0.0.1:4174";
const VIEWPORT = { width: 720, height: 1120 };
const AMOUNT = 12_000_000n;
const AVAILABLE = 32_000_000n;
const SAC = usdc.contractId(Networks.TESTNET);
const report = JSON.parse(
  await readFile(new URL("./testnet/last-run.json", import.meta.url)),
);
const vault = report.usdc?.vault;
assert.equal(report.decision, "GO");
assert.equal(report.usdc.status, "PASS");
assert.ok(
  StrKey.isValidContract(vault),
  "Expected a Testnet vault in the acceptance report",
);
const roleReport = report.usdc.steps.find(
  ({ label }) => label === "roles",
)?.result;
assert.equal(roleReport?.token, SAC);
const keys = JSON.parse(
  await readFile(new URL(`./testnet/.local/${vault}.json`, import.meta.url)),
);
const owner = Keypair.fromSecret(keys.owner);
const guardian = Keypair.fromSecret(keys.guardian);
const recipient = Keypair.fromSecret(keys.recipient).publicKey();
assert.equal(owner.publicKey(), roleReport.owner);
assert.equal(guardian.publicKey(), roleReport.guardian);
assert.equal(recipient, roleReport.recipient);

const evidenceFile = new URL("./rehearsal.json", import.meta.url);
const videoPath = fileURLToPath(new URL("../demo.mp4", import.meta.url));
const evidence = {
  vault,
  token: SAC,
  recipient,
  started: new Date().toISOString(),
  targetSeconds: 30,
  runs: [],
};
const save = () =>
  writeFile(
    evidenceFile,
    JSON.stringify(
      evidence,
      (_, value) => (typeof value === "bigint" ? value.toString() : value),
      2,
    ) + "\n",
  );
const state = () => read(owner, vault, "get_vault_state");
const recipientBalance = () =>
  read(owner, SAC, "balance", [Address.fromString(recipient).toScVal()]);
const transfer = (id) =>
  read(owner, vault, "get_transfer", [nativeToScVal(id, { type: "u64" })]);

function guardedSign(signer, permit, encoded, account, network) {
  assert.equal(network, Networks.TESTNET);
  assert.equal(account, signer.publicKey());
  assert.ok(permit && !permit.signed, "No pending authorization for this role");
  const tx = TransactionBuilder.fromXDR(encoded, Networks.TESTNET);
  assert.ok(tx instanceof Transaction);
  assert.equal(tx.source, signer.publicKey());
  assert.equal(tx.signatures.length, 0);
  assert.equal(tx.operations.length, 1);
  assert.ok(BigInt(tx.fee) <= 10_000_000n, "Rehearsal fee exceeds one XLM");
  const [operation] = tx.operations;
  assert.equal(operation.source ?? tx.source, signer.publicKey());
  assert.equal(operation.type, "invokeHostFunction");
  assert.equal(operation.func.type, "hostFunctionTypeInvokeContract");
  const call = operation.func.value;
  assert.equal(Address.fromScAddress(call.contractAddress).toString(), vault);
  assert.equal(call.functionName.toString(), permit.method);
  assert.deepEqual(call.args.map(scValToNative), permit.args);
  for (const entry of operation.auth ?? []) {
    assert.equal(entry.credentials.type, "sorobanCredentialsSourceAccount");
    assert.equal(
      entry.rootInvocation.function.type,
      "sorobanAuthorizedFunctionTypeContractFn",
    );
    assert.equal(
      entry.rootInvocation.function.value.toXdr("base64"),
      call.toXdr("base64"),
    );
    assert.equal(entry.rootInvocation.subInvocations.length, 0);
  }
  tx.sign(signer);
  permit.signed = { hash: Buffer.from(tx.hash()).toString("hex") };
  return tx.toXDR();
}

async function addWallet(page, signer, getPermit) {
  const address = signer.publicKey();
  await page.exposeBinding(
    "__durRehearsalSign",
    ({ frame }, encoded, account, network) => {
      assert.equal(frame, page.mainFrame());
      assert.equal(new URL(frame.url()).origin, ORIGIN);
      try {
        return guardedSign(signer, getPermit(), encoded, account, network);
      } catch (error) {
        console.error("Rehearsal signing rejected:", error.message);
        throw new Error("Rehearsal signing policy rejected the transaction");
      }
    },
  );
  await page.addInitScript(
    ({ address, networkPassphrase }) => {
      window.addEventListener("message", async ({ source, origin, data }) => {
        if (
          source !== window ||
          origin !== window.location.origin ||
          data?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST"
        )
          return;
        let response;
        switch (data.type) {
          case "REQUEST_CONNECTION_STATUS":
            response = { isConnected: true };
            break;
          case "REQUEST_PUBLIC_KEY":
          case "REQUEST_ACCESS":
            response = { publicKey: address };
            break;
          case "REQUEST_NETWORK_DETAILS":
            response = {
              networkDetails: { network: "TESTNET", networkPassphrase },
            };
            break;
          case "SUBMIT_TRANSACTION":
            try {
              const signedTransaction = await window.__durRehearsalSign(
                data.transactionXdr,
                data.accountToSign,
                data.networkPassphrase,
              );
              response = { signedTransaction, signerAddress: address };
            } catch {
              response = {
                signedTransaction: "",
                signerAddress: address,
                apiError: { code: -4, message: "Rehearsal signature rejected" },
              };
            }
            break;
          default:
            return;
        }
        window.postMessage(
          {
            source: "FREIGHTER_EXTERNAL_MSG_RESPONSE",
            messagedId: data.messageId,
            ...response,
          },
          window.location.origin,
        );
      });
    },
    { address, networkPassphrase: Networks.TESTNET },
  );
}

function capture(directory, pages) {
  let active = true;
  const frames = [];
  const started = performance.now();
  const task = (async () => {
    while (active) {
      const at = performance.now();
      const index = frames.length;
      await Promise.all(
        pages.map((page, side) =>
          page.screenshot({
            path: join(directory, `${side}-${index}.jpg`),
            quality: 80,
            timeout: 5_000,
          }),
        ),
      );
      frames.push(at);
      if (active) await delay(Math.max(0, 80 - (performance.now() - at)));
    }
  })();
  // Keep the encoder error available for the caller even if capture fails during a ledger wait.
  task.catch(() => {});
  return async () => {
    active = false;
    const end = performance.now();
    await task;
    assert.ok(frames.length, "No browser frames were captured");
    await Promise.all(
      pages.map((_, side) => {
        const entries = frames.flatMap((at, i) => [
          `file '${side}-${i}.jpg'`,
          `duration ${(Math.max(1, (frames[i + 1] ?? end) - at) / 1000).toFixed(4)}`,
        ]);
        entries.push(`file '${side}-${frames.length - 1}.jpg'`);
        return writeFile(
          join(directory, `${side}.txt`),
          entries.join("\n") + "\n",
        );
      }),
    );
    return (end - started) / 1000;
  };
}

function encode(directory) {
  return new Promise((resolve, reject) => {
    const process = spawn(
      ffmpeg.path,
      [
        "-y",
        "-loglevel",
        "error",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        "0.txt",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        "1.txt",
        "-filter_complex",
        "[0:v][1:v]hstack=inputs=2:shortest=1",
        "-r",
        "12",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        videoPath,
      ],
      {
        cwd: directory,
        stdio: ["ignore", "ignore", "pipe"],
        windowsHide: true,
      },
    );
    let errors = "";
    process.stderr.setEncoding("utf8").on("data", (chunk) => {
      errors += chunk;
    });
    process.once("error", reject);
    process.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`FFmpeg exited with code ${code}: ${errors}`));
    });
  });
}

const within = (page, id, text) =>
  page.getByTestId(id).filter({ hasText: text }).waitFor({ timeout: 45_000 });
const balances = (page, available, locked) =>
  Promise.all([
    within(page, "available", available),
    within(page, "locked", locked),
  ]);
const metric = (started) =>
  Number(((performance.now() - started) / 1000).toFixed(2));

async function landed(permit) {
  assert.ok(permit.signed, "The browser did not sign the expected transaction");
  const { hash } = permit.signed;
  const result = await server.pollTransaction(hash, {
    attempts: 15,
    sleepStrategy: () => 1_000,
  });
  assert.equal(result.status, "SUCCESS", `Testnet transaction ${hash}`);
  return {
    hash,
    ledger: result.ledger,
    value: result.returnValue ? scValToNative(result.returnValue) : null,
  };
}

let ownerPermit;
let guardianPermit;

async function rehearse(ownerPage, guardianPage, run, firstCapture) {
  const [before, beforeBalance] = await Promise.all([
    state(),
    recipientBalance(),
  ]);
  assert.equal(before.owner, owner.publicKey());
  assert.equal(before.guardian, guardian.publicKey());
  assert.equal(before.token, SAC);
  assert.equal(before.available, AVAILABLE);
  assert.equal(before.locked, 0n);
  assert.deepEqual(before.active_ids, []);
  await balances(ownerPage, /3\.20/, /0\.00/);
  assert.equal(
    await ownerPage.getByTestId("recipient").inputValue(),
    recipient,
  );
  const started = performance.now();
  const stopRecording = firstCapture?.();
  run.started = new Date().toISOString();
  run.timings = {};
  try {
    await ownerPage.locator(".examples summary").click();
    await ownerPage.getByTestId("try-instant").click();
    await within(ownerPage, "preview", "Instant transfer");
    run.timings.instantPreview = metric(started);
    await delay(1_500);
    await ownerPage.getByTestId("try-protected").click();
    await within(ownerPage, "preview", "Protected transfer");
    run.timings.protectedPreview = metric(started);
    await delay(1_000);

    await ownerPage.getByTestId("send").click();
    const review = ownerPage.getByTestId("review");
    await Promise.all([
      review.filter({ hasText: recipient }).waitFor(),
      review.filter({ hasText: /network fee/i }).waitFor(),
    ]);
    run.timings.reviewVisible = metric(started);
    await delay(1_200);
    ownerPermit = { method: "send", args: [recipient, AMOUNT, ["QueueOnly"]] };
    await ownerPage.getByTestId("confirm").click();
    await Promise.all([
      balances(ownerPage, /2\.00/, /1\.20/),
      guardianPage.getByTestId("stop").waitFor({ timeout: 45_000 }),
    ]);
    run.timings.queuedInUi = metric(started);
    const send = await landed(ownerPermit);
    ownerPermit = undefined;
    assert.equal(send.value?.[0], "Queued");
    const id = send.value[1];
    assert.equal(typeof id, "bigint");
    run.send = { hash: send.hash, ledger: send.ledger, id };
    await save();

    guardianPermit = { method: "veto_transfer", args: [id] };
    await delay(1400);
    await guardianPage.getByTestId("stop").click();
    await Promise.all([
      balances(ownerPage, /3\.20/, /0\.00/),
      guardianPage
        .getByTestId("stop")
        .waitFor({ state: "hidden", timeout: 45_000 }),
    ]);
    run.timings.vetoedInUi = metric(started);
    await Promise.all(
      [ownerPage, guardianPage].map((page) =>
        page.locator('[data-mode="returned"]').waitFor({ timeout: 12000 }),
      ),
    );
    run.timings.refundShown = metric(started);
    await delay(3_000);
    if (stopRecording)
      run.videoSeconds = Number((await stopRecording()).toFixed(2));
    const [veto, restored, afterBalance, receipt] = await Promise.all([
      landed(guardianPermit),
      state(),
      recipientBalance(),
      transfer(id),
    ]);
    guardianPermit = undefined;
    assert.deepEqual(receipt.status, ["Vetoed"]);
    assert.equal(receipt.amount, AMOUNT);
    assert.equal(receipt.recipient, recipient);
    assert.equal(restored.available, before.available);
    assert.equal(restored.locked, 0n);
    assert.deepEqual(restored.active_ids, []);
    assert.equal(afterBalance, beforeBalance);
    run.veto = { hash: veto.hash, ledger: veto.ledger };
    run.available = {
      before: before.available,
      during: before.available - AMOUNT,
      after: restored.available,
    };
    run.recipientBalance = {
      before: beforeBalance,
      after: afterBalance,
      delta: afterBalance - beforeBalance,
    };
    run.status = "PASS";
    run.finished = new Date().toISOString();
    await save();
    console.log(
      `Rehearsal ${evidence.runs.length} PASS in ${run.timings.vetoedInUi} seconds`,
      run.send.hash,
      run.veto.hash,
    );
  } finally {
    if (ownerPermit?.signed) run.send ??= ownerPermit.signed;
    if (guardianPermit?.signed) run.veto ??= guardianPermit.signed;
    ownerPermit = undefined;
    guardianPermit = undefined;
    if (stopRecording && run.videoSeconds === undefined)
      await stopRecording().catch(() => {});
  }
}

const tempRoot = await realpath(tmpdir());
const directory = await realpath(
  await mkdtemp(join(tempRoot, "dur-rehearsal-")),
);
assert.equal(dirname(directory), tempRoot);
assert.ok(basename(directory).startsWith("dur-rehearsal-"));
let browser, site;
try {
  site = await preview({
    root: "web",
    preview: { host: "127.0.0.1", port: 4174, strictPort: true },
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const [ownerContext, guardianContext] = await Promise.all([
    browser.newContext({ viewport: VIEWPORT }),
    browser.newContext({ viewport: VIEWPORT }),
  ]);
  const [ownerPage, guardianPage] = await Promise.all([
    ownerContext.newPage(),
    guardianContext.newPage(),
  ]);
  for (const page of [ownerPage, guardianPage]) {
    page.on("pageerror", (e) => console.error(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") console.error(m.text().slice(0, 200));
    });
  }
  await Promise.all([
    addWallet(ownerPage, owner, () => ownerPermit),
    addWallet(guardianPage, guardian, () => guardianPermit),
  ]);
  await Promise.all([
    ownerPage.goto(`${ORIGIN}/#/`),
    guardianPage.goto(`${ORIGIN}/#/guardian`),
  ]);
  await Promise.all([
    ownerPage.getByTestId("connect").click(),
    guardianPage.getByTestId("connect").click(),
  ]);
  await Promise.all([
    ownerPage.getByTestId("varial").click(),
    guardianPage.getByTestId("varial").click(),
  ]);
  evidence.status = "RUNNING";
  await save();
  for (let i = 0; i < 2; i++) {
    const run = { number: i + 1, status: "RUNNING" };
    evidence.runs.push(run);
    await rehearse(
      ownerPage,
      guardianPage,
      run,
      i === 0 ? () => capture(directory, [ownerPage, guardianPage]) : undefined,
    );
  }
  await encode(directory);
  evidence.status = "PASS";
  evidence.video = {
    file: "demo.mp4",
    rehearsal: 1,
    width: VIEWPORT.width * 2,
    height: VIEWPORT.height,
  };
} catch (error) {
  for (const context of browser?.contexts() ?? []) {
    console.error(
      await context
        .pages()[0]
        ?.locator("body")
        .innerText({ timeout: 1000 })
        .catch(() => ""),
    );
  }
  evidence.status = "FAIL";
  evidence.error = error.message;
  const latest = evidence.runs.at(-1);
  if (latest?.status === "RUNNING") latest.status = "FAIL";
  throw error;
} finally {
  evidence.finished = new Date().toISOString();
  await browser?.close();
  await site?.close();
  await rm(directory, { recursive: true, force: true });
  await save();
}
