import { Asset, Horizon, Operation } from "@stellar/stellar-sdk";
import { classic } from "./rpc.mjs";

const horizon = new Horizon.Server("https://horizon-testnet.stellar.org", { timeout: 20_000 });
const targetBalance = 5;
const sendMax = "500";

function faucetError(address, reason, cause) {
  return new Error(
    `${reason} Request USDC on Stellar Testnet from https://faucet.circle.com/ ` +
      `using owner address ${address}, then rerun the same command after the transfer settles.`,
    { cause },
  );
}

export async function fundUsdc(owner, asset, record) {
  const address = owner.publicKey();
  const { balances } = await horizon.loadAccount(address);
  const existing = balances.find(
    (entry) => entry.asset_code === asset.getCode() && entry.asset_issuer === asset.getIssuer(),
  );
  const balance = Number(existing?.balance ?? 0);
  if (balance >= targetBalance) return;

  const destinationAmount = (targetBalance - balance).toFixed(7);
  const native = Asset.native();
  let paths;
  try {
    ({ records: paths } = await horizon.strictReceivePaths([native], asset, destinationAmount).call());
  } catch (cause) {
    throw faucetError(address, `Horizon could not quote a path for ${destinationAmount} USDC.`, cause);
  }
  const route = paths.reduce((best, path) => {
    const cost = Number(path.source_amount);
    if (path.source_asset_type !== "native" || !(cost > 0 && cost <= Number(sendMax))) return best;
    return !best || cost < Number(best.source_amount) ? path : best;
  }, null);
  if (!route) {
    throw faucetError(
      address,
      `No route to receive ${destinationAmount} USDC within ${sendMax} Testnet XLM.`,
    );
  }

  const operation = Operation.pathPaymentStrictReceive({
    sendAsset: native,
    // Allow 2% quote movement without exposing the entire setup budget.
    sendMax: Math.min(Number(sendMax), Number(route.source_amount) * 1.02).toFixed(7),
    destination: address,
    destAsset: asset,
    destAmount: destinationAmount,
    path: route.path.map((hop) =>
      hop.asset_type === "native" ? native : new Asset(hop.asset_code, hop.asset_issuer),
    ),
  });
  let result;
  try {
    result = await classic(owner, [operation]);
  } catch (cause) {
    throw faucetError(
      address,
      `The USDC path payment did not return a ledger result. ${cause.message}`,
      cause,
    );
  }
  record("fund-usdc", result);
  if (result.status !== "SUCCESS") {
    throw faucetError(address, `USDC path payment ${result.hash} failed in ledger ${result.ledger}.`);
  }
}
