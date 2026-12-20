import { chromium, devices } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const url = process.argv[2] || "https://qubrion-stellar.vercel.app/";

const dir = "target/ui/mobile";
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  for (const name of ["iPhone 13", "Pixel 7"]) {
    const ctx = await browser.newContext({
      ...devices[name],
      defaultBrowserType: "chromium",
    });
    try {
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await ctx.route("**/*", (route) => {
        if (route.request().postData()?.includes("sendTransaction")) {
          errors.push("Unexpected transaction");
          return route.abort();
        }
        return route.continue();
      });
      page.setDefaultTimeout(15000);
      const canvas = page.locator("canvas");
      const at = async (stage) =>
        page.locator('canvas[data-stage="' + stage + '"]').waitFor();
      const id = (x) => page.getByTestId(x);
      const snap = async (label) => {
        assert.ok(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await page.screenshot({
          path: dir + "/" + name + "-" + label + ".png",
          scale: "css",
        });
      };
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await at("protected");
      assert.equal(await canvas.getAttribute("data-shield"), "1.000");
      await snap("open");
      const initial = await canvas.getAttribute("data-yaw");
      const box = await canvas.boundingBox();
      const session = await ctx.newCDPSession(page);
      const touch = (type, x) =>
        session.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: x ? [{ x, y: box.y + box.height / 2 }] : [],
        });
      await touch("touchStart", 82);
      for (let x = 100; x <= 220; x += 20) await touch("touchMove", x);
      await touch("touchEnd");
      assert.ok(
        Number(await canvas.getAttribute("data-yaw")) > Number(initial) + 0.6,
      );

      await page.getByLabel("Reset view", { exact: true }).tap();
      await page.waitForFunction(
        (v) => document.querySelector("canvas").dataset.yaw === v,
        initial,
      );
      await page.getByLabel("Expand vault").tap();
      await snap("expanded");
      await page.getByLabel("Exit expanded view").tap();
      await canvas.tap();
      await at("opening");
      await at("protected");
      await id("amount").fill("0.5");
      await at("instant");
      assert.equal(await canvas.getAttribute("data-flight"), "1.270");
      await id("amount").fill("1.20");
      await at("protected");
      await id("connect-main").tap();
      {
        await snap("chooser");
        const popup = page.waitForEvent("popup");
        await id("albedo").tap();
        const win = await popup;
        await win.waitForURL("https://albedo.link/**", {
          waitUntil: "domcontentloaded",
        });
        await win
          .getByText(/requested your Stellar account public key/i)
          .waitFor();
        console.log(
          name,
          await win.title(),
          (await win.locator("body").innerText()).slice(0, 140),
        );
        await win.screenshot({
          path: dir + "/" + name + "-albedo.png",
          scale: "css",
        });
        await win.close();
        await id("connect").waitFor();
        await page.waitForFunction(
          () => !document.querySelector("[data-testid=connect]").disabled,
        );
        if (await page.locator("dialog[open]").count())
          await page.getByLabel("Close wallet options").tap();
      }
      await page.getByRole("link", { name: "Guardian" }).tap();
      await id("practice").tap();
      await at("protected");
      await id("practice").tap();
      await at("returning");
      await at("returned");
      assert.equal(await canvas.getAttribute("data-door"), "0.000");
      assert.equal(await canvas.getAttribute("data-shield"), "0.000");
      const closed = await canvas.boundingBox();
      assert.ok(
        closed.y >= 0 && closed.y + closed.height <= page.viewportSize().height,
      );
      await snap("stop");
      assert.deepEqual(errors, []);
      console.log(name, "PASS", url);
    } finally {
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
