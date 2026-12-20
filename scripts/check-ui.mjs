import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
const origin = "http://127.0.0.1:4176";
const directory = join(
  root,
  "target",
  process.argv.includes("--before") ? "ui-before" : "ui",
);
const sizes = [
  { width: 1440, height: 960 },
  { width: 720, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 800 },
];
const preview = spawn(
  process.execPath,
  [
    join(root, "node_modules/vite/bin/vite.js"),
    "preview",
    "web",
    "--host",
    "127.0.0.1",
    "--port",
    "4176",
    "--strictPort",
  ],
  { cwd: root, stdio: ["ignore", "ignore", "pipe"], windowsHide: true },
);
let previewError = "";
preview.stderr.setEncoding("utf8").on("data", (chunk) => {
  previewError += chunk;
});

async function waitForPreview() {
  for (let attempt = 0; attempt < 40; attempt++) {
    assert.equal(
      preview.exitCode,
      null,
      `Vite preview stopped: ${previewError}`,
    );
    try {
      if ((await fetch(origin, { signal: AbortSignal.timeout(1_000) })).ok)
        return;
    } catch {
      // The listener may still be starting.
    }
    await delay(250);
  }
  throw new Error(`Vite preview did not respond at ${origin}`);
}

async function checkRole(browser, viewport, role) {
  const context = await browser.newContext({ viewport });
  const errors = [];
  const blocked = [];
  await context.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      let payload;
      try {
        payload = request.postDataJSON();
      } catch {
        // Static frontend requests may use a different content type.
      }
      const methods = (Array.isArray(payload) ? payload : [payload]).map(
        (item) => item?.method,
      );
      if (methods.includes("sendTransaction")) {
        blocked.push(request.url());
        await route.abort("blockedbyclient");
        return;
      }
    }
    await route.continue();
  });
  try {
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${origin}/#/${role === "guardian" ? "guardian" : ""}`);
    const activeRole = page.getByRole("link", {
      name: role === "owner" ? /^wallet$/i : /^guardian$/i,
    });
    await activeRole.waitFor();
    const current = await activeRole.getAttribute("aria-current");
    assert.ok(current && current !== "false", `${role} route must be selected`);
    const connect = page.getByTestId("connect");
    await connect.waitFor();
    assert.equal(
      await connect.isEnabled(),
      true,
      "wallet connect must be available",
    );

    if (role === "owner") {
      await page
        .getByTestId("available")
        .filter({ hasText: /\d+\.\d{2}/ })
        .waitFor();
      const recipient = page.getByTestId("recipient");
      assert.match(await recipient.inputValue(), /^G[A-Z2-7]{55}$/);
      const connectMain = page.getByTestId("connect-main");
      await connectMain.waitFor();
      assert.equal(
        await connectMain.isEnabled(),
        true,
        "wallet connect must be available from the send sheet",
      );
      const send = page.getByTestId("send");
      const confirm = page.getByTestId("confirm");
      const amount = page.getByTestId("amount");
      for (const [value, label] of [
        ["0.5", /instant transfer/i],
        ["1.2", /protected transfer/i],
      ]) {
        await amount.fill(value);
        await page.getByTestId("preview").filter({ hasText: label }).waitFor();
        assert.equal(
          await send.count(),
          0,
          "disconnected owner must not be able to start a review",
        );
        assert.equal(
          await confirm.count(),
          0,
          "disconnected owner must not be able to confirm a transfer",
        );
      }
      await amount.fill("");
    } else {
      await page
        .getByRole("heading", { name: "Transfer alerts", exact: false })
        .waitFor();
      assert.equal(
        await page.getByTestId("send").count(),
        0,
        "guardian must not have an owner send action",
      );
      for (const stop of await page.getByTestId("stop").all())
        assert.equal(await stop.isDisabled(), true);
    }
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: join(directory, `${viewport.width}-${role}.png`),
      fullPage: true,
    });

    const { actual, expected } = await page.evaluate(() => ({
      actual: document.documentElement.scrollWidth,
      expected: document.documentElement.clientWidth,
    }));
    assert.ok(
      actual <= expected,
      `horizontal overflow: viewport ${expected}px, page ${actual}px`,
    );
    assert.deepEqual(errors, [], "unexpected uncaught page errors");
    assert.deepEqual(
      blocked,
      [],
      "read-only QA must not attempt to submit a transaction",
    );
    console.log(`${viewport.width}×${viewport.height} ${role} PASS`);
  } finally {
    await context.close();
  }
}

let browser;
try {
  await mkdir(directory, { recursive: true });
  await waitForPreview();
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const failures = [];
  for (const viewport of sizes) {
    const outcomes = await Promise.allSettled(
      ["owner", "guardian"].map((role) => checkRole(browser, viewport, role)),
    );
    outcomes.forEach((outcome, index) => {
      if (outcome.status === "rejected") {
        failures.push(
          new Error(
            `${viewport.width}px ${index ? "guardian" : "owner"}: ${outcome.reason.message}`,
          ),
        );
      }
    });
  }
  if (failures.length)
    throw new AggregateError(failures, "Wallet UI QA failed");
  console.log(`Saved eight screenshots to ${directory}`);
} finally {
  await browser?.close();
  preview.kill();
}
