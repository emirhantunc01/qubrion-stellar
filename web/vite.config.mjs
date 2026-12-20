import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const report = JSON.parse(
  readFileSync(new URL("../scripts/testnet/last-run.json", import.meta.url), "utf8"),
);
const usdcRun =
  report?.usdc?.status === "PASS"
    ? report.usdc
    : report?.lastPassing?.usdc?.status === "PASS"
      ? report.lastPassing.usdc
      : null;
const vault = usdcRun?.vault ?? "";
const recipient =
  usdcRun?.steps?.find((step) => step.label === "roles")?.result?.recipient ?? "";
if (!vault || !recipient) {
  throw new Error(
    "scripts/testnet/last-run.json is missing a completed USDC vault or roles entry.",
  );
}
export default defineConfig({
  base: "./",
  define: {
    "import.meta.env.VITE_VAULT": JSON.stringify(vault),
    "import.meta.env.VITE_RECIPIENT": JSON.stringify(recipient),
  },
  server: {
    strictPort: true,
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.local/**"] },
  },
});
