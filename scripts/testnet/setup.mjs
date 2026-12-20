import { Asset, Keypair, Operation, Networks } from "@stellar/stellar-sdk";
import { mkdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { usdc, assetName } from "./config.mjs";
import { classic, createSac } from "./rpc.mjs";
import { fundUsdc } from "./funding.mjs";

export async function setup(name, record) {
  const local = new URL("./.local/", import.meta.url);
  mkdirSync(local, { recursive: true, mode: 0o700 });
  const file = new URL(name + ".json", local);
  const resume = existsSync(file);
  const roles = ["owner", "guardian", "nextGuardian", "recipient"];
  if (name === "qtest") roles.push("issuer");
  const secrets = resume
    ? JSON.parse(readFileSync(file))
    : Object.fromEntries(roles.map((role) => [role, Keypair.random().secret()]));
  const keys = Object.fromEntries(roles.map((role) => [role, Keypair.fromSecret(secrets[role])]));
  const { owner, issuer, recipient } = keys;
  const asset = name === "usdc" ? usdc : new Asset("QTEST", issuer.publicKey());
  if (!resume) {
    const response = await fetch("https://friendbot.stellar.org/?addr=" + owner.publicKey(), {
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new Error("Friendbot HTTP " + response.status);
    record("friendbot", { hash: (await response.json()).hash });
    const others = roles.slice(1).map((role) => keys[role]);
    const accounts = await classic(
      owner,
      [
        ...others.map((k) =>
          Operation.createAccount({ destination: k.publicKey(), startingBalance: "100" }),
        ),
        Operation.changeTrust({ asset }),
        Operation.changeTrust({ asset, source: recipient.publicKey() }),
        ...(name === "qtest"
          ? [
              Operation.payment({
                asset,
                source: issuer.publicKey(),
                destination: owner.publicKey(),
                amount: "100",
              }),
            ]
          : []),
      ],
      name === "qtest" ? [recipient, issuer] : [recipient],
    );
    record("accounts", accounts);
    if (accounts.status !== "SUCCESS") throw new Error("Account creation failed");
    if (name === "qtest") record("create SAC", await createSac(owner, asset));
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600, flag: "wx" });
  }
  record("roles", {
    ...Object.fromEntries(roles.map((role) => [role, keys[role].publicKey()])),
    token: asset.contractId(Networks.TESTNET),
    issuer: asset.getIssuer(),
  });
  if (name === "usdc") await fundUsdc(owner, asset, record);
  return { ...keys, asset, file };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await setup(assetName(), console.log);
