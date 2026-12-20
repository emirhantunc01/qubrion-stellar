import { Asset, Networks, Address, nativeToScVal } from "@stellar/stellar-sdk";
import { parseArgs } from "node:util";

export const usdc = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
if (usdc.contractId(Networks.TESTNET) !== "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA")
  throw new Error("Unexpected USDC contract");

export function assetName() {
  const { values } = parseArgs({ options: { asset: { type: "string" } } });
  if (!["qtest", "usdc"].includes(values.asset)) throw new Error("Use --asset qtest|usdc");
  return values.asset;
}

export function constructorArgs({ owner, guardian, asset }) {
  return [
    ...[owner.publicKey(), guardian.publicKey(), asset.contractId(Networks.TESTNET)].map((key) =>
      new Address(key).toScVal(),
    ),
    nativeToScVal(10_000_000n, { type: "i128" }),
    ...[60n, 45n, 120n].map((n) => nativeToScVal(n, { type: "u64" })),
  ];
}
