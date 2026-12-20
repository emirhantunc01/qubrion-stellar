import { setTimeout as delay } from "node:timers/promises";
import {
  Address,
  BASE_FEE,
  Contract,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";

export const server = new rpc.Server("https://soroban-testnet.stellar.org", {
  timeout: 20_000,
});

const TRANSACTION_TIMEOUT_SECONDS = 120;
const SEND_ATTEMPTS = 4;
const POLL_DELAY_MS = 2_000;
const POLL_ATTEMPTS = 60;

async function build(signer, operations) {
  const account = await server.getAccount(signer.publicKey());
  const builder = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: Networks.TESTNET,
  }).setTimeout(TRANSACTION_TIMEOUT_SECONDS);
  for (const operation of operations) builder.addOperation(operation);
  return builder.build();
}

async function prepareOperation(signer, operation) {
  const transaction = await server.prepareTransaction(await build(signer, [operation]));
  transaction.sign(signer);
  return transaction;
}

function requireSuccess(receipt) {
  if (receipt.status === "FAILED") {
    const error = new Error(`Transaction ${receipt.hash} failed in ledger ${receipt.ledger}`);
    error.receipt = receipt;
    throw error;
  }
  return receipt;
}

export async function deploy(owner, wasm, constructorArgs = [], record = () => {}) {
  const upload = await prepareOperation(owner, Operation.uploadContractWasm({ wasm }));
  const uploaded = requireSuccess(await submit(upload));
  const { value: wasmHash } = uploaded;
  record("upload", { ...uploaded, value: Buffer.from(wasmHash).toString("hex") });
  if (!(wasmHash instanceof Uint8Array) || wasmHash.length !== 32) {
    throw new Error("Wasm upload did not return a 32-byte hash");
  }

  const creation = await prepareOperation(
    owner,
    Operation.createCustomContract({
      address: Address.fromString(owner.publicKey()),
      wasmHash,
      constructorArgs,
    }),
  );
  const deployed = requireSuccess(await submit(creation));
  record("deploy", deployed);
  const { value: contractId } = deployed;
  if (typeof contractId !== "string" || !StrKey.isValidContract(contractId)) {
    throw new Error("Contract creation did not return a valid contract ID");
  }
  return contractId;
}

export async function createSac(owner, asset) {
  const creation = await prepareOperation(owner, Operation.createStellarAssetContract({ asset }));
  const { value: contractId } = requireSuccess(await submit(creation));
  const expected = asset.contractId(Networks.TESTNET);
  if (contractId !== expected) {
    throw new Error(`Asset contract creation did not return the expected contract ID ${expected}`);
  }
  return contractId;
}

export async function read(signer, contractId, method, args = []) {
  const operation = new Contract(contractId).call(method, ...args);
  const simulation = await server.simulateTransaction(await build(signer, [operation]));
  if (rpc.Api.isSimulationError(simulation)) throw new Error(simulation.error);
  if (!simulation.result) throw new Error(`Simulation returned no result for ${method}`);
  return scValToNative(simulation.result.retval);
}

export function prepare(signer, contractId, method, args = []) {
  return prepareOperation(signer, new Contract(contractId).call(method, ...args));
}

export async function submit(transaction) {
  const hash = Buffer.from(transaction.hash()).toString("hex");
  let sent = await server.sendTransaction(transaction);
  for (let attempt = 1; attempt < SEND_ATTEMPTS && sent.status === "TRY_AGAIN_LATER"; attempt++) {
    await delay(POLL_DELAY_MS);
    sent = await server.sendTransaction(transaction);
  }

  if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
    const code = sent.errorResult?.result.type;
    throw new Error(`Testnet rejected transaction ${hash} (${sent.status}${code ? ` ${code}` : ""})`);
  }

  const result = await server.pollTransaction(hash, {
    attempts: POLL_ATTEMPTS,
    sleepStrategy: () => POLL_DELAY_MS,
  });
  if (result.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
    throw new Error(`Testnet has no ledger result for transaction ${hash} after polling`);
  }

  const receipt = {
    hash,
    status: result.status,
    value: result.returnValue ? scValToNative(result.returnValue) : null,
    ledger: result.ledger,
  };
  // Raw diagnostics are available for evidence checks without appearing in JSON receipts.
  return Object.defineProperties(receipt, {
    resultXdr: { value: result.resultXdr },
    diagnosticEvents: { value: result.diagnosticEventsXdr },
  });
}

export async function invoke(signer, contractId, method, args = []) {
  return requireSuccess(await submit(await prepare(signer, contractId, method, args)));
}

export async function classic(signer, operations, extraSigners = []) {
  const transaction = await build(signer, operations);
  transaction.sign(signer, ...extraSigners);
  return submit(transaction);
}

export async function ledgerTime() {
  const { closeTime } = await server.getLatestLedger();
  const timestamp = Number(closeTime);
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) {
    throw new Error("Testnet RPC returned an invalid ledger close timestamp");
  }
  return timestamp;
}
