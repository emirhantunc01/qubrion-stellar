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
  xdr,
  hash as digest,
  Operation,
  Asset,
} from "@stellar/stellar-sdk";

export const TESTNET = Networks.TESTNET;
export const USDC_ISSUER =
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const USDC_CONTRACT =
  "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

const server = new rpc.Server("https://soroban-testnet.stellar.org", {
  timeout: 15_000,
});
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

function transaction(
  account: Account,
  contract: Contract,
  method: string,
  args: xdr.ScVal[],
) {
  return new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: TESTNET,
  })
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

async function read<T>(
  contract: Contract,
  method: string,
  args: xdr.ScVal[] = [],
): Promise<T> {
  const account = new Account(SIMULATION_SOURCE, "0");
  const { invocation } = await simulate(
    transaction(account, contract, method, args),
  );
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

export async function loadVault(
  id: string,
): Promise<{ state: State; transfers: Transfer[] }> {
  const contract = new Contract(id);
  const state = await readState(contract);
  const transfers = await Promise.all(
    state.active_ids.map(async (transferId) => {
      const record = await read<Transfer>(
        contract,
        "get_transfer",
        idArgs(transferId),
      );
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
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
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
  const [account] = await Promise.all([
    server.getAccount(signer),
    readState(contract),
    verifyCode(id),
  ]);
  const unsigned = transaction(account, contract, method, args);
  return prepareSoroban(unsigned, key);
}
async function prepareSoroban(
  unsigned: Transaction,
  key: Keypair,
): Promise<TransactionReview> {
  const { result, invocation } = await simulate(unsigned);
  if (
    invocation.auth.some(
      (entry) => entry.credentials.type !== "sorobanCredentialsSourceAccount",
    )
  ) {
    throw new Error("This action requires authorization from another account.");
  }
  const prepared = rpc.assembleTransaction(unsigned, result).build();
  return reviewTransaction(prepared, key, scValToNative(invocation.retval));
}
function reviewTransaction(
  prepared: Transaction,
  key: Keypair,
  outcome: unknown,
): TransactionReview {
  const preparedXdr = prepared.toXdr();
  const hash = hex(prepared.hash());
  const expiresAt = Date.now() + REVIEW_DURATION_MS;
  const checkExpiry = () => {
    if (Date.now() >= expiresAt) {
      throw new Error(
        "This review expired. Review the transaction again before signing.",
      );
    }
  };
  return {
    fee: BigInt(prepared.fee),
    outcome,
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
  if (
    !signed.signatures.some((signature) =>
      key.verify(signed.hash(), signature.signature),
    )
  ) {
    throw new Error(
      "The wallet did not sign for the selected Testnet account.",
    );
  }

  let sent: rpc.Api.SendTransactionResponse;
  try {
    sent = await server.sendTransaction(signed);
  } catch (error) {
    throw new Error(
      `Testnet submission could not be confirmed for transaction ${hash}.`,
      {
        cause: error,
      },
    );
  }
  if (sent.status !== "PENDING" && sent.status !== "DUPLICATE") {
    throw new Error(
      `Testnet rejected the transaction (${sent.errorResult?.result.type ?? sent.status}).`,
    );
  }

  let landed: rpc.Api.GetTransactionResponse;
  try {
    landed = await server.pollTransaction(hash, {
      attempts: 30,
      sleepStrategy: () => 2_000,
    });
  } catch (error) {
    throw new Error(
      `Testnet confirmation is unavailable for transaction ${hash}.`,
      { cause: error },
    );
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
  if (!StrKey.isValidEd25519PublicKey(key))
    throw new Error("Enter a Stellar account address (G…).");
  return [Address.fromString(key).toScVal()];
}

export function idArgs(id: bigint): xdr.ScVal[] {
  return [nativeToScVal(id, { type: "u64" })];
}

export function sendArgs(
  recipient: string,
  amount: bigint,
  protectedMode: boolean,
): xdr.ScVal[] {
  if (amount <= 0n) throw new Error("Enter a USDC amount greater than zero.");
  return [
    ...addressArgs(recipient),
    nativeToScVal(amount, { type: "i128" }),
    nativeToScVal([
      nativeToScVal(protectedMode ? "QueueOnly" : "Auto", { type: "symbol" }),
    ]),
  ];
}

function stroops(value: string) {
  if (!/^\d+\.\d{7}$/.test(value))
    throw new Error("Testnet returned an invalid trustline amount.");
  return BigInt(value.replace(".", ""));
}

export async function checkRecipient(
  key: string,
  amount: bigint,
): Promise<void> {
  if (!StrKey.isValidEd25519PublicKey(key))
    throw new Error("Enter a Stellar account address (G…).");
  if (amount <= 0n) throw new Error("Enter a USDC amount greater than zero.");
  const account = await horizon.loadAccount(key).catch((error: unknown) => {
    if (error instanceof NotFoundError)
      throw new Error("The recipient needs an account on Stellar Testnet.");
    throw new Error("Testnet could not check the recipient's USDC trustline.", {
      cause: error,
    });
  });
  const trustline = account.balances.find(
    (balance) =>
      "asset_code" in balance &&
      balance.asset_code === "USDC" &&
      balance.asset_issuer === USDC_ISSUER,
  );
  if (!trustline || !("asset_issuer" in trustline)) {
    throw new Error(
      "The recipient needs a Circle USDC trustline on Stellar Testnet.",
    );
  }
  if (!trustline.is_authorized)
    throw new Error("The recipient's USDC trustline is not authorized.");
  const available =
    stroops(trustline.limit) -
    stroops(trustline.balance) -
    stroops(trustline.buying_liabilities);
  if (amount > available)
    throw new Error(
      "The recipient's USDC trustline lacks capacity for this amount.",
    );
}
const wasm = "483c6a9edbb86c01cb2fcbf4aa5505e9a341306cfdb6cca92cff752ea9406b97";
const salt = digest(new TextEncoder().encode("Dur personal vault v1"));
const asset = new Asset("USDC", USDC_ISSUER);

export function personalId(owner: string) {
  const contractIdPreimage =
    xdr.ContractIdPreimage.contractIdPreimageFromAddress(
      new xdr.ContractIdPreimageFromAddress({
        address: Address.fromString(owner).toScAddress(),
        salt,
      }),
    );
  const input = xdr.HashIdPreimage.envelopeTypeContractId(
    new xdr.HashIdPreimageContractId({
      networkId: digest(new TextEncoder().encode(TESTNET)),
      contractIdPreimage,
    }),
  );
  return StrKey.encodeContract(digest(input.toXdr()));
}
async function verifyCode(id: string) {
  const { executable } = await server.getContractInstance(id);
  if (
    executable.type !== "contractExecutableWasm" ||
    hex(executable.value.toXdr()) !== wasm
  )
    throw Error("Unrecognized vault code. Refusing to sign.");
}
export async function findPersonal(owner: string) {
  const id = personalId(owner);
  const { entries } = await server.getLedgerEntries(
    new Contract(id).getFootprint(),
  );
  if (!entries.length) return null;
  await verifyCode(id);
  if ((await readState(new Contract(id))).owner !== owner)
    throw Error("Vault owner mismatch.");
  return id;
}
export async function walletFunds(owner: string) {
  try {
    const account = await horizon.loadAccount(owner);
    const trust = account.balances.find(
      (b) =>
        "asset_code" in b &&
        b.asset_code === "USDC" &&
        b.asset_issuer === USDC_ISSUER,
    );
    if (trust && "asset_code" in trust) {
      if (!trust.is_authorized)
        throw Error("Your USDC trustline is not authorized.");
      return {
        active: true,
        trusted: true,
        available: stroops(trust.balance) - stroops(trust.selling_liabilities),
      };
    }
    return { active: true, trusted: false, available: 0n };
  } catch (e) {
    if (e instanceof NotFoundError)
      return { active: false, trusted: false, available: 0n };
    throw e;
  }
}
export async function waitForWalletFunds(
  owner: string,
  ready: (funds: Awaited<ReturnType<typeof walletFunds>>) => boolean,
  attempts = 6,
  intervalMs = 850,
): Promise<Awaited<ReturnType<typeof walletFunds>> | null> {
  let funds = await walletFunds(owner);
  for (let attempt = 1; !ready(funds) && attempt < attempts; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    funds = await walletFunds(owner);
  }
  return ready(funds) ? funds : null;
}
export async function activate(account: string) {
  addressArgs(account);
  const res = await fetch("https://friendbot.stellar.org/?addr=" + account, {
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok)
    throw Error("Friendbot is unavailable. Check your balance and try again.");
}
export async function createPersonal(
  owner: string,
  guardian: string,
  sign: SignTransaction,
) {
  addressArgs(guardian);
  if (guardian === owner)
    throw Error("Choose another Stellar account as guardian.");
  const id = personalId(owner);
  const account = await server.getAccount(owner);
  const create = Operation.createCustomContract({
    address: Address.fromString(owner),
    salt,
    wasmHash: Uint8Array.from(wasm.match(/../g)!, (pair) => parseInt(pair, 16)),
    constructorArgs: [
      ...addressArgs(owner),
      ...addressArgs(guardian),
      Address.fromString(USDC_CONTRACT).toScVal(),
      nativeToScVal(10000000n, { type: "i128" }),
      ...[60n, 45n, 120n].map((n) => nativeToScVal(n, { type: "u64" })),
    ],
  });
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: TESTNET,
  })
    .addOperation(create)
    .setTimeout(120)
    .build();
  const review = await prepareSoroban(tx, Keypair.fromPublicKey(owner));
  if (review.outcome !== id)
    throw Error("Unexpected contract address. Creation cancelled.");
  const hash = await review.confirm(sign);
  return { id, hash };
}
export async function deposit(
  id: string,
  owner: string,
  n: bigint,
  sign: SignTransaction,
) {
  if (n <= 0n) throw Error("Enter a positive USDC amount.");
  const [state, funds] = await Promise.all([
    readState(new Contract(id)),
    walletFunds(owner),
  ]);
  if (state.owner !== owner) throw Error("Connect the vault owner to deposit.");
  if (n > funds.available) throw Error("Insufficient spendable USDC.");
  return submit(
    id,
    owner,
    "deposit",
    [...addressArgs(owner), nativeToScVal(n, { type: "i128" })],
    sign,
  );
}
export async function enableUsdc(owner: string, sign: SignTransaction) {
  const account = await server.getAccount(owner);
  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: TESTNET,
  })
    .addOperation(Operation.changeTrust({ asset }))
    .setTimeout(120)
    .build();
  return reviewTransaction(tx, Keypair.fromPublicKey(owner), null).confirm(
    sign,
  );
}
