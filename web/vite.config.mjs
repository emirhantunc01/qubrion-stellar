import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const { usdc } = JSON.parse(readFileSync(new URL("../scripts/testnet/last-run.json", import.meta.url)));
export default defineConfig({
  base: "./",
  define: {
    "import.meta.env.VITE_VAULT": JSON.stringify(usdc.vault),
    "import.meta.env.VITE_RECIPIENT": JSON.stringify(
      usdc.steps.find((step) => step.label === "roles").result.recipient,
    ),
  },
  server: {
    strictPort: true,
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.local/**"] },
  },
});
