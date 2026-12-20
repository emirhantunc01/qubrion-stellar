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
    "--bypass-lock",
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

async function checkWidth(page) {
  const { actual, expected } = await page.evaluate(() => ({
    actual: document.documentElement.scrollWidth,
    expected: document.documentElement.clientWidth,
  }));
  assert.ok(
    actual <= expected,
    `horizontal overflow: viewport ${expected}px, page ${actual}px`,
  );
}

async function checkMode(page, mode) {
  await page.locator(`[data-testid="flow"][data-mode="${mode}"]`).waitFor();
}

async function checkVault(page, mode, timeout = 8000) {
  const canvas = page.locator("canvas");
  await page.waitForFunction(
    (mode) => document.querySelector("canvas")?.dataset.stage === mode,
    mode,
    { timeout },
  );
  const { door, flight, shield } = await canvas.evaluate((el) => el.dataset);
  assert.equal(Number(door), mode === "returned" ? 0 : 1);
  assert.equal(Number(shield), mode === "protected" ? 1 : 0);
  assert.equal(
    Number(flight),
    mode === "protected" ? 1 : mode === "instant" ? 1.27 : 0,
  );
}
async function checkDrag(page) {
  const canvas = page.locator("canvas");
  const bounds = await canvas.boundingBox();
  const x = bounds.x + bounds.width * 0.4,
    y = bounds.y + bounds.height * 0.5;
  const initial = Number(await canvas.getAttribute("data-yaw"));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 95, y, { steps: 4 });
  await page.mouse.up();
  assert.ok(Number(await canvas.getAttribute("data-yaw")) > initial + 0.25);
  await page.getByRole("button", { name: "Reset view" }).click();
  await page.waitForFunction(
    (yaw) => Number(document.querySelector("canvas").dataset.yaw) === yaw,
    initial,
  );
  await page.getByRole("button", { name: "Expand vault" }).click();
  await page.getByRole("button", { name: "Exit expanded view" }).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Expand vault" }).waitFor();
}

async function activatePreset(page, mode, key, value) {
  const button = page.getByTestId(`try-${mode}`);
  await button.focus();
  assert.equal(
    await button.evaluate((element) => element === document.activeElement),
    true,
  );
  await page.keyboard.press(key);
  await checkMode(page, mode);
  assert.equal(Number(await page.getByTestId("amount").inputValue()), value);
}

async function checkReducedMotion(page) {
  const flow = page.getByTestId("flow");
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await page.evaluate(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
    true,
  );
  for (const [mode, key, amount] of [
    ["instant", "Enter", 0.5],
    ["protected", "Space", 1.2],
  ]) {
    await activatePreset(page, mode, key, amount);
    const activeMotion = await flow.evaluate((element) => {
      const positional =
        /^(?:transform|translate|left|right|top|bottom|inset|offset|x|y)/i;
      return element
        .getAnimations({ subtree: true })
        .filter((animation) => {
          const effect = animation.effect;
          if (!effect) return false;
          const timing = effect.getComputedTiming();
          if (timing.iterations === Infinity) return true;
          return (
            timing.activeDuration > 5 &&
            effect
              .getKeyframes()
              .some((frame) =>
                Object.keys(frame).some((property) =>
                  positional.test(property),
                ),
              )
          );
        })
        .map(
          (animation) =>
            animation.animationName ||
            animation.transitionProperty ||
            animation.id ||
            "unnamed",
        );
    });
    assert.deepEqual(
      activeMotion,
      [],
      `${mode} must settle without positional animation under reduced motion`,
    );
    await checkVault(page, mode, 500);
    await checkWidth(page);
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
}

async function checkFlow(page, viewport, amount) {
  await checkMode(page, "idle");
  await checkVault(page, "idle");

  await page.locator(".examples summary").click();
  for (const [mode, key, value] of [
    ["instant", "Enter", 0.5],
    ["protected", "Space", 1.2],
  ]) {
    await activatePreset(page, mode, key, value);
    await checkVault(page, mode);
    await checkWidth(page);
    await page.screenshot({
      path: join(directory, `${viewport.width}-owner-${mode}.png`),
      fullPage: true,
    });
  }
  for (const invalid of ["99", "0"]) {
    await amount.fill(invalid);
    await checkMode(page, "invalid");
  }
  await amount.fill("");
  await checkMode(page, "idle");
  await checkVault(page, "idle");

  if (viewport.width === 390) {
    await checkReducedMotion(page);
    await amount.fill("");
    await checkMode(page, "idle");
    await checkVault(page, "idle");
  }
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
      await checkVault(page, "protected");
      await page.screenshot({
        path: join(directory, viewport.width + "-wallet.png"),
      });
      if (viewport.width === 1440) await checkDrag(page);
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
      if (!process.argv.includes("--before"))
        await checkFlow(page, viewport, amount);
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
      const demo = page.getByTestId("practice");
      if (await demo.count()) {
        await demo.click();
        await checkMode(page, "protected");
        await checkVault(page, "protected");
        await demo.click();
        await checkMode(page, "returned");
        await checkVault(page, "returned");
        assert.match(
          await page.getByRole("status").innerText(),
          /recipient got 0 USDC/,
        );
        await checkWidth(page);
        await page.screenshot({
          path: join(directory, viewport.width + "-guardian-returned.png"),
          fullPage: true,
        });
        await demo.click();
        await checkMode(page, "protected");
        await checkVault(page, "protected");
      }
    }
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: join(directory, `${viewport.width}-${role}.png`),
      fullPage: true,
    });

    await checkWidth(page);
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
  browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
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
  console.log(`Saved screenshots to ${directory}`);
} finally {
  await browser?.close();
  preview.kill();
}
