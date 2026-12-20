import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Address, Networks, Operation, nativeToScVal } from "@stellar/stellar-sdk";
import { classic, invoke, ledgerTime, prepare, read, submit } from "./rpc.mjs";

const TOKEN = 10_000_000n;
const DEPOSIT = 5n * TOKEN;
const SPLIT = (6n * TOKEN) / 10n;
const EXECUTION = (12n * TOKEN) / 10n;
const ROLLBACK = (7n * TOKEN) / 10n;
const SLOT = TOKEN / 10n;
const CAPACITY = 16;

const address = (value) => new Address(value).toScVal();
const amount = (value) => nativeToScVal(value, { type: "i128" });
const transferId = (value) => nativeToScVal(value, { type: "u64" });
const mode = (value) => nativeToScVal([nativeToScVal(value, { type: "symbol" })]);
const contractError = (code) => new RegExp(`(?:Error\\(Contract, #|contract error:? #?)${code}\\b`, "i");

function reserve({ available, locked, active_ids }) {
  return { available, locked, active_ids };
}

async function waitForLedger(predicate, reason) {
  const limit = Date.now() + 180_000;
  while (Date.now() < limit) {
    const timestamp = BigInt(await ledgerTime());
    if (predicate(timestamp)) return timestamp;
    await sleep(3_000);
  }
  throw new Error(`Ledger wait timed out for ${reason}`);
}

export async function scenarios({ owner, guardian, nextGuardian, recipient, asset, vault, record }) {
  const token = asset.contractId(Networks.TESTNET);
  const isQtest = asset.getCode() === "QTEST";
  const ownerAddress = address(owner.publicKey());
  const vaultAddress = address(vault);
  const recipientAddress = address(recipient.publicKey());
  const state = () => read(owner, vault, "get_vault_state", []);
  const transfer = (id) => read(owner, vault, "get_transfer", [transferId(id)]);
  const balance = (holder) => read(owner, token, "balance", [holder]);
  const recipientBalance = () => balance(recipientAddress);
  const sendArgs = (value, sendMode) => [recipientAddress, amount(value), mode(sendMode)];

  async function write(label, signer, method, args) {
    const result = await invoke(signer, vault, method, args);
    record(label, result);
    return result.value;
  }

  async function reject(label, signer, method, args, expected) {
    await assert.rejects(
      () => prepare(signer, vault, method, args),
      (error) => {
        assert.match(error.message, expected);
        record(label, { status: "REJECTED", error: error.message });
        return true;
      },
    );
  }

  async function expectTrap(label, transaction, evidence = {}) {
    const result = await submit(transaction);
    const operationResult = result.resultXdr?.result.results?.[0]?.tr?.value.type;
    record(label, { ...result, ...evidence, operationResult });
    assert.equal(result.status, "FAILED", label);
    assert.equal(operationResult, "invokeHostFunctionTrapped", label);
    assert.ok(result.hash && result.ledger > 0, label);
    return result;
  }

  async function wrongSigner(label, signer, required, method, id) {
    const prepared = await prepare(signer, vault, method, [transferId(id)]);
    const expectedAddress = required.publicKey();
    const { auth } = prepared.operations[0];
    const requiredAddresses = (auth ?? [])
      .map(({ credentials }) => credentials.value?.address)
      .filter(Boolean)
      .map((credential) => Address.fromScAddress(credential).toString());
    assert.ok(requiredAddresses.includes(expectedAddress), label);
    // Leave the required party's auth entry unsigned. Only the wrong source signed.
    await expectTrap(label, prepared, {
      requiredSigner: expectedAddress,
      suppliedSigner: signer.publicKey(),
    });
  }

  async function enqueue(label, value, sendMode = "QueueOnly") {
    const outcome = await write(label, owner, "send", sendArgs(value, sendMode));
    assert.equal(outcome[0], "Queued", label);
    assert.equal(typeof outcome[1], "bigint", label);
    return outcome[1];
  }

  async function close(label, signer, method, id, status) {
    await write(label, signer, method, [transferId(id)]);
    const receipt = await transfer(id);
    assert.deepEqual(receipt.status, [status], label);
    record(`${label} receipt`, receipt);
  }

  const initial = await state();
  assert.equal(initial.token, token);
  assert.equal(initial.owner, owner.publicKey());
  assert.equal(initial.guardian, guardian.publicKey());
  assert.equal(initial.instant_limit, TOKEN);
  assert.equal(initial.window_secs, 60n);
  assert.equal(initial.transfer_delay, 45n);
  assert.equal(initial.rotation_delay, 120n);
  assert.deepEqual(reserve(initial), { available: 0n, locked: 0n, active_ids: [] });
  assert.equal(await recipientBalance(), 0n);
  const ownerBefore = await balance(ownerAddress);
  await write("Deposit", owner, "deposit", [ownerAddress, amount(DEPOSIT)]);
  const [funded, vaultBalance, ownerAfter] = await Promise.all([
    state(),
    balance(vaultAddress),
    balance(ownerAddress),
  ]);
  assert.deepEqual(reserve(funded), { available: DEPOSIT, locked: 0n, active_ids: [] });
  assert.equal(vaultBalance, DEPOSIT);
  assert.equal(ownerBefore - ownerAfter, DEPOSIT);
  record("Deposit balances", { ...reserve(funded), vaultBalance, ownerDelta: ownerAfter - ownerBefore });

  if (isQtest) {
    // Keep the recipient at zero until the trustline rollback test finishes.
    const id = await enqueue("Queue rollback payout", ROLLBACK);
    const args = [transferId(id)];
    await reject("Early execution", owner, "execute_transfer", args, contractError(12));
    const pending = await transfer(id);
    await waitForLedger((timestamp) => timestamp >= pending.execute_after, "rollback payout maturity");
    const before = reserve(await state());
    const beforeSac = await balance(vaultAddress);
    const prepared = await prepare(owner, vault, "execute_transfer", args);
    const removed = await classic(recipient, [Operation.changeTrust({ asset, limit: "0" })]);
    record("Remove zero-balance recipient trustline", removed);
    assert.equal(removed.status, "SUCCESS");
    try {
      const failure = await expectTrap("Landed SAC payout failure", prepared);
      assert.ok(failure.ledger > removed.ledger, "Failure must land after trustline removal");
      const [after, receipt, afterSac] = await Promise.all([
        state(),
        transfer(id),
        balance(vaultAddress),
      ]);
      assert.deepEqual(reserve(after), before);
      assert.deepEqual(receipt, pending);
      assert.equal(afterSac, beforeSac);
      record("Reserve after landed SAC failure", { ...reserve(after), vaultBalance: afterSac, receipt });
    } finally {
      const restored = await classic(recipient, [Operation.changeTrust({ asset })]);
      record("Restore recipient trustline", restored);
      assert.equal(restored.status, "SUCCESS");
    }
    assert.equal(await recipientBalance(), 0n);
    await close("Retry rollback payout", owner, "execute_transfer", id, "Executed");
    assert.deepEqual(reserve(await state()), {
      available: before.available,
      locked: 0n,
      active_ids: [],
    });
    assert.equal(await recipientBalance(), ROLLBACK);
    assert.equal(await balance(vaultAddress), beforeSac - ROLLBACK);
    await reject("Reject duplicate rollback payout", owner, "execute_transfer", args, contractError(11));
    record("Single rollback retry payout", { id, recipientDelta: ROLLBACK });
  }

  const beforeInstant = await recipientBalance();
  const beforeSplit = reserve(await state());
  // Start with at least 40 ledger seconds left so both sends share an allowance window.
  await waitForLedger((timestamp) => timestamp % initial.window_secs < 20n, "split-send window");
  assert.deepEqual(await write("Instant send", owner, "send", sendArgs(SPLIT, "Auto")), ["Instant"]);
  assert.equal(await recipientBalance(), beforeInstant + SPLIT);
  const vetoId = await enqueue("Split send queues", SPLIT, "Auto");
  const [splitState, vetoPending, splitBalance] = await Promise.all([
    state(),
    transfer(vetoId),
    recipientBalance(),
  ]);
  assert.deepEqual(reserve(splitState), {
    available: beforeSplit.available - 2n * SPLIT,
    locked: SPLIT,
    active_ids: [vetoId],
  });
  assert.equal(vetoPending.amount, SPLIT);
  assert.equal(splitBalance, beforeInstant + SPLIT);
  record("Split send balances", { ...reserve(splitState), recipientDelta: 0n, id: vetoId });

  const executeId = await enqueue("Queue owner payout", EXECUTION);
  const executePending = await transfer(executeId);
  if (isQtest) {
    await wrongSigner("Wrong signer cannot veto", owner, guardian, "veto_transfer", vetoId);
    const cancellation = await enqueue("Queue owner cancellation", SLOT);
    const beforeCancel = reserve(await state());
    await close("Owner cancellation", owner, "cancel_transfer", cancellation, "Cancelled");
    assert.deepEqual(reserve(await state()), {
      available: beforeCancel.available + SLOT,
      locked: beforeCancel.locked - SLOT,
      active_ids: [vetoId, executeId],
    });
    assert.equal(await recipientBalance(), splitBalance);
  }

  const matureTime = await waitForLedger(
    (timestamp) => timestamp >= executePending.execute_after,
    "owner payout maturity",
  );
  assert.ok(matureTime >= vetoPending.execute_after);
  await close("Late guardian veto", guardian, "veto_transfer", vetoId, "Vetoed");
  const afterVeto = reserve(await state());
  assert.deepEqual(afterVeto, {
    available: beforeSplit.available - SPLIT - EXECUTION,
    locked: EXECUTION,
    active_ids: [executeId],
  });
  assert.equal(await recipientBalance(), splitBalance);
  record("Late veto balances", {
    ...afterVeto,
    released: SPLIT,
    recipientDelta: 0n,
    ledgerTimestamp: matureTime,
  });
  if (isQtest) {
    await wrongSigner("Wrong signer cannot execute", guardian, owner, "execute_transfer", executeId);
  }
  await close("Mature owner execution", owner, "execute_transfer", executeId, "Executed");
  const afterExecution = reserve(await state());
  assert.deepEqual(afterExecution, { available: afterVeto.available, locked: 0n, active_ids: [] });
  assert.equal(await recipientBalance(), splitBalance + EXECUTION);
  record("Mature execution balances", { ...afterExecution, recipientDelta: EXECUTION });

  if (!isQtest) return;

  const handoff = await enqueue("Queue transfer before guardian rotation", SLOT);
  const handoffPending = await transfer(handoff);
  const newGuardian = nextGuardian.publicKey();
  const proposalId = await write("Propose guardian rotation", owner, "propose_guardian", [
    address(newGuardian),
  ]);
  const proposalArgs = [transferId(proposalId)];
  const proposal = (await state()).pending_guardian_change;
  assert.equal(proposal.id, proposalId);
  assert.equal(proposal.new_guardian, newGuardian);
  record("Guardian rotation proposal", proposal);
  await reject(
    "Reject early guardian rotation",
    owner,
    "apply_guardian_change",
    proposalArgs,
    contractError(15),
  );

  const ids = [handoff];
  for (let i = 1; i < CAPACITY; i++) ids.push(await enqueue(`Fill queue slot ${i + 1}`, SLOT));
  const full = reserve(await state());
  assert.deepEqual(full, {
    available: afterExecution.available - BigInt(CAPACITY) * SLOT,
    locked: BigInt(CAPACITY) * SLOT,
    active_ids: ids,
  });
  await reject(
    "Reject seventeenth active transfer",
    owner,
    "send",
    sendArgs(SLOT, "QueueOnly"),
    contractError(9),
  );
  assert.deepEqual(reserve(await state()), full);
  const freed = ids.at(-1);
  await close("Release saturated queue slot", owner, "cancel_transfer", freed, "Cancelled");
  const reused = await enqueue("Reuse released queue slot", SLOT);
  assert.ok(reused > freed);
  assert.deepEqual(reserve(await state()), { ...full, active_ids: [...ids.slice(0, -1), reused] });
  record("Queue saturation and slot reuse", { capacity: CAPACITY, freed, reused });

  await waitForLedger(
    (timestamp) => timestamp >= proposal.effective_after,
    "guardian rotation maturity",
  );
  await write("Apply guardian rotation", owner, "apply_guardian_change", proposalArgs);
  const rotated = await state();
  assert.equal(rotated.guardian, newGuardian);
  assert.equal(rotated.pending_guardian_change, null);
  assert.deepEqual(await transfer(handoff), handoffPending);
  await wrongSigner("Former guardian cannot veto", guardian, nextGuardian, "veto_transfer", handoff);
  await close(
    "New guardian vetoes pre-rotation transfer",
    nextGuardian,
    "veto_transfer",
    handoff,
    "Vetoed",
  );
  const handedOff = reserve(await state());
  assert.deepEqual(handedOff, {
    available: rotated.available + SLOT,
    locked: rotated.locked - SLOT,
    active_ids: rotated.active_ids.slice(1),
  });
  record("Guardian handoff preserves deadline", {
    from: guardian.publicKey(),
    to: newGuardian,
    id: handoff,
    executeAfter: handoffPending.execute_after,
  });
}
