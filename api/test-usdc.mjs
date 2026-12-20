import { setTimeout as delay } from "node:timers/promises";
import {
  Asset,
  Horizon,
  Keypair,
  Networks,
  NotFoundError,
  Operation,
  StrKey,
  TransactionBuilder,
} from "@stellar/stellar-sdk";
import { usdc } from "../scripts/testnet/config.mjs";

const horizon = new Horizon.Server("https://horizon-testnet.stellar.org", {
  timeout: 18000,
});
const amount = "5";
const cooldown = 86400;
const sendLimit = 10; // Testnet XLM only
const units = (s) => BigInt(s.replace(".", ""));
const allowedOrigins = new Set(
  (process.env.DUR_ALLOWED_ORIGINS || "https://qubrion-stellar.vercel.app")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);

async function loadDestinationWithUsdc(address) {
  for (let attempt = 0; attempt < 4; attempt++) {
    let wallet;
    try {
      wallet = await horizon.loadAccount(address);
    } catch (e) {
      if (e instanceof NotFoundError || e?.response?.status === 404) {
        return { error: [409, "Activate your Testnet wallet with XLM first."] };
      }
      throw e;
    }
    const line = wallet.balances.find(
      (b) => b.asset_code === "USDC" && b.asset_issuer === usdc.getIssuer(),
    );
    if (line) return { line };
    if (attempt < 3) await delay(800);
  }
  return { error: [409, "Enable USDC in your Testnet wallet first."] };
}

export default async function faucet(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const error = (code, message) => res.status(code).json({ error: message });
  if (req.method !== "POST") return error(405, "Use POST.");
  if (!req.headers["content-type"]?.startsWith("application/json"))
    return error(415, "Expected JSON.");
  if (req.headers.origin && !allowedOrigins.has(req.headers.origin))
    return error(403, "Use the Dur app.");
  const address = req.body?.address;
  if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address))
    return error(400, "Enter a Stellar account.");
  if (!process.env.DUR_TESTNET_FAUCET)
    return error(503, "Test USDC is temporarily unavailable.");
  try {
    const sponsor = Keypair.fromSecret(process.env.DUR_TESTNET_FAUCET.trim());
    const source = sponsor.publicKey();
    if (address === source) return error(400, "Invalid destination.");
    // Fetch the sequence first. Concurrent attempts using this sequence cannot both settle.
    const account = await horizon.loadAccount(source);
    const destination = await loadDestinationWithUsdc(address);
    if (destination.error) return error(...destination.error);
    const { line } = destination;
    if (!line?.is_authorized)
      return error(409, "Enable USDC in your Testnet wallet first.");
    if (
      units(line.limit) - units(line.balance) - units(line.buying_liabilities) <
      50000000n
    )
      return error(409, "Your wallet needs space for 5 USDC.");
    let history = await horizon
      .payments()
      .forAccount(address)
      .order("desc")
      .limit(100)
      .call();
    for (let page = 0; ; page++) {
      const prior = history.records.find(
        (p) =>
          p.from === source &&
          p.to === address &&
          p.asset_issuer === usdc.getIssuer() &&
          p.asset_code === "USDC",
      );
      const seconds = prior
        ? cooldown -
          Math.floor((Date.now() - Date.parse(prior.created_at)) / 1000)
        : 0;
      if (seconds > 0) {
        res.setHeader("Retry-After", String(seconds));
        return error(
          429,
          "Already funded. Try again in " + Math.ceil(seconds / 3600) + "h.",
        );
      }
      if (
        history.records.length < 100 ||
        Date.parse(history.records.at(-1).created_at) <=
          Date.now() - cooldown * 1000
      )
        break;
      if (page >= 4)
        return error(
          429,
          "Too many recent payments to check eligibility. Please try later.",
        );
      history = await history.next();
    }
    const { records } = await horizon
      .strictReceivePaths([Asset.native()], usdc, amount)
      .call();
    const path = records
      .filter(
        (r) =>
          r.source_asset_type === "native" &&
          Number(r.source_amount) > 0 &&
          Number(r.source_amount) <= sendLimit,
      )
      .sort((a, b) => Number(a.source_amount) - Number(b.source_amount))[0];
    if (!path)
      return error(
        503,
        "No Testnet USDC liquidity right now. Try again later.",
      );
    const op = Operation.pathPaymentStrictReceive({
      sendAsset: Asset.native(),
      sendMax: Math.min(sendLimit, Number(path.source_amount) * 1.02).toFixed(
        7,
      ),
      destination: address,
      destAsset: usdc,
      destAmount: amount,
      path: path.path.map((hop) =>
        hop.asset_type === "native"
          ? Asset.native()
          : new Asset(hop.asset_code, hop.asset_issuer),
      ),
    });
    const tx = new TransactionBuilder(account, {
      fee: "1000",
      networkPassphrase: Networks.TESTNET,
    })
      .addOperation(op)
      .setTimeout(60)
      .build();
    tx.sign(sponsor);
    const receipt = await horizon.submitTransaction(tx);
    if (!receipt.successful)
      return error(503, "Funding did not settle. Refresh your balance.");
    return res.status(200).json({ amount, hash: receipt.hash });
  } catch (e) {
    const reason = e?.response?.data?.extras?.result_codes?.transaction;
    if (reason === "tx_bad_seq")
      return error(409, "Another claim is settling. Refresh and try again.");
    return error(
      503,
      "Could not confirm the test USDC payment. Refresh your balance before retrying.",
    );
  }
}
