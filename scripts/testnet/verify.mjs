import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { Asset, Networks, StrKey, TransactionBuilder, scValToNative } from "@stellar/stellar-sdk";
import { usdc } from "./config.mjs";
import { server } from "./rpc.mjs";

const REPORT = new URL("./last-run.json", import.meta.url);
const WASM = new URL("../../target/wasm32v1-none/release/dur_vault.wasm", import.meta.url);
const HASH = /^[a-f0-9]{64}$/;
const TRAP = "invokeHostFunctionTrapped";
const TOKEN = 10_000_000n;
const SPLIT = 6_000_000n;
const PAYOUT = 12_000_000n;
const ROLLBACK = 7_000_000n;
const LIVE_CONCURRENCY = 4;
const READ_ATTEMPTS = 4;
const EXPECTED_FAILURES = new Set([
  "Landed SAC payout failure",
  "Wrong signer cannot veto",
  "Wrong signer cannot execute",
  "Former guardian cannot veto",
]);

function checkRun(name, run, wasmHash, receipts) {
  assert.ok(run?.status === "PASS", `${name} must be PASS (found ${run?.status ?? "no run"})`);
  const started = Date.parse(run.started);
  const finished = Date.parse(run.finished);
  assert.ok(Number.isFinite(started) && finished >= started, `${name} must have completed timestamps`);
  assert.ok(run.wasmHash === wasmHash, `${name} Wasm digest differs from the release build`);
  assert.ok(StrKey.isValidContract(run.vault), `${name} vault address is invalid`);
  assert.ok(Array.isArray(run.steps), `${name} is missing its steps`);

  const steps = new Map();
  let lastLedger = 0;
  for (const { label, result } of run.steps) {
    assert.ok(
      typeof label === "string" && !steps.has(label),
      `${name} has a duplicate or invalid step label`,
    );
    steps.set(label, result);
    if (!result?.hash) continue;
    assert.ok(
      typeof result.hash === "string" && HASH.test(result.hash) && !receipts.has(result.hash),
      `${name}/${label} has an invalid or duplicate hash`,
    );
    if (label !== "friendbot") {
      assert.ok(
        Number.isSafeInteger(result.ledger) && result.ledger > 0,
        `${name}/${label} has an invalid ledger`,
      );
      assert.ok(result.ledger >= lastLedger, `${name}/${label} is out of ledger order`);
      const expectedStatus = name === "qtest" && EXPECTED_FAILURES.has(label) ? "FAILED" : "SUCCESS";
      assert.ok(
        result.status === expectedStatus,
        `${name}/${label} must have landed with ${expectedStatus}`,
      );
      lastLedger = result.ledger;
    }
    receipts.set(result.hash, { ...result, status: result.status ?? "SUCCESS", name, label });
  }

  const step = (label) => {
    assert.ok(steps.has(label), `${name}/${label} is missing`);
    return steps.get(label);
  };
  const equal = (label, value, expected) => {
    assert.ok(value === expected, `${name}/${label} does not match the expected evidence`);
  };
  const receipt = (label, status = "SUCCESS") => {
    const result = step(label);
    assert.ok(
      result?.status === status && receipts.has(result.hash),
      `${name}/${label} must be a landed ${status}`,
    );
    return result;
  };
  const rejected = (label, code) => {
    const { status, error } = step(label);
    assert.ok(
      status === "REJECTED" &&
        new RegExp(`(?:Error\\(Contract, #|contract error:? #?)${code}\\b`, "i").test(error),
      `${name}/${label} must record contract error ${code}`,
    );
  };
  const queued = (label) => {
    const { value } = receipt(label);
    assert.ok(
      Array.isArray(value) && value[0] === "Queued" && /^[1-9]\d*$/.test(value[1]),
      `${name}/${label} must record a queued transfer ID`,
    );
    return value[1];
  };
  const closed = (label, status, id) => {
    const transaction = receipt(label);
    const result = step(`${label} receipt`);
    equal(label, result.status?.join(","), status);
    equal(label, result.id, id);
    return transaction;
  };

  const roles = step("roles");
  const { owner, guardian, nextGuardian, recipient, issuer, token } = roles;
  assert.ok(
    [owner, guardian, nextGuardian, recipient, issuer].every(StrKey.isValidEd25519PublicKey),
    `${name} contains an invalid role address`,
  );
  assert.ok(
    new Set([owner, guardian, nextGuardian, recipient, issuer]).size === 5,
    `${name} contains duplicate role addresses`,
  );
  const asset = name === "usdc" ? usdc : new Asset("QTEST", issuer);
  equal("asset issuer", issuer, asset.getIssuer());
  equal("asset contract", token, asset.contractId(Networks.TESTNET));
  equal("vault", step("vault"), run.vault);
  const deployment = receipt("deploy");
  equal("deploy", deployment.value, run.vault);
  equal("upload", receipt("upload").value, wasmHash);
  assert.ok(receipt("upload").ledger <= deployment.ledger, `${name} deployment predates upload`);
  receipts.get(deployment.hash).deployment = { owner, guardian, token, wasmHash };

  receipt("Deposit");
  const deposit = step("Deposit balances");
  equal("deposit vault balance", deposit.vaultBalance, String(5n * TOKEN));
  equal("deposit owner delta", deposit.ownerDelta, String(-5n * TOKEN));
  equal("deposit available", deposit.available, String(5n * TOKEN));
  equal("deposit locked", deposit.locked, "0");
  equal("instant send", receipt("Instant send").value?.join(","), "Instant");
  const vetoId = queued("Split send queues");
  const split = step("Split send balances");
  equal("split transfer ID", split.id, vetoId);
  equal("split recipient delta", split.recipientDelta, "0");
  equal("split locked", split.locked, String(SPLIT));
  const payoutId = queued("Queue owner payout");
  closed("Late guardian veto", "Vetoed", vetoId);
  const veto = step("Late veto balances");
  equal("veto released reserve", veto.released, String(SPLIT));
  equal("veto recipient delta", veto.recipientDelta, "0");
  equal("veto locked", veto.locked, String(PAYOUT));
  equal("veto available", veto.available, String(BigInt(split.available) - PAYOUT + SPLIT));
  closed("Mature owner execution", "Executed", payoutId);
  assert.ok(
    ["Late guardian veto receipt", "Mature owner execution receipt"].every(
      (label) => BigInt(veto.ledgerTimestamp) >= BigInt(step(label).execute_after),
    ),
    `${name} late veto and payout must follow maturity`,
  );
  const execute = step("Mature execution balances");
  equal("execution recipient delta", execute.recipientDelta, String(PAYOUT));
  equal("execution locked", execute.locked, "0");
  equal("execution available", execute.available, veto.available);

  if (name === "usdc") return;

  const rollbackId = queued("Queue rollback payout");
  rejected("Early execution", 12);
  const removed = receipt("Remove zero-balance recipient trustline");
  const failure = receipt("Landed SAC payout failure", "FAILED");
  equal("failed payout result", failure.operationResult, TRAP);
  assert.ok(failure.ledger > removed.ledger, "qtest payout failure must land after trustline removal");
  const reserve = step("Reserve after landed SAC failure");
  equal("rollback available", reserve.available, String(5n * TOKEN - ROLLBACK));
  equal("rollback locked", reserve.locked, String(ROLLBACK));
  equal("rollback SAC balance", reserve.vaultBalance, String(5n * TOKEN));
  equal("rollback pending transfer", reserve.receipt.id, rollbackId);
  equal("rollback pending amount", reserve.receipt.amount, String(ROLLBACK));
  equal("rollback pending recipient", reserve.receipt.recipient, recipient);
  equal("rollback pending status", reserve.receipt.status?.join(","), "Pending");
  equal("rollback active IDs", reserve.active_ids?.join(","), rollbackId);
  const restored = receipt("Restore recipient trustline");
  const retried = closed("Retry rollback payout", "Executed", rollbackId);
  assert.ok(
    restored.ledger >= failure.ledger && retried.ledger >= restored.ledger,
    "qtest retry must follow trustline restoration",
  );
  rejected("Reject duplicate rollback payout", 11);
  const retry = step("Single rollback retry payout");
  equal("retry transfer ID", retry.id, rollbackId);
  equal("retry recipient delta", retry.recipientDelta, String(ROLLBACK));

  closed("Owner cancellation", "Cancelled", queued("Queue owner cancellation"));
  for (const [label, required, supplied] of [
    ["Wrong signer cannot veto", guardian, owner],
    ["Wrong signer cannot execute", owner, guardian],
    ["Former guardian cannot veto", nextGuardian, guardian],
  ]) {
    const result = receipt(label, "FAILED");
    equal(label, result.operationResult, TRAP);
    equal(label, result.requiredSigner, required);
    equal(label, result.suppliedSigner, supplied);
  }

  const handoffId = queued("Queue transfer before guardian rotation");
  const ids = [handoffId];
  for (let slot = 2; slot <= 16; slot++) ids.push(queued(`Fill queue slot ${slot}`));
  equal("distinct saturated queue slots", new Set(ids).size, 16);
  rejected("Reject seventeenth active transfer", 9);
  closed("Release saturated queue slot", "Cancelled", ids.at(-1));
  const reuse = step("Queue saturation and slot reuse");
  equal("queue capacity", reuse.capacity, 16);
  equal("freed queue ID", reuse.freed, ids.at(-1));
  equal("reused queue ID", reuse.reused, queued("Reuse released queue slot"));
  assert.ok(
    ids.every((id) => BigInt(id) < BigInt(reuse.reused)),
    "qtest reused slot must have a new transfer ID",
  );

  const proposal = step("Guardian rotation proposal");
  equal("rotation proposal ID", proposal.id, receipt("Propose guardian rotation").value);
  equal("rotation new guardian", proposal.new_guardian, nextGuardian);
  rejected("Reject early guardian rotation", 15);
  receipt("Apply guardian rotation");
  closed("New guardian vetoes pre-rotation transfer", "Vetoed", handoffId);
  const handoff = step("Guardian handoff preserves deadline");
  equal("handoff transfer ID", handoff.id, handoffId);
  equal("handoff former guardian", handoff.from, guardian);
  equal("handoff new guardian", handoff.to, nextGuardian);
  assert.ok(/^\d+$/.test(handoff.executeAfter), "qtest handoff must record a ledger deadline");
}

async function getTransaction(hash) {
  let lastError;
  for (let attempt = 1; attempt <= READ_ATTEMPTS; attempt++) {
    try {
      const result = await server.getTransaction(hash);
      if (result.status !== "NOT_FOUND" || attempt === READ_ATTEMPTS) return result;
    } catch (error) {
      lastError = error;
    }
    if (attempt < READ_ATTEMPTS) await sleep(attempt * 750);
  }
  throw new Error(`RPC lookup failed after ${READ_ATTEMPTS} attempts for ${hash}`, { cause: lastError });
}

async function verifyLive(receipts) {
  const readNext = receipts.entries();
  const failures = [];
  async function checkReceipts() {
    for (const [hash, receipt] of readNext) {
      const { name, label, ledger, status, operationResult } = receipt;
      try {
        const result = await getTransaction(hash);
        assert.ok(result.status === status, `expected ${status}, found ${result.status}`);
        assert.ok(
          ledger === undefined || result.ledger === ledger,
          `expected ledger ${ledger}, found ${result.ledger}`,
        );
        const outer = TransactionBuilder.fromXdr(result.envelopeXdr, Networks.TESTNET);
        const hashes = [outer, outer.innerTransaction]
          .filter(Boolean)
          .map((tx) => Buffer.from(tx.hash()).toString("hex"));
        assert.ok(hashes.includes(hash), "RPC envelope hash differs from the recorded hash");
        if (operationResult) {
          const actual = result.resultXdr?.result.results?.[0]?.tr?.value.type;
          assert.ok(
            actual === operationResult,
            `expected operation result ${operationResult}, found ${actual}`,
          );
        }
        if (label === "upload" || label === "deploy") {
          const value = scValToNative(result.returnValue);
          const actual = label === "upload" ? Buffer.from(value).toString("hex") : value;
          assert.ok(actual === receipt.value, "RPC return value differs from the deployment evidence");
        }
        if (receipt.deployment) {
          const { owner, guardian, token, wasmHash } = receipt.deployment;
          const { func } = (outer.innerTransaction ?? outer).operations[0];
          assert.ok(
            func.type === "hostFunctionTypeCreateContractV2",
            "deployment operation is not contract creation",
          );
          const { executable, constructorArgs } = func.value;
          assert.ok(
            executable.type === "contractExecutableWasm" &&
              Buffer.from(executable.value.value).toString("hex") === wasmHash,
            "deployment operation does not use the release Wasm digest",
          );
          assert.deepEqual(
            constructorArgs.map(scValToNative),
            [owner, guardian, token, TOKEN, 60n, 45n, 120n],
            "deployment constructor does not use the recorded roles, token and vault configuration",
          );
        }
      } catch (error) {
        failures.push(`${name}/${label} (${hash}) ${error.message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: LIVE_CONCURRENCY }, checkReceipts));
  if (failures.length) throw new Error(failures.join("\n"));
}

try {
  const {
    values: { offline },
  } = parseArgs({ options: { offline: { type: "boolean" } } });
  const [record, wasm] = await Promise.all([readFile(REPORT, "utf8"), readFile(WASM)]);
  const report = JSON.parse(record);
  const wasmHash = createHash("sha256").update(wasm).digest("hex");
  const receipts = new Map();
  checkRun("qtest", report.qtest, wasmHash, receipts);
  checkRun("usdc", report.usdc, wasmHash, receipts);
  assert.ok(report.decision === "GO", "Report decision must be GO");
  assert.ok(
    report.qtest.vault !== report.usdc.vault,
    "QTEST and USDC must use distinct vault deployments",
  );
  if (!offline) await verifyLive(receipts);
  const source = offline
    ? "recorded evidence only"
    : `${receipts.size} transaction receipts confirmed on Testnet`;
  console.log(`PASS ${source}`);
} catch (error) {
  console.error(`FAIL ${error.message}`);
  process.exitCode = 1;
}
