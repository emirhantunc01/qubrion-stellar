import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { assetName, constructorArgs } from "./config.mjs";
import { setup } from "./setup.mjs";
import { deploy } from "./rpc.mjs";

const name = assetName();
const wasm = readFileSync(new URL("../../target/wasm32v1-none/release/dur_vault.wasm", import.meta.url));
const wasmHash = createHash("sha256").update(wasm).digest("hex");
const file = new URL("./last-run.json", import.meta.url);
const localDir = new URL("./.local/", import.meta.url);
mkdirSync(localDir, { recursive: true, mode: 0o700 });
const attemptFile = new URL(`./attempt-${name}.json`, localDir);
const run = { started: new Date(), wasmHash, status: "RUNNING", steps: [] };

function writeAtomic(target, data) {
  const temp = new URL(target.href + ".tmp");
  writeFileSync(
    temp,
    JSON.stringify(data, (_, v) => (typeof v === "bigint" ? String(v) : v), 2) + "\n",
  );
  renameSync(temp, target);
}

function save() {
  writeAtomic(attemptFile, run);
  const report = existsSync(file) ? JSON.parse(readFileSync(file)) : {};
  const previousPass =
    report[name]?.status === "PASS" && report[name]?.vault
      ? report[name]
      : report.lastPassing?.[name];
  report[name] = run;
  if (run.status !== "PASS" && previousPass) {
    report.lastPassing = { ...report.lastPassing, [name]: previousPass };
  } else if (run.status === "PASS" && report.lastPassing) {
    delete report.lastPassing[name];
    if (!Object.keys(report.lastPassing).length) delete report.lastPassing;
  }
  report.decision = ["qtest", "usdc"].every(
    (key) => report[key]?.status === "PASS" && report[key].wasmHash === wasmHash,
  )
    ? "GO"
    : "NO-GO";
  writeAtomic(file, report);
}
function record(label, result) {
  run.steps.push({ label, result });
  console.log(label, result?.hash ?? result?.status ?? "");
  save();
}
try {
  save();
  const context = await setup(name, record);
  const vault = await deploy(context.owner, wasm, constructorArgs(context), record);
  run.vault = vault;
  renameSync(context.file, new URL("./.local/" + vault + ".json", import.meta.url));
  record("vault", vault);
  const { scenarios } = await import("./scenarios.mjs");
  await scenarios({ ...context, vault, record });
  run.status = "PASS";
  console.log(name, run.status);
} catch (error) {
  run.status = "FAIL";
  run.error = error.message;
  if (error.receipt) record("failed transaction", error.receipt);
  throw error;
} finally {
  run.finished = new Date();
  save();
}
