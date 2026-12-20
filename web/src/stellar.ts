import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Horizon,
  Keypair,
  Networks,
  NotFoundError,
  StrKey,
  Transaction,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  type xdr,
} from "@stellar/stellar-sdk";

export const TESTNET = Networks.TESTNET;
export const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const USDC_CONTRACT = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

const server = new rpc.Server("https://soroban-testnet.stellar.org", { timeout: 15_000 });
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");
horizon.httpClient.defaults.timeout = 15_000;
const SIMULATION_SOURCE = StrKey.encodeEd25519PublicKey(new Uint8Array(32));

export type GuardianProposal = {
  id: bigint;
  new_guardian: string;
  effective_after: bigint;
};

export type State = {
  active_ids: bigint[];
  available: bigint;
  effective_window_spent: bigint;
  guardian: string;
  instant_limit: bigint;
  ledger_timestamp: bigint;
  locked: bigint;
  owner: string;
  pending_guardian_change: GuardianProposal | null;
  remaining_instant_allowance: bigint;
  rotation_delay: bigint;
  token: string;
  transfer_delay: bigint;
  window_id: bigint;
  window_secs: bigint;
};

export type Transfer = {
  id: bigint;
  recipient: string;
  amount: bigint;
  created_at: bigint;
  execute_after: bigint;
  status: ["Pending" | "Vetoed" | "Cancelled" | "Executed"];
};

function transaction(account: Account, contract: Contract, method: string, args: xdr.ScVal[]) {
  return new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: TESTNET })
    .addOperation(contract.call(method, ...args))
    .setTimeout(120)
    .build();
}

async function simulate(tx: Transaction) {
  const result = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(result)) throw new Error(result.error);
  if (rpc.Api.isSimulationRestore(result))
    throw new Error("The vault needs a ledger restore before use.");
  if (!result.result) throw new Error("Testnet returned no simulation result.");
  return { result, invocation: result.result };
}

async function read<T>(contract: Contract, method: string, args: xdr.ScVal[] = []): Promise<T> {
  const account = new Account(SIMULATION_SOURCE, "0");
  const { invocation } = await simulate(transaction(account, contract, method, args));
  return scValToNative(invocation.retval) as T;
}

async function readState(contract: Contract) {
  const state = await read<State>(contract, "get_vault_state");
  if (state?.token !== USDC_CONTRACT) {
    throw new Error("This vault must use Circle USDC on Stellar Testnet.");
  }
  if (
    !Array.isArray(state.active_ids) ||
    state.active_ids.length > 16 ||
    !state.active_ids.every((id) => typeof id === "bigint")
  ) {
    throw new Error("The vault returned an invalid list of active transfers.");
  }
  return state;
}

export function receipt(id: string, transferId: bigint) {
  return read<Transfer>(new Contract(id), "get_transfer", idArgs(transferId));
}

export async function loadVault(id: string): Promise<{ state: State; transfers: Transfer[] }> {
  const contract = new Contract(id);
  const state = await readState(contract);
  const transfers = await Promise.all(
    state.active_ids.map(async (transferId) => {
      const record = await read<Transfer>(contract, "get_transfer", idArgs(transferId));
      if (record?.id !== transferId || !Array.isArray(record.status)) {
        throw new Error("The vault returned an invalid transfer record.");
      }
      return record;
    }),
  );
  // A veto can land between the state and receipt simulations.
  if (transfers.some((t) => t.status[0] !== "Pending")) {
    throw Error("The queue changed while loading.");
  }
  return { state, transfers };
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type SignTransaction = (xdr: string) => Promise<string>;

export type TransactionReview = {
  fee: bigint;
  outcome: unknown;
  confirm: (sign: SignTransaction) => Promise<string>;
};

const REVIEW_DURATION_MS = 90_000;

export async function prepareReview(
  id: string,
  signer: string,
  method: string,
  args: xdr.ScVal[],
): Promise<TransactionReview> {
  const contract = new Contract(id);
  const key = Keypair.fromPublicKey(signer);
  const [account] = await Promise.all([server.getAccount(signer), readState(contract)]);
  const unsigned = transaction(account, contract, method, args);
  const { result, invocation } = await simulate(unsigned);
  if (invocation.auth.some((entry) => entry.credentials.type !== "sorobanCredentialsSourceAccount")) {
    throw new Error("This action requires authorization from another account.");
  }
  const prepared = rpc.assembleTransaction(unsigned, result).build();
  const preparedXdr = prepared.toXdr();
  const hash = hex(prepared.hash());
  const expiresAt = Date.now() + REVIEW_DURATION_MS;
  const checkExpiry = () => {
    if (Date.now() >= expiresAt) {
      throw new Error("This review expired. Review the transaction again before signing.");
    }
  };
  return {
    fee: BigInt(prepared.fee),
    outcome: scValToNative(invocation.retval),
    confirm: async (sign) => {
      checkExpiry();
      const signedXdr = await sign(preparedXdr);
      checkExpiry();
      return submitReviewed(signedXdr, hash, key);
    },
  };
}

export async function submit(
  id: string,
  signer: string,
  method: string,
  args: xdr.ScVal[],
  sign: SignTransaction,
): Promise<string> {
  const review = await prepareReview(id, signer, method, args);
  return review.confirm(sign);
}

async function submitReviewed(signedXdr: string, hash: string, key: Keypair) {
  const signed = TransactionBuilder.fromXdr(signedXdr, TESTNET);
  if (!(signed instanceof Transaction) || hex(signed.hash()) !== hash) {
    throw new Error("The wallet returned a different transaction.");
  }
  if (!signed.signatures.some((signature) => key.verify(signed.hash(), signature.signature))) {
    throw new Error("The wallet did not sign for the selected Testnet account.");
  }

  let sent: rpc.Api.SendTransactionResponse;
  try {
    sent = await server.sendTransaction(signed);
  } catch (error) {
    throw new Error(`Testnet submission could not be confirmed for transaction ${hash}.`, {
      cause: error,
    });
  }
  if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
    throw new Error(
      `Testnet rejected the transaction (${sent.errorResult?.result.type ?? sent.status}).`,
    );
  }

  let landed: rpc.Api.GetTransactionResponse;
  try {
    landed = await server.pollTransaction(hash, { attempts: 30, sleepStrategy: () => 2_000 });
  } catch (error) {
    throw new Error(`Testnet confirmation is unavailable for transaction ${hash}.`, { cause: error });
  }
  if (landed.status === rpc.Api.GetTransactionStatus.FAILED) {
    throw new Error(`Transaction ${hash} failed in ledger ${landed.ledger}.`);
  }
  if (landed.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
    throw new Error(`Testnet has yet to confirm transaction ${hash}.`);
  }
  return hash;
}

export function addressArgs(key: string): xdr.ScVal[] {
  if (!StrKey.isValidEd25519PublicKey(key)) throw new Error("Enter a Stellar account address (G…).");
  return [Address.fromString(key).toScVal()];
}

export function idArgs(id: bigint): xdr.ScVal[] {
  return [nativeToScVal(id, { type: "u64" })];
}

export function sendArgs(recipient: string, amount: bigint, protectedMode: boolean): xdr.ScVal[] {
  if (amount <= 0n) throw new Error("Enter a USDC amount greater than zero.");
  return [
    ...addressArgs(recipient),
    nativeToScVal(amount, { type: "i128" }),
    nativeToScVal([nativeToScVal(protectedMode ? "QueueOnly" : "Auto", { type: "symbol" })]),
  ];
}

function stroops(value: string) {
  if (!/^\d+\.\d{7}$/.test(value)) throw new Error("Testnet returned an invalid trustline amount.");
  return BigInt(value.replace(".", ""));
}

export async function checkRecipient(key: string, amount: bigint): Promise<void> {
  if (!StrKey.isValidEd25519PublicKey(key)) throw new Error("Enter a Stellar account address (G…).");
  if (amount <= 0n) throw new Error("Enter a USDC amount greater than zero.");
  const account = await horizon.loadAccount(key).catch((error: unknown) => {
    if (error instanceof NotFoundError)
      throw new Error("The recipient needs an account on Stellar Testnet.");
    throw new Error("Testnet could not check the recipient's USDC trustline.", { cause: error });
  });
  const trustline = account.balances.find(
    (balance) =>
      "asset_code" in balance && balance.asset_code === "USDC" && balance.asset_issuer === USDC_ISSUER,
  );
  if (!trustline || !("asset_issuer" in trustline)) {
    throw new Error("The recipient needs a Circle USDC trustline on Stellar Testnet.");
  }
  if (!trustline.is_authorized) throw new Error("The recipient's USDC trustline is not authorized.");
  const available =
    stroops(trustline.limit) - stroops(trustline.balance) - stroops(trustline.buying_liabilities);
  if (amount > available)
    throw new Error("The recipient's USDC trustline lacks capacity for this amount.");
}
