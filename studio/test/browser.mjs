// Each flow runs against a new in-memory registry and an isolated Chrome context.
// The user's existing workspaces and the Android project are never touched.
import { chromium } from "playwright-core";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, sep } from "node:path";
import assert from "node:assert/strict";
import { startStudio } from "../server.mjs";
import { DAY, day } from "../public/domain.mjs";
const out = process.env.STUDIO_TEST_OUTPUT
  ? resolve(process.env.STUDIO_TEST_OUTPUT) + sep
  : fileURLToPath(new URL("../../output/playwright/", import.meta.url));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [],
  urls = [],
  ran = [];
const get = (p, k) => p.locator('[data-act="' + k + '"]');
const btn = (p, k) => p.getByRole("button", { name: k, exact: true });
const click = async (p, k) => get(p, k).first().click();
const show = async (loc) => loc.first().waitFor({ state: "visible" });
const visibleText = (p, k) => show(p.getByText(k, { exact: true }));
const shot = async (p, n) => {
  if (!n.startsWith("debug-") && n !== "loading")
    await p.locator("#toast").waitFor({ state: "hidden", timeout: 4800 });
  await p.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await p.screenshot({
    path: out + n + ".png",
    animations: "disabled",
  });
};
const form = (p) => p.locator("#modalform");
const submit = async (p, fail = false) => {
  await p.locator("#modalform button[type=submit]").click();
  if (fail) return show(p.locator("#formError"));
  await p.locator("dialog").waitFor({ state: "hidden" });
};
const fill = (p, k, v) => p.locator('dialog [name="' + k + '"]').fill(v);
const select = (p, k, v) => p.locator('dialog [name="' + k + '"]').selectOption(v);
const nav = (p, id) =>
  p
    .locator('[data-act=page][data-id="' + id + '"]')
    .first()
    .click();
const tab = (p, id) => p.locator('[data-act=tab][data-id="' + id + '"]').click();
const person = (p, n) => get(p, "person").filter({ hasText: n }).click();
const noOverflow = async (p) => {
  const bad = await p.evaluate(() =>
    [
      ...document.querySelectorAll(
        "body,#app,.main,.scroll,.modalbody,.shell,.personal,.people,.content,.panel,.segments,.memory,.menuitem,.queueentry,.steps,.stagebox,.profile,.person,.prefs,.seatrow,.thread-head,.thread,.compose,.compose-top,.compose-foot,.bubble-row,.glance,.inspector,.filters,.flow-row,.flow-tools,.flow-state,.flow-demo,.demo-result,.flow-stats,.flow-tabs",
      ),
    ]
      .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 2)
      .map((e) => e.className + " " + e.clientWidth + "/" + e.scrollWidth),
  );
  assert.deepEqual(bad, [], "clipping at " + p.viewportSize().width + " " + bad.join("; "));
};
async function run(name, width, height, flow) {
  if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) return;
  const srv = await startStudio({ adminPort: 0, clientPort: 0, dir: null });
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  context.setDefaultTimeout(4200);
  const [client, admin] = ["client", "admin"].map((k) => "http://127.0.0.1:" + srv.ports[k] + "/");
  const pages = [];
  context.on("page", (p) => {
    pages.push(p);
    p.on("pageerror", (e) => errors.push(name + " " + e.message));
    p.on("request", (r) => {
      if (!r.url().startsWith(client) && !r.url().startsWith(admin) && !r.url().startsWith("data:"))
        urls.push("unexpected external request");
      if (r.url().startsWith(client) && r.method() === "POST") {
        const payload = r.postDataJSON();
        if (Object.keys(payload).some((k) => !["login", "device", "password", "demo"].includes(k)))
          urls.push("unexpected payload from client");
      }
    });
  });
  const p = await context.newPage();
  try {
    await p.goto(client);
    await show(p.locator(".directory"));
    await noOverflow(p);
    await flow(p, context, admin, client);
    console.log("PASS " + name);
    ran.push(name);
  } catch (e) {
    console.error("FAIL " + name + " " + e.message.slice(0, 700));
    for (const [i, t] of pages.entries())
      if (!t.isClosed()) {
        await shot(t, "debug-" + name + i);
        const reason = await t
          .locator("#formError:visible,#toast:visible,.notice.warn:visible")
          .allTextContents();
        if (reason.length) console.error(reason.join(" "));
      }
    errors.push(name + " " + e.message.slice(0, 600));
  } finally {
    await context.close();
    await srv.close();
  }
}
const rowFor = (p, name) => p.locator(".flow-row").filter({ hasText: name });
const autoMode = async (p, name) => {
  await click(rowFor(p, name), "flowMode");
  await select(p, "mode", "auto");
  await submit(p);
};
const localEntry = async (p, name, text, source = "peer") => {
  await click(rowFor(p, name), "flowEntry");
  assert((await p.locator("#dialogTitle").innerText()).includes(name));
  await select(p, "from", source);
  await fill(p, "text", text);
  await p.locator("[name=authorized]").check();
  await submit(p);
};
const progressStat = (p, id) => p.locator('[data-act="flowFilter"][data-id="' + id + '"]').first();
const flows = [
  run("draft-backfill", 1280, 800, async (p) => {
    const editor = p.locator("#editor");
    const draft = "这是还未发出的手写样例。";
    await person(p, "林夏");
    await editor.fill(draft);
    await click(p, "saveDraft");
    await visibleText(p, "已保存 · 未发送");
    await nav(p, "people");
    await tab(p, "chat");
    await click(p, "import");
    await fill(p, "history", "2025-01-01 10:10|本人|更早的历史消息");
    await p.locator("[name=authorized]").check();
    await submit(p);
    await visibleText(p, "更早的历史消息");
    await p.reload();
    await show(p.locator(".thread-name").getByText("林夏"));
    assert.equal(await editor.inputValue(), draft);
    await visibleText(p, "已保存 · 未发送");
  }),
  run("message-center", 1440, 900, async (p, ctx, admin, client) => {
    await p.goto(client + "#messages");
    await show(p.locator(".flow-row"));
    assert.equal(await p.locator(".flow-demo").count(), 0);
    await noOverflow(p);
    await shot(p, "message-center");
    const all = await p.locator(".flow-row").count();
    assert.equal(all, 8);
    const stats = () => p.locator(".flow-stats strong").allTextContents();
    assert.deepEqual(await stats(), ["8", "0", "0", "1"]);
    await progressStat(p, "manual").click();
    assert.equal(await p.locator(".flow-row").count(), 1);
    await show(rowFor(p, "周远"));
    await progressStat(p, "waiting").click();
    await visibleText(p, "没有符合条件的会话");
    await btn(p, "查看全部会话").click();
    await click(p, "practice");
    await show(p.locator(".demo-result.waiting"));
    assert.match(await p.locator("[data-wait-until]").first().innerText(), /[1-3] 秒/);
    assert.deepEqual(await stats(), ["3", "2", "0", "1"]);
    await noOverflow(p);
    await shot(p, "practice-pending");
    const cards = p.locator(".flow-demo");
    await p.locator(".demo-result.ready").nth(1).waitFor({ timeout: 7500 });
    assert.deepEqual(await stats(), ["3", "0", "2", "1"]);
    assert.equal(await cards.count(), 3);
    assert.equal(await cards.first().locator(".demo-lines p").count(), 2);
    const texts = await p.locator(".demo-result").allTextContents();
    assert(texts[0].includes("胶片") && !texts[0].includes("读书会"));
    assert(texts[1].includes("读书会") && !texts[1].includes("胶片"));
    assert(texts[2].includes("见面") && !texts[2].includes("草稿"));
    await shot(p, "practice-ready");
    await progressStat(p, "ready").click();
    assert.equal(await cards.count(), 2);
    await progressStat(p, "all").click();
    await p.setViewportSize({ width: 390, height: 844 });
    await shot(p, "mobile-practice");
    await noOverflow(p);
    await btn(p, "再来一次").click();
    await show(p.locator(".demo-result.waiting"));
    await click(p, "practiceTake");
    assert.deepEqual(await stats(), ["3", "1", "0", "2"]);
    await p.locator(".demo-result.ready").waitFor({ timeout: 7500 });
    assert.deepEqual(await stats(), ["3", "0", "1", "2"]);
    assert((await cards.first().innerText()).includes("已由本人接管"));
    await btn(p, "退出演练").click();
    assert.equal(await p.locator(".flow-row").count(), all);
    assert.equal(await p.getByText("小雨").count(), 0);
    await shot(p, "mobile-message-center");
    for (const width of [320, 375, 760, 805, 850, 950, 980, 1024, 1280]) {
      await p.setViewportSize({ width, height: 800 });
      await noOverflow(p);
    }
    await p.reload();
    await show(p.locator(".directory"));
    await nav(p, "people");
    assert.equal(await get(p, "person").count(), all);
    assert.equal(await p.getByText("小雨").count(), 0);
  }),
  run("local-inbox", 1280, 800, async (p) => {
    await nav(p, "queue");
    await autoMode(p, "林夏");
    await autoMode(p, "许知安");
    await localEntry(p, "林夏", "这里有一片湖");
    await localEntry(p, "许知安", "我刚从书店回来");
    await localEntry(p, "林夏", "还看到两只白鹭");
    const a = rowFor(p, "林夏"),
      b = rowFor(p, "许知安");
    assert.equal(await a.getAttribute("data-flow"), "waiting");
    assert.equal(await b.getAttribute("data-flow"), "waiting");
    assert((await a.innerText()).includes("2 条来信"));
    await click(b, "flowTake");
    await visibleText(p, "人工接管 · 许知安");
    await a.locator("text=已有草稿").waitFor({ timeout: 7500 });
    assert.equal(await b.getAttribute("data-flow"), "waiting");
    await submit(p);
    assert.equal(await b.getAttribute("data-flow"), "manual");
    assert((await b.innerText()).includes("本人接管中"));
    assert((await a.innerText()).includes("2 条来信"));
    await noOverflow(p);
    await shot(p, "queue-merged");
    await btn(a, "查看草稿").click();
    assert((await p.locator("#editor").inputValue()).trim());
    assert(!(await p.locator(".timeline").innerText()).includes("我刚从书店回来"));
    await nav(p, "queue");
    await localEntry(p, "林夏", "本人已回复的样本", "me");
    assert((await a.innerText()).includes("已回应"));
    await btn(a, "打开对话").click();
    assert.equal(await p.locator("#editor").count(), 0);
    await visibleText(p, "本人接管中");
  }),
  run("draft-guard", 1280, 800, async (p) => {
    await nav(p, "queue");
    await autoMode(p, "林夏");
    const a = rowFor(p, "林夏");
    await localEntry(p, "林夏", "今天天气很舒服");
    await btn(a, "打开对话").click();
    const editor = p.locator("#editor");
    await editor.fill("本人正在写的内容");
    const initialEditor = await editor.elementHandle();
    await p.locator(".thread-status").filter({ hasText: "已有手写内容" }).waitFor({ timeout: 7500 });
    assert.equal(await editor.inputValue(), "本人正在写的内容");
    assert(await initialEditor.evaluate((el) => el.isConnected));
    assert(await editor.evaluate((el) => document.activeElement === el));
    await nav(p, "queue");
    assert.equal(await a.getAttribute("data-flow"), "manual");
    await btn(a, "打开对话").click();
    await click(p, "saveDraft");
    await visibleText(p, "已保存 · 未发送");
    await nav(p, "queue");
    await localEntry(p, "林夏", "第二轮虚构消息");
    await p.locator("#space").selectOption({ index: 1 });
    await show(p.locator(".pname").filter({ hasText: "江禾" }));
    await p.locator("#space").selectOption({ index: 0 });
    await show(p.locator(".pname").filter({ hasText: "林夏" }));
    await nav(p, "queue");
    assert.equal(await a.getAttribute("data-flow"), "manual");
    assert((await a.innerText()).includes("上次会话"));
    await localEntry(p, "林夏", "第三轮虚构消息");
    await p.reload();
    await show(p.locator(".directory"));
    await nav(p, "queue");
    assert.equal(await a.getAttribute("data-flow"), "manual");
    assert((await a.innerText()).includes("上次会话"));
    await localEntry(p, "林夏", "第四轮虚构消息");
    await click(p, "pause");
    await visibleText(p, "恢复助手");
    assert(await get(p, "practice").isDisabled());
    await click(p, "pause");
    await visibleText(p, "暂停助手");
    assert.equal(await a.getAttribute("data-flow"), "manual");
    await localEntry(p, "林夏", "晚安～");
    assert((await a.innerText()).includes("对话已结束"));
  }),
  run("draft-typing", 1280, 800, async (p) => {
    await nav(p, "queue");
    await autoMode(p, "林夏");
    await localEntry(p, "林夏", "只有林夏的来信");
    await btn(rowFor(p, "许知安"), "打开对话").click();
    const editor = p.locator("#editor");
    await editor.fill("给许知安的手写回复");
    await editor.evaluate((el) => el.setSelectionRange(3, 5));
    const original = await editor.elementHandle();
    await p
      .locator(".person")
      .filter({ hasText: "林夏" })
      .locator(".preview-flag")
      .waitFor({ timeout: 7500 });
    assert(
      await original.evaluate(
        (el) =>
          el.isConnected && el === document.activeElement && el.selectionStart === 3 && el.selectionEnd === 5,
      ),
    );
    assert.equal(await editor.inputValue(), "给许知安的手写回复");
    await person(p, "林夏");
    assert(!(await editor.inputValue()).includes("许知安"));
    await person(p, "许知安");
    assert.equal(await editor.inputValue(), "给许知安的手写回复");
  }),
  run("draft-windows", 1280, 800, async (p, ctx, admin, client) => {
    await nav(p, "queue");
    await autoMode(p, "林夏");
    await localEntry(p, "林夏", "仅第一窗口可以处理");
    const b = await ctx.newPage();
    await b.goto(client);
    await show(b.locator(".directory"));
    await nav(b, "queue");
    const other = rowFor(b, "林夏");
    assert.equal(await other.getAttribute("data-flow"), "manual");
    await click(other, "flowTake");
    await submit(b);
    await p.bringToFront();
    await p.locator("#toast").filter({ hasText: "另一窗口更新" }).waitFor({ timeout: 7500 });
    assert.equal(await p.locator('[data-flow="ready"]').count(), 0);
    await p.reload();
    await show(p.locator(".directory"));
    await nav(p, "queue");
    assert((await rowFor(p, "林夏").innerText()).includes("本人接管中"));
    assert.equal(await p.locator('[data-flow="ready"]').count(), 0);
  }),
  run("draft-assignment", 1280, 800, async (p, ctx, admin) => {
    const a = await ctx.newPage();
    await a.goto(admin);
    await show(a.locator("tbody"));
    await nav(a, "seats");
    await click(a, "seat");
    await click(a, "swap");
    await nav(p, "queue");
    await autoMode(p, "林夏");
    await localEntry(p, "林夏", "更换资源前录入的消息");
    await submit(a);
    await p.bringToFront();
    const row = rowFor(p, "林夏");
    await row.getByText(/上次会话/).waitFor({ timeout: 7500 });
    assert((await row.innerText()).includes("更换资源前录入的消息"));
    assert.equal(await p.locator(".flow-row").count(), 8);
    assert.equal(await row.getAttribute("data-flow"), "manual");
    assert.equal(await p.locator('[data-flow="ready"]').count(), 0);
    assert(await get(p, "practice").isEnabled());
    await localEntry(p, "林夏", "更换资源后录入的消息");
    await row.locator("text=已有草稿").waitFor({ timeout: 7500 });
    assert(!(await row.innerText()).includes("合并了"));
    assert(!(await a.locator("body").innerText()).includes("更换资源"));
  }),
  run("draft-recheck", 1280, 800, async (p) => {
    await nav(p, "queue");
    await autoMode(p, "林夏");
    await localEntry(p, "林夏", "只在本地处理");
    const a = rowFor(p, "林夏");
    assert.equal(await a.getAttribute("data-flow"), "waiting");
    await p.route("**/api/status", (r) => r.abort());
    await p.locator(".main>.notice").waitFor({ timeout: 7500 });
    assert(await get(p, "practice").isDisabled());
    await p.unroute("**/api/status");
    await nav(p, "account");
    await click(p, "refresh");
    await visibleText(p, "授权状态已更新");
    await nav(p, "queue");
    assert.equal(await a.getAttribute("data-flow"), "manual");
    assert((await a.innerText()).includes("上次会话"));
    assert.equal(await p.locator('[data-flow="ready"]').count(), 0);
  }),
  run("conversations", 1440, 900, async (p) => {
    const editor = p.locator("#editor");
    const timeline = p.locator(".timeline");
    const bottomGap = (el) => el.scrollHeight - el.scrollTop - el.clientHeight;
    const add = async (t) => {
      await click(p, "entry");
      await fill(p, "text", t);
      await p.locator('[name="authorized"]').check();
      await submit(p);
    };
    await show(timeline);
    assert(Math.abs(await timeline.evaluate(bottomGap)) < 2);
    await shot(p, "recent-1440");
    await p.setViewportSize({ width: 1280, height: 800 });
    await shot(p, "recent-1280");
    await noOverflow(p);
    assert(await p.locator(".sidebar").evaluate((el) => el.scrollHeight <= el.clientHeight));
    assert(Math.abs(await timeline.evaluate(bottomGap)) < 2);
    await timeline.evaluate((el) => (el.scrollTop = 177));
    await click(p, "toggleProfile");
    assert.equal(await p.locator(".inspector:visible").count(), 0);
    assert((await timeline.evaluate(bottomGap)) > 30);
    await click(p, "toggleProfile");
    await person(p, "林夏");
    await editor.fill("林夏的临时草稿");
    await person(p, "许知安");
    assert.equal(await editor.inputValue(), "");
    assert(!(await p.locator(".inspector").innerText()).includes("摄影展"));
    await editor.fill("许知安的专属草稿");
    await click(p, "saveDraft");
    await visibleText(p, "草稿已保存到此浏览器，未发送。");
    await person(p, "林夏");
    assert.equal(await editor.inputValue(), "林夏的临时草稿");
    await click(p, "saveDraft");
    await visibleText(p, "已保存 · 未发送");
    await p.reload();
    assert.equal(await editor.inputValue(), "林夏的临时草稿");
    await click(p, "generate");
    await visibleText(p, "替换这份草稿？");
    await p.keyboard.press("Escape");
    assert.equal(await editor.inputValue(), "林夏的临时草稿");
    await person(p, "许知安");
    assert.equal(await editor.inputValue(), "许知安的专属草稿");
    await add("临时对话样本·阅读");
    assert.equal(await editor.inputValue(), "");
    assert((await get(p, "person").first().innerText()).includes("许知安"));
    await click(p, "generate");
    await show(get(p, "feedback"));
    assert((await editor.inputValue()).length > 0);
    await add("今天改看了小说");
    assert.equal(await editor.inputValue(), "");
    await person(p, "林夏");
    assert.equal(await editor.inputValue(), "林夏的临时草稿");
    assert(!(await timeline.innerText()).includes("临时对话样本"));
    await click(p, "take");
    await submit(p);
    assert.equal(await editor.count(), 0);
    await p.mouse.move(0, 0);
    await shot(p, "recent-takeover");
    await person(p, "许知安");
    await add("一条隐私测试文本");
    assert((await get(p, "person").first().innerText()).includes("已隐藏消息内容"));
    assert(await get(p, "generate").isDisabled());
    await p.locator("#space").selectOption({ index: 1 });
    await show(p.locator(".thread-name").getByText("江禾"));
    assert(!(await p.locator(".conversation").innerText()).includes("临时对话样本"));
    assert.equal(await editor.inputValue(), "");
    await p.locator("#space").selectOption({ index: 2 });
    await show(p.locator(".main>.notice"));
    assert(await get(p, "generate").isDisabled());
    assert.equal(await editor.count(), 0);
  }),
  run("guide", 1440, 900, async (p) => {
    await nav(p, "setup");
    await noOverflow(p);
    await shot(p, "guide");
    await p.locator("#setupContact").selectOption({ label: "许知安" });
    await click(p, "profile");
    assert.equal(await p.locator('dialog input[name="name"]').inputValue(), "许知安");
    await p.keyboard.press("Escape");
    await click(p, "entry");
    await fill(p, "text", "引导页的本地测试样本");
    await p.locator('[name="authorized"]').check();
    await submit(p);
    await click(p, "openChat");
    assert.match(await p.locator(".thread-name").innerText(), /许知安/);
    assert.equal(await p.locator(".line-message:last-child p").innerText(), "引导页的本地测试样本");
    await person(p, "林夏");
    assert(!(await p.locator(".timeline").innerText()).includes("引导页的本地测试样本"));
    await p.setViewportSize({ width: 390, height: 844 });
    await click(p, "toggleNav");
    await nav(p, "setup");
    await noOverflow(p);
  }),
  run("small-chat", 390, 844, async (p) => {
    await shot(p, "mobile-recent");
    await person(p, "林夏");
    await shot(p, "mobile-chat");
    await noOverflow(p);
    await click(p, "generate");
    await show(get(p, "feedback"));
    await noOverflow(p);
    await p.setViewportSize({ width: 320, height: 640 });
    await noOverflow(p);
    await click(p, "addressView");
    await show(p.locator(".stagebox"));
    await noOverflow(p);
    await click(p, "openChat");
    await show(p.locator(".timeline"));
    await click(p, "directory");
    await click(p, "personNew");
    await fill(p, "name", "还没聊过天的联系人");
    await submit(p);
    await show(p.locator(".pname"));
    await click(p, "directory");
    assert.equal(await get(p, "person").count(), 9);
    await click(p, "toggleNav");
    await nav(p, "recent");
    assert.equal(await get(p, "person").count(), 8);
  }),
  run("feedback", 1280, 800, async (p) => {
    await nav(p, "people");
    await click(p, "use");
    await show(p.locator("#editor"));
    await click(p, "feedback");
    await submit(p);
    await click(p, "feedback");
    await select(p, "feedback", "quiet");
    await select(p, "scope", "person");
    await submit(p);
    await visibleText(p, "少问少表情");
    await person(p, "周远");
    await visibleText(p, "跟随模板");
    await person(p, "林夏");
    await tab(p, "draft");
    await click(p, "feedback");
    await select(p, "scope", "global");
    await submit(p);
    await nav(p, "style");
    assert.equal(await p.locator("[name=length]").inputValue(), "25");
    await p.locator("[name=phrase]").fill("仅限本名额的语气");
    await p.locator("#styleForm button").click();
    await visibleText(p, "新版本已保存");
    await click(p, "copyStyle");
    await submit(p);
    await p.locator("#space").selectOption({ index: 1 });
    await nav(p, "people");
    await person(p, "江禾");
    await nav(p, "style");
    assert.equal(await p.locator("[name=length]").inputValue(), "25");
    assert.equal(await p.locator("[name=phrase]").inputValue(), "");
    await nav(p, "people");
    await tab(p, "chat");
    await click(p, "excludeMsg");
    await visibleText(p, "恢复参与");
  }),
  run("calendar", 1280, 800, async (p) => {
    await nav(p, "calendar");
    await visibleText(p, "七日安排");
    await shot(p, "calendar");
    await noOverflow(p);
    await p.locator(".datecell").first().click();
    await p.locator(".agenda").first().click();
    await visibleText(p, "来源依据");
    await p.keyboard.press("Escape");
    await person(p, "林夏");
    await click(p, "profile");
    await p.locator("input[name=calendar]").check();
    await submit(p);
    await tab(p, "chat");
    await click(p, "entry");
    await fill(p, "text", "我明天看一场舞台剧");
    await p.locator("[name=authorized]").check();
    await submit(p);
    await nav(p, "calendar");
    await p.locator(".agenda").filter({ hasText: "舞台剧" }).click();
    await visibleText(p, "来源依据");
    await show(p.locator("dialog").getByText(/原话时间/));
    await click(p, "memEdit");
    await p.locator("[name=confirm]").check();
    await fill(p, "tags", "舞台剧");
    await p.locator("[name=allow]").check();
    await submit(p);
    await click(p, "memory");
    await visibleText(p, "还没到约定日期");
    await p.keyboard.press("Escape");
    await nav(p, "calendar");
    await p.setViewportSize({ width: 390, height: 844 });
    await noOverflow(p);
  }),
  run("desktop", 1440, 900, async (p, ctx, admin) => {
    await nav(p, "people");
    await shot(p, "contacts-1440");
    await p.keyboard.press("Tab");
    assert(await p.locator(":focus-visible").count());
    assert.equal(
      await p
        .locator(".menuitem")
        .first()
        .evaluate((e) => getComputedStyle(e).transitionDuration),
      "0s",
    );
    await click(p, "stageInfo");
    await visibleText(p, "熟悉程度的依据");
    await p.keyboard.press("Escape");
    await click(p, "rules");
    await visibleText(p, "本轮提及判断");
    await shot(p, "rules");
    await p.keyboard.press("Escape");
    await click(p, "use");
    await show(p.locator("#editor"));
    await shot(p, "draft");
    assert((await p.locator("#editor").inputValue()).includes("摄影展"));
    await p.locator("#editor").fill("一份虚构草稿 🪴");
    await click(p, "saveDraft");
    await visibleText(p, "草稿已保存到此浏览器，未发送。");
    await person(p, "周远");
    await tab(p, "draft");
    await visibleText(p, "本轮需要本人处理");
    assert(await get(p, "generate").isDisabled());
    await person(p, "林夏");
    await tab(p, "draft");
    assert.equal(await p.locator("#editor").inputValue(), "一份虚构草稿 🪴");
    await click(p, "mentioned");
    await submit(p);
    assert.equal(await get(p, "use").count(), 0);
    await tab(p, "overview");
    await click(p, "take");
    await submit(p);
    await visibleText(p, "本人接管");
    await click(p, "take");
    await submit(p);
    await visibleText(p, "人工接管");
    await p.locator("#search").fill("不存在的人");
    await visibleText(p, "没有匹配的联系人");
    await shot(p, "empty");
    await click(p, "resetSearch");
    await nav(p, "queue");
    await p.locator("[data-act=flowTab][data-id=todos]").click();
    await show(p.locator(".queueentry"));
    await noOverflow(p);
    await shot(p, "queue");
    await click(p, "openTodo");
    await visibleText(p, "本轮来信");
    await nav(p, "account");
    await show(p.locator(".seatrow"));
    await shot(p, "seats");
    await click(p, "switch");
    await show(p.locator(".person"));
    assert((await p.locator(".pname").innerText()).includes("江禾"));
    await p.locator("#space").selectOption({ index: 2 });
    await show(p.locator(".main>.notice"));
    await nav(p, "people");
    await shot(p, "expired");
    assert.equal(await get(p, "use").count(), 0);
    await tab(p, "draft");
    assert(await get(p, "generate").isDisabled());
  }),
  run("memories", 1280, 800, async (p) => {
    await nav(p, "people");
    await shot(p, "contacts-1280");
    await click(p, "toggleMemSearch");
    await p.locator("#memSearch").fill("摄影展");
    assert.equal(await get(p, "memory").count(), 1);
    await click(p, "toggleMemSearch");
    await click(p, "memNew");
    await fill(p, "interval", "3");
    await fill(p, "text", "本地测试记录，勿外传");
    await fill(p, "key", "读书");
    await fill(p, "tags", "咖啡");
    await p.locator("[name=allow]").check();
    await submit(p);
    await visibleText(p, "本地测试记录，勿外传");
    await p.reload();
    await nav(p, "people");
    await visibleText(p, "本地测试记录，勿外传");
    await click(p, "memNew");
    await fill(p, "text", "另一条冲突的记录");
    await fill(p, "key", "读书");
    await submit(p);
    assert.equal(await p.locator(".memory").filter({ hasText: "有冲突" }).count(), 2);
    await click(p, "memory");
    await show(p.locator("dialog .notice.warn"));
    await click(p, "memArchive");
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.equal(await p.locator(".memory").filter({ hasText: "有冲突" }).count(), 0);
    await p.locator(".memory").filter({ hasText: "本地测试记录" }).click();
    await click(p, "memEdit");
    await fill(p, "text", "修正过的内容");
    await submit(p);
    await visibleText(p, "修正过的内容");
    await click(p, "memory");
    await click(p, "memDelete");
    await submit(p);
    assert.equal(await p.getByText("修正过的内容").count(), 0);
    await tab(p, "chat");
    await click(p, "import");
    const raw = day(Date.now() - DAY) + " 09:12|本人|合法的第一行";
    await fill(p, "history", raw + "\n坏行");
    await p.locator("[name=authorized]").check();
    await submit(p, true);
    assert.match(await p.locator("#formError").innerText(), /第 2 行/);
    await shot(p, "bad-import");
    await fill(p, "history", raw);
    await submit(p);
    await visibleText(p, "合法的第一行");
    await click(p, "import");
    await fill(p, "history", raw);
    await p.locator("[name=authorized]").check();
    await submit(p, true);
    await p.keyboard.press("Escape");
    await click(p, "entry");
    await fill(p, "text", "我很喜欢芒果椰奶");
    await p.locator("[name=authorized]").check();
    await submit(p);
    await click(p, "remember");
    assert.equal(await p.locator("dialog input[name=confirm]").isChecked(), false);
    await submit(p);
    await visibleText(p, "我很喜欢芒果椰奶");
    await click(p, "memory");
    await visibleText(p, "来源依据");
    await click(p, "memConfirm");
    await p.locator("dialog").waitFor({ state: "hidden" });
    await tab(p, "chat");
    await click(p, "deleteMsg");
    await submit(p);
    await tab(p, "overview");
    await click(p, "memory");
    await visibleText(p, "来源已移除，请重新核实。");
    await p.keyboard.press("Escape");
    await click(p, "clearMem");
    await submit(p);
    await visibleText(p, "这里还没有记忆");
    await person(p, "周远");
    assert((await get(p, "memory").count()) > 0);
  }),
  run("learning", 1440, 900, async (p) => {
    await nav(p, "style");
    await show(p.locator("#styleForm"));
    await shot(p, "style");
    await p.locator("[name=lock-length]").check();
    await p.locator("#preset").selectOption("简洁直接");
    assert.equal(await p.locator("[name=length]").inputValue(), "45");
    await p.locator("#styleForm button").click();
    await visibleText(p, "新版本已保存");
    await nav(p, "learn");
    await click(p, "chooseAll");
    await visibleText(p, "可生成模板");
    await shot(p, "learning");
    await noOverflow(p);
    await click(p, "blind");
    await clickById(p, "pickA");
    await show(p.locator("#verdict .notice"));
    await p.keyboard.press("Escape");
    await click(p, "applyStudy");
    await submit(p);
    await show(p.locator("#styleForm"));
    assert.equal(await p.locator("[name=length]").inputValue(), "45");
    assert.equal(await p.locator(".versions>.row").count(), 3);
    await click(p, "restore");
    await submit(p);
    assert.equal(await p.locator(".versions>.row").count(), 4);
    await nav(p, "people");
    await click(p, "profile");
    await select(p, "mode", "auto");
    await submit(p);
    await tab(p, "chat");
    await click(p, "entry");
    await fill(p, "text", "听说那本书很有趣");
    await p.locator("[name=authorized]").check();
    await submit(p);
    await show(p.getByText(/正在合并 1 条来信/));
    await p.locator("#editor").waitFor({ timeout: 7500 });
    await click(p, "entry");
    await fill(p, "text", "别再联系我");
    await p.locator("[name=authorized]").check();
    await submit(p);
    await visibleText(p, "停止联系");
    assert.equal(await p.locator("#editor").count(), 0);
    await click(p, "take");
    await select(p, "period", "restore");
    await submit(p, true);
    await p.keyboard.press("Escape");
  }),
  run("mobile", 390, 844, async (p) => {
    await click(p, "toggleNav");
    await nav(p, "people");
    await shot(p, "mobile-list");
    await person(p, "林夏");
    await noOverflow(p);
    await shot(p, "mobile-profile");
    await click(p, "memNew");
    await noOverflow(p);
    await p.keyboard.press("Escape");
    await click(p, "directory");
    await click(p, "personNew");
    await fill(p, "name", "很长的名字测试宽度以及自动换行没有遮蔽");
    await fill(p, "label", "一起参加社区读书活动的伙伴");
    await submit(p);
    await noOverflow(p);
    await tab(p, "chat");
    await noOverflow(p);
    await click(p, "profile");
    await click(p, "forget");
    await fill(p, "name", "不匹配");
    await submit(p, true);
    await fill(p, "name", "很长的名字测试宽度以及自动换行没有遮蔽");
    await submit(p);
    assert.equal(await get(p, "person").count(), 8);
    await click(p, "toggleNav");
    await nav(p, "queue");
    await noOverflow(p);
    await click(p, "toggleNav");
    await nav(p, "style");
    await noOverflow(p);
    await click(p, "toggleNav");
    await nav(p, "learn");
    await click(p, "chooseAll");
    await noOverflow(p);
    await shot(p, "mobile-learning");
    await click(p, "toggleNav");
    await nav(p, "account");
    await noOverflow(p);
  }),
  run("admin", 1440, 900, async (p, ctx, admin, client) => {
    const a = await ctx.newPage();
    await a.goto(admin);
    await show(a.locator("tbody"));
    await shot(a, "admin");
    for (const [id, heading, status] of [
      ["allCustomers", "客户列表", ""],
      ["free", "Muse 资源", "空闲"],
      ["pending", "Muse 资源", "待处理"],
      ["usable", "助手列表", "可用"],
    ]) {
      const card = a.locator('[data-act="shortcut"][data-id="' + id + '"]');
      const n = Number(await card.locator("strong").innerText());
      await card.click();
      await visibleText(a, heading);
      if (status)
        await a.waitForFunction((v) => document.querySelector('select[name="filter"]')?.value === v, status);
      assert.equal(await a.locator("#records tbody tr").count(), n);
      if (id === "pending") await shot(a, "resource-issues");
    }
    await nav(a, "seats");
    await a.waitForFunction(() => document.querySelector('select[name="filter"]')?.value === "");
    await click(a, "seat");
    await click(a, "pause");
    await submit(a);
    await click(p, "use");
    await show(p.locator(".main>.notice"));
    assert.equal(await p.locator("#editor").count(), 0);
    await click(a, "seat");
    await click(a, "pause");
    await submit(a);
    await nav(p, "account");
    await click(p, "refresh");
    await visibleText(p, "授权状态已更新");
    await click(a, "renew");
    await submit(a);
    await click(a, "seat");
    await click(a, "swap");
    await submit(a);
    await nav(a, "pool");
    await visibleText(a.locator("tbody").first(), "待清理");
    await shot(a, "inventory");
    await click(a, "stock");
    await fill(a, "batch", "本地批次");
    await fill(a, "lines", "M201 MAIL201\nM202 MAIL202");
    await submit(a);
    await visibleText(a, "M201");
    await nav(a, "customers");
    await click(a, "customer");
    await fill(a, "label", "虚构客户");
    await fill(a, "login", "tryuser");
    const pwd = randomUUID();
    await fill(a, "password", pwd);
    await submit(a);
    await visibleText(a, "虚构客户");
    await get(a, "assign").last().click();
    await fill(a, "label", "个人助手");
    await fill(a, "binding", "TXXX");
    await submit(a);
    await click(p, "logout");
    await visibleText(p, "打开我的工作区");
    await shot(p, "login");
    await p.locator("#login [name=login]").fill("tryuser");
    await p.locator("#login [name=password]").fill(pwd);
    await btn(p, "登录").click();
    await visibleText(p, "还没有联系人");
    await show(p.locator(".setup-sheet"));
    await shot(p, "guide-new");
    await click(p, "personNew");
    await fill(p, "name", "本地专属昵称");
    await submit(p);
    await visibleText(p, "这里还没有记忆");
    await nav(a, "seats");
    await get(a, "seat").last().click();
    await click(a, "bind");
    await fill(a, "binding", "TYYY");
    await submit(a);
    await nav(p, "account");
    await click(p, "refresh");
    await visibleText(p, "还没有联系人");
    assert(!(await a.locator("body").innerText()).includes("本地专属昵称"));
    await nav(a, "customers");
    await get(a, "unpair").last().click();
    await submit(a);
    await nav(p, "account");
    await click(p, "refresh");
    await visibleText(p, "打开我的工作区");
    await a.setViewportSize({ width: 390, height: 844 });
    await noOverflow(a);
  }),
  run("failure", 1280, 800, async (p, ctx, admin, client) => {
    await p.route("**/api/status", (route) => route.abort());
    await click(p, "use");
    await show(p.locator(".main>.notice"));
    assert.equal(await get(p, "use").count(), 0);
    await p.unroute("**/api/status");
    await nav(p, "account");
    await click(p, "refresh");
    await visibleText(p, "授权状态已更新");
    await nav(p, "people");
    const b = await ctx.newPage();
    await b.goto(client);
    await show(b.locator(".person"));
    await click(p, "skip");
    await visibleText(p, "本轮不再推荐话题");
    await click(b, "use");
    await show(b.getByText(/此工作区已被另一窗口更新/));
    await b.reload();
    await show(b.locator(".directory"));
    assert.equal(await get(b, "use").count(), 0);
    await p.route("**/api/status", async (route) => {
      await new Promise((r) => setTimeout(r, 450));
      await route.continue();
    });
    await p.reload({ waitUntil: "domcontentloaded" });
    await show(p.locator(".loading"));
    await shot(p, "loading");
    await show(p.locator(".person"));
  }),
];
function clickById(p, id) {
  return p.locator("#" + id).click();
}
try {
  await Promise.all(flows);
} finally {
  await browser.close();
}
if (urls.length || errors.length || !ran.length) {
  console.error(errors, urls);
  process.exitCode = 1;
} else
  console.log(
    "Browser verified. No page errors or external requests. Client requests carried only authorization fields.",
  );
