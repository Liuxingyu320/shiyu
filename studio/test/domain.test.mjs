import { test } from "node:test";
import assert from "node:assert/strict";
import { newPerson, sampleSpace, blankSpace, practiceSpace } from "../public/space.mjs";
import {
  DAY,
  HOUR,
  day,
  addDays,
  midnight,
  relationship,
  parseHistory,
  addMessages,
  cleanMemory,
  policy,
  collides,
  markMention,
  memoryState,
  memoryDue,
  replyHold,
  suggestion,
  followups,
  asksStop,
  uid,
  captureDates,
  calendar,
  explicitDate,
} from "../public/domain.mjs";
import {
  learn,
  adapt,
  simulate,
  createStyle,
  saveStyle,
  draftFor,
  draftTicket,
  saveDraftText,
  validDraft,
  applyFeedback,
  sevenDays,
  styleOf,
  propose,
  planDraft,
  jobBlock,
  finishDraft,
  flowStatus,
  draftJobs,
  reconcileJobs,
} from "../public/style-engine.mjs";
const now = midnight("2026-12-13") + 15 * HOUR;
const seed = () => {
  const w = sampleSpace(0, now),
    [c] = w.contacts;
  return { w, c, m: c.memories[0] };
};
const incoming = (c, t, text = "今天天气真好") => addMessages(c, [{ from: "peer", text, at: t, id: uid() }]);
test("a typed draft belongs only to its contact, latest message and current version", () => {
  const { w, c } = seed(),
    second = w.contacts[2],
    ticket = draftTicket(w, c, now);
  assert.ok(ticket);
  assert.throws(() => saveDraftText(w, second, "不能串到这里", ticket, now), /失效/);
  assert.equal(second.draft, null);
  saveDraftText(w, c, "这是我自己写的", ticket, now);
  assert.equal(c.draft.target, c.messages.at(-1).id);
  assert.equal(c.draft.edited, true);
  assert.ok(validDraft(w, c, now));
  const saved = draftTicket(w, c, now);
  incoming(c, now);
  assert.throws(() => saveDraftText(w, c, "已过期的草稿", saved, now), /失效/);
  assert.throws(() => saveDraftText(w, c, "不能沿用旧来信", ticket, now), /失效/);
  const newer = draftTicket(w, c, now);
  saveStyle(w, createStyle("简洁直接"), "修改模板");
  assert.throws(() => saveDraftText(w, c, "不能沿用旧模板", newer, now), /失效/);
});
test("manual drafts preserve privacy, time and takeover checks", () => {
  const { w, c } = seed(),
    ticket = draftTicket(w, c, now);
  for (const t of ["   ", "字".repeat(501), "验证码", "今天要加班吗"])
    assert.throws(() => saveDraftText(w, c, t, ticket, now), /请检查/);
  c.takeUntil = now + HOUR;
  assert.equal(draftTicket(w, c, now), "");
  assert.throws(() => saveDraftText(w, c, "本人已接管", ticket, now), /失效/);
  assert.throws(() => saveDraftText(w, c, "超时", ticket, now + 2 * DAY), /失效/);
  assert.equal(c.draft, null);
});
test("calendar uses Beijing midnight with month and year boundaries", () => {
  assert.equal(day(Date.parse("2026-12-31T16:00:00Z")), "2027-01-01");
  assert.equal(addDays("2028-02-28", 1), "2028-02-29");
});
test("single-sided sequences, forwards, and assistant output cannot upgrade a relationship", () => {
  const c = newPerson("A");
  for (let i = 0; i < 40; i++) incoming(c, now - (40 - i) * DAY);
  addMessages(
    c,
    ["assistant", "other"].map((from) => ({ from, text: "hello", at: now - 1800, id: uid() })),
  );
  assert.equal(relationship(c, now).turns, 0);
  addMessages(c, [{ from: "me", text: "ok", at: now, id: uid() }]);
  assert.equal(relationship(c, now).turns, 1);
});
test("interaction days, stage and manual override are different from recency", () => {
  const { w, c } = seed();
  assert.deepEqual(
    w.contacts.map((x) => relationship(x, now).stage),
    [2, 3, 1, 2, 0, 0, 1, 2],
  );
  assert.equal(relationship(w.contacts.at(-1), now).stale, true);
  c.pin = 0;
  assert.equal(relationship(c, now).auto, 2);
  assert.equal(relationship(c, now).stage, 0);
  assert.equal(suggestion(w, c, now), undefined);
});
test("a new greeting alone does not cancel a 30-day break", () => {
  const { w, c, m } = seed();
  const later = now + 40 * DAY;
  m.date = day(later);
  incoming(c, later);
  assert.match(policy(w, c, m, later).reason, /久未/);
  addMessages(c, [{ id: uid(), text: "你好", at: later + 1, from: "me" }]);
  incoming(c, later + 2);
  assert.equal(relationship(c, later + 2).stale, false);
});
test("import validates all rows, timezone and author before inserting, deduplicates", () => {
  const c = newPerson("试验"),
    raw = "2026-12-10 10:34|对方|a|b\n2026-12-10 10:35:11|本人|你好";
  const rows = parseHistory(raw, now);
  assert.equal(rows[0].text, "a|b");
  assert.equal(addMessages(c, rows), 2);
  assert.equal(addMessages(c, parseHistory(raw, now)), 0);
  for (const broken of [
    "2026-02-31 11:00|本人|ok",
    "2026-12-12 24:00|本人|ok",
    "2026-12-13 15:01|本人|ok",
    "2026-12-12 11:11|其他|ok",
    "2026-12-12 11:11|本人|登录验证码",
  ])
    assert.throws(() => parseHistory(raw + "\n" + broken, now), /第 3 行/);
  assert.equal(c.messages.length, 2);
});
test("backfill keeps the saved draft and its ticket only while the original target remains current", () => {
  const { w, c } = seed();
  saveDraftText(w, c, "待核对的手写文字", draftTicket(w, c, now), now);
  const before = structuredClone(c.draft);
  const old = "2025-01-01 10:10|本人|补录的历史";
  assert.equal(addMessages(c, parseHistory(old, now)), 1);
  assert.equal(addMessages(c, parseHistory(old, now)), 0);
  assert.deepEqual(c.draft, before);
  assert.equal(draftTicket(w, c, now), before.id);
  const stopped = structuredClone(c);
  addMessages(stopped, parseHistory("2025-01-02 15:03|对方|请不要再联系我", now));
  assert.equal(stopped.stopped, true);
  assert.equal(stopped.draft, null);
  addMessages(c, parseHistory(old + "\n2026-12-13 15:00|对方|新的问题", now));
  assert.equal(c.draft, null);
  assert.throws(() => saveDraftText(w, c, "上一条", before.id, now), /失效/);
});
test("retention rules cover 7 categories and the exact review day", () => {
  const c = newPerson("A");
  for (const [type, days] of Object.entries({
    fact: 90,
    interest: 60,
    private: 30,
    topic: 14,
    boundary: 0,
    event: 4,
    promise: 1,
  })) {
    const m = cleanMemory(c, { type, tags: "test", text: "测试", date: "2026-12-14", confirm: true }, now);
    const d = memoryDue(m);
    if (!days) {
      assert.equal(d, "");
      continue;
    }
    assert.equal(d, addDays(day(now), days));
    assert.equal(memoryState(m, midnight(d) - 1), "ok");
    assert.equal(memoryState(m, midnight(d)), "review");
  }
});
test("reminder window is day 0–2, never before or beyond", () => {
  const { w, c, m } = seed();
  for (const [n, ok] of [
    [-1, false],
    [0, true],
    [1, true],
    [2, true],
    [3, false],
  ]) {
    const t = now + n * DAY;
    if (n === -1) c.messages.at(-1).at = t - 6000;
    else incoming(c, t);
    assert.equal(policy(w, c, m, t).ok, ok, "day " + n);
  }
});
test("mention is recorded only by explicit acknowledgement, cooldown persists", () => {
  const { w, c, m } = seed();
  assert.equal(suggestion(w, c, now).id, m.id);
  c.draft = draftFor(w, c, m.id, now);
  assert(!m.used);
  markMention(w, c, m.id, now);
  assert(!c.draft);
  assert(!suggestion(w, c, now));
  assert.throws(() => markMention(w, c, m.id, now));
  incoming(c, now + HOUR, "摄影书买到了！");
  assert(!suggestion(w, c, now + HOUR));
  incoming(c, now + DAY, "胶片呢");
  assert.equal(suggestion(w, c, now + DAY).type, "interest");
});
test("same topic cooldown, keyword relevance, skip and latest message", () => {
  const { w, c, m } = seed();
  m.state = "done";
  assert(!suggestion(w, c, now));
  incoming(c, now, "胶片");
  const topic = suggestion(w, c, now);
  assert.equal(topic.type, "interest");
  c.skip = c.messages.at(-1).id;
  assert(!suggestion(w, c, now));
  incoming(c, now + 1, "摄影书");
  markMention(w, c, topic.id, now + 1);
  addMessages(c, [{ id: uid(), text: "好呀", at: now + 100, from: "me" }]);
  incoming(c, now + 29 * DAY, "胶片");
  assert.match(policy(w, c, topic, now + 29 * DAY).reason, /近期/);
});
test("two inconsistent active records cannot provide advice until one is resolved", () => {
  const { w, c, m } = seed();
  m.key = "展览";
  const m2 = cleanMemory(
    c,
    {
      type: "event",
      key: " 展览 ",
      text: "周末办展",
      date: day(now),
      allow: true,
      tags: "展览",
      confirm: true,
    },
    now,
  );
  c.memories.push(m2);
  assert(collides(c, m2));
  assert(!suggestion(w, c, now));
  assert(followups(w, now).some((q) => q.reason === "内容冲突"));
  m2.state = "archive";
  assert(!collides(c, m));
  assert.equal(suggestion(w, c, now).id, m.id);
});
test("source belongs to the same contact and private information stays out", () => {
  const { w, c } = seed();
  assert.throws(
    () => cleanMemory(c, { type: "fact", text: "内容", source: w.contacts[1].messages[0].id }, now),
    /来源/,
  );
  for (const text of ["密码", "验证码", "身份证号"])
    assert.throws(() => cleanMemory(c, { type: "fact", text }, now));
  for (const type of ["private", "fact", "promise", "boundary"])
    assert.throws(() =>
      cleanMemory(c, { type, text: "记录", date: day(now), tags: "记录", allow: true, confirm: true }, now),
    );
  const item = cleanMemory(c, { type: "private", text: "私密标识", confirm: true }, now);
  c.memories.push(item);
  assert(!policy(w, c, item, now).ok);
  assert(!sevenDays(c, now).topics.includes(item.text));
});
test("observed boundary, conflict, stale and opt-out conditions take precedence", () => {
  const { w, c, m } = seed();
  const original = structuredClone(c);
  for (const setting of [
    { mention: false },
    { assist: false },
    { stopped: true },
    { mode: "manual" },
    { pin: 0 },
    { takeUntil: now + 5000 },
  ]) {
    assert(!policy(w, { ...original, ...setting }, m, now).ok);
  }
  const boundary = c.memories.find((r) => r.type === "boundary");
  boundary.tags = "展览、摄影展";
  assert(!suggestion(w, c, now));
  incoming(c, now, "我今天想问问展览");
  assert.match(replyHold(w, c, now), /本人/);
});
test("stop requests are sticky across new messages", () => {
  for (const phrase of [
    "不要再联系我",
    "别给我发消息",
    "别再打扰我",
    "我不想再和你聊天了",
    "别找我",
    "请别联系我了",
  ])
    assert(asksStop(phrase), phrase);
  const { c, w } = seed();
  incoming(c, now, "不要再联系我");
  incoming(c, now + 1, "我在");
  assert(c.stopped);
  assert.match(replyHold(w, c, now + 1), /停止/);
});
test("manual requests, sensitive topics and hours stop generation", () => {
  for (const msg of ["要不我们明天见面？", "给我转账", "电话多少", "别提工作"]) {
    const { c, w } = seed();
    incoming(c, now, msg);
    assert.throws(() => draftFor(w, c, "", now));
  }
  const { w, c } = seed();
  w.start = 22;
  w.end = 8;
  assert.match(replyHold(w, c, now), /时间外/);
  assert.equal(replyHold(w, c, now + 8 * HOUR), "");
  assert.equal(replyHold(w, c, now + 13 * HOUR), "");
});
test("draft is bound to message, workspace contact, style and day", () => {
  const { w, c, m } = seed();
  c.draft = draftFor(w, c, m.id, now);
  assert(validDraft(w, c, now));
  assert(!validDraft(w, { ...c, id: uid() }, now));
  assert(!validDraft(w, c, now + 12 * HOUR));
  const draft = c.draft;
  incoming(c, now + 1000);
  c.draft = draft;
  assert(!validDraft(w, c, now + 1000));
  saveStyle(w, createStyle("简洁直接"), "test", now);
  assert(!c.draft);
});
test("individual sample weight, held-out samples, no assistant content used", () => {
  const a = newPerson("甲"),
    b = newPerson("乙");
  a.learning = b.learning = true;
  const msg = (from, text) => ({ id: uid(), from, text, at: now - 5 });
  a.messages = Array.from({ length: 101 }, () => msg("me", "好"));
  b.messages = [
    msg("me", "好呀，真好！"),
    msg("me", "验证码 111"),
    msg("peer", "???"),
    msg("assistant", "???"),
    msg("other", "???"),
  ];
  const r = learn([a, b]);
  assert.equal(r.n, 101);
  assert.equal(r.stats.length, 4);
  assert.equal(r.stats.question, 0);
  assert.equal(r.holdouts.length, 1);
  assert.equal(r.holdouts[0].msg.id, a.messages.at(-1).id);
  b.learning = false;
  assert.equal(learn([a, b]).stats.length, 1);
  assert.throws(() => propose(createStyle(), learn([b])));
});
test("locked and non-statistical traits survive adaptation and template generation", () => {
  const { w, c } = seed(),
    base = styleOf(w);
  base.locks = ["length"];
  const report = learn([c]);
  const p = propose(base, report);
  for (const k of ["length", "warmth", "humor", "adapt"]) assert.equal(p.values[k], base.values[k]);
  assert.equal(adapt(base, c, now).values.length, base.values.length);
  c.learning = false;
  assert.equal(adapt(base, c, now).cap, 0);
  assert(!simulate(base, "我手机号码").includes("手机"));
});

test("explicit dates resolve relative to the original message, not the import day", () => {
  for (const [txt, d] of [
    ["我明天参加展览", "2026-12-14"],
    ["本周日去看展", "2026-12-13"],
    ["下周一跑步", "2026-12-14"],
    ["后天去看比赛", "2026-12-15"],
    ["2027年1月2日看展", "2027-01-02"],
    ["12月20号去看电影", "2026-12-20"],
    ["明天或后天", ""],
    ["明天的展览取消了", ""],
    ["2026-02-30", ""],
    ["大后天", ""],
  ])
    assert.equal(explicitDate(txt, now), d, txt);
});
test("date tracking only on opt-in, no automatic reference, no private items, exact seven day scope", () => {
  const { w, c } = seed();
  const batch = [
    "明天看展",
    "后天去医院做手术",
    "明天可能要去散步",
    "下周六看电影",
    "下周日跑步",
    "明天工作",
  ].map((text) => ({ text, id: uid(), from: "peer", at: now }));
  addMessages(c, batch);
  assert.equal(captureDates(c, batch, now), 0);
  c.calendar = true;
  assert.equal(captureDates(c, batch, now), 3);
  assert.equal(captureDates(c, batch, now), 0);
  const pending = c.memories.filter((m) => m.fromDate);
  assert(pending.every((m) => !m.allow && m.state === "pending" && !policy(w, c, m, now).ok));
  assert.equal(calendar(w, now).filter((x) => x.m.fromDate).length, 2);
  assert.equal(
    calendar(w, now)
      .filter((x) => x.m.fromDate)
      .at(-1).when,
    "2026-12-19",
  );
});

test("private and specifically excluded originals never participate in blind replay, learning or topic suggestions", () => {
  const { c, w, m } = seed();
  const me = c.messages.filter((x) => x.from === "me").at(-1);
  c.memories.push(cleanMemory(c, { source: me.id, type: "private", text: "不留作回放", confirm: true }, now));
  assert.notEqual(learn([c]).holdouts[0].msg.id, me.id);
  for (const row of c.messages) row.excluded = true;
  assert.equal(learn([c]).n, 0);
  assert.equal(adapt(styleOf(w), c, now).samples, 0);
  assert(!policy(w, c, m, now).ok);
  c.learning = false;
  assert.equal(adapt(styleOf(w), c, now).cap, 0);
});
test("record-level review interval can be shorter but never exceeds the class default", () => {
  const { c } = seed();
  const data = { text: "下次复核", type: "topic", interval: "3", confirm: true };
  assert.equal(memoryDue(cleanMemory(c, data, now)), "2026-12-16");
  for (const interval of [0.5, "0", 15, "NaN"])
    assert.throws(() => cleanMemory(c, { ...data, interval }, now), /间隔/);
});
test("contact tone cannot silently overwrite a locked global dimension", () => {
  const { w, c } = seed();
  const base = styleOf(w);
  base.locks = ["length", "emoji", "question"];
  for (const tone of ["short", "quiet"]) {
    c.tone = tone;
    for (const k of base.locks) assert.equal(adapt(base, c, now).values[k], base.values[k]);
  }
});

test("feedback scopes are disjoint and locked traits reject feedback", () => {
  const { w, c } = seed();
  const other = w.contacts[2];
  const initial = structuredClone(styleOf(w));
  c.draft = draftFor(w, c, "", now);
  other.draft = draftFor(w, other, "", now);
  const ticket = c.draft.id;
  applyFeedback(w, c, ticket, "short", "once", now);
  assert.equal(c.tone, "base");
  assert.deepEqual(styleOf(w), initial);
  assert(other.draft);
  assert.throws(() => applyFeedback(w, c, ticket, "short", "global", now), /失效/);
  applyFeedback(w, c, c.draft.id, "quiet", "person", now);
  assert.equal(c.tone, "quiet");
  assert.equal(other.tone, "base");
  assert(other.draft);
  assert.deepEqual(styleOf(w), initial);
  applyFeedback(w, c, c.draft.id, "short", "global", now);
  assert.equal(styleOf(w).values.length, 25);
  assert.equal(w.versions.length, 2);
  assert(!other.draft);
  styleOf(w).locks.push("question");
  assert.throws(() => applyFeedback(w, c, c.draft.id, "quiet", "global", now), /锁定/);
});

function autoFixture() {
  const w = blankSpace(),
    run = uid();
  const c = Object.assign(newPerson("同名"), { assist: true, mode: "auto" });
  w.contacts.push(c);
  return { w, c, run };
}
function deliver({ w, c, run }, elapsed = 0, fields = {}) {
  const row = {
    id: uid(),
    from: "peer",
    text: "第 " + elapsed + " 条",
    at: now + elapsed,
    origin: "local",
    ...fields,
  };
  assert.equal(addMessages(c, [row]), 1);
  planDraft(w, c, row, run, now + elapsed);
  return c.job;
}
test("3s after last input, one job per conversation, absolute cap of 10s and no double draft", () => {
  const x = autoFixture(),
    { w, c, run } = x;
  const first = deliver(x);
  assert.equal(first.due, now + 3000);
  assert(!finishDraft(w, run, first, now + 2999));
  const second = deliver(x, 2200);
  assert.equal(second.due, now + 5200);
  assert(!finishDraft(w, run, first, now + 3000));
  for (const t of [4000, 6000, 8000, 9900]) deliver(x, t);
  assert.equal(draftJobs(w, run).length, 1);
  const final = c.job;
  assert.equal(final.due, now + 10_000);
  assert.deepEqual(
    final.ids,
    c.messages.map((row) => row.id),
  );
  assert(!JSON.stringify(final).includes("第 "));
  const display = flowStatus(w, c, run, true, now + 9999);
  assert.equal(display.kind, "waiting");
  assert.equal(display.count, 6);
  assert(!finishDraft(w, run, final, now + 9999));
  assert(finishDraft(w, run, final, now + 10_000));
  assert.equal(c.draft.autoCount, 6);
  assert.equal(c.draft.target, c.messages.at(-1).id);
  assert.equal(flowStatus(w, c, run, true, now + 10_000).kind, "ready");
  assert(!finishDraft(w, run, final, now + 10_001));
  assert.equal(draftJobs(w, run).length, 0);
  deliver(x, 11000);
  assert.equal(c.draft, null);
  assert.equal(c.job.ids.length, 1);
});
test("interleaved names never select another contact's message, memory or draft", () => {
  const { w, run } = practiceSpace(now);
  const [a, b, held] = w.contacts,
    [first, second] = draftJobs(w, run);
  a.name = b.name;
  assert.equal(a.messages.length, 2);
  assert.equal(first.contact, a.id);
  assert.equal(second.contact, b.id);
  assert(!finishDraft(w, run, { ...first, contact: b.id }, now + 3000, { withTopic: true }));
  assert(!finishDraft(w, uid(), first, now + 3000, { withTopic: true }));
  assert.equal(held.job, null);
  assert.equal(flowStatus(w, held, run, true, now).kind, "manual");
  for (const task of [second, first]) assert(finishDraft(w, run, task, now + 3000, { withTopic: true }));
  for (const [person, own, other] of [
    [a, "胶片", "读书会"],
    [b, "读书会", "胶片"],
  ]) {
    assert.equal(person.draft.contact, person.id);
    assert.equal(person.draft.target, person.messages.at(-1).id);
    assert.equal(person.draft.memory, person.memories[0].id);
    assert(person.draft.text.includes(own));
    assert(!person.draft.text.includes(other));
  }
  assert.equal(held.draft, null);
  const actual = practiceSpace(now);
  const task = actual.w.contacts[0].job;
  assert(finishDraft(actual.w, actual.run, task, now + 3000));
  assert.equal(actual.w.contacts[0].draft.memory, "");
  assert(!actual.w.contacts[0].draft.text.includes("胶片"));
});
test("history, forwarded and self messages, opt-out, closing words and risk do not enqueue", () => {
  for (const fields of [
    { origin: "import" },
    { from: "assistant" },
    { from: "me" },
    { from: "other" },
    { text: "晚安啦～" },
    { text: "哪里见面" },
    { text: "我刚转账了" },
    { text: "不要再跟我联系" },
    { excluded: true },
  ]) {
    const x = autoFixture();
    deliver(x);
    assert.equal(deliver(x, 1000, fields), null, JSON.stringify(fields));
    assert.equal(draftJobs(x.w, x.run).length, 0);
  }
  for (const person of [
    { assist: false },
    { mode: "assist" },
    { mode: "manual" },
    { stopped: true },
    { takeUntil: now + HOUR },
  ]) {
    const x = autoFixture();
    Object.assign(x.c, person);
    assert.equal(deliver(x), null);
  }
});
test("pending jobs stop on takeover, mute, hold, source removal, changed template or boundaries", () => {
  for (const change of [
    ({ w }) => (w.paused = true),
    ({ c }) => (c.takeUntil = now + 2000),
    ({ c }) => (c.mode = "manual"),
    ({ c }) => (c.stopped = true),
    ({ c }) => (c.assist = false),
    ({ c }) => (c.messages[0].excluded = true),
    ({ c }) => c.messages.shift(),
    ({ w }) => {
      w.start = 16;
      w.end = 23;
    },
    ({ w }) => saveStyle(w, createStyle("简洁直接"), "changed", now + 1400),
    ({ c }) =>
      c.memories.push(
        cleanMemory(c, { type: "boundary", text: "避开这个话题", tags: "第", confirm: true }, now + 1300),
      ),
  ]) {
    const x = autoFixture(),
      { w, c, run } = x;
    deliver(x);
    const task = deliver(x, 1000);
    change(x);
    reconcileJobs(w, run, now + 1500);
    assert.equal(draftJobs(w, run).length, 0, change.toString());
    w.paused = false;
    c.mode = "auto";
    c.assist = true;
    c.stopped = false;
    w.start = w.end = 0;
    assert(!finishDraft(w, run, task, now + 5000));
    assert.equal(c.draft, null);
  }
});
test("a stale tab, clock jump, day change, timeout or hand-written draft never starts a delayed reply", () => {
  const x = autoFixture(),
    { w, c, run } = x;
  const task = deliver(x);
  assert.equal(draftJobs(w, uid()).length, 0);
  assert.equal(flowStatus(w, c, uid(), true, now).kind, "manual");
  assert.equal(flowStatus(w, c, run, false, now).kind, "manual");
  for (const t of [now - 1, now + 63001, now + DAY]) assert.match(jobBlock(w, c, run, t), /超时/);
  const late = midnight(day(now)) + DAY - 1000;
  const cross = autoFixture();
  deliver(cross, late - now);
  assert.match(jobBlock(cross.w, cross.c, cross.run, late + 3000), /超时/);
  assert(!finishDraft(w, run, task, now + 3000, { writing: true }));
  assert.match(c.job.reason, /手写/);
  assert(!finishDraft(w, run, task, now + 3001));
  assert.equal(c.draft, null);
  const fresh = deliver(x, 5000),
    ticket = draftTicket(w, c, now + 5100);
  saveDraftText(w, c, "我的原稿", ticket, now + 5200);
  reconcileJobs(w, run, now + 5201);
  assert(!finishDraft(w, run, fresh, now + 9000));
  assert.equal(c.draft.text, "我的原稿");
});
test("in a burst of contacts, an earlier failure cannot block the others", () => {
  const { w, c, run } = autoFixture();
  const contacts = [
    c,
    ...Array.from({ length: 49 }, () => Object.assign(newPerson("同名"), { mode: "auto", assist: true })),
  ];
  w.contacts = contacts;
  for (const [index, person] of contacts.entries()) deliver({ w, c: person, run }, index);
  deliver({ w, c, run }, 500);
  const ordered = draftJobs(w, run);
  assert.equal(ordered.length, 50);
  assert.equal(ordered.at(-1).contact, c.id);
  assert.equal(ordered[0].contact, contacts[1].id);
  contacts[1].messages[0].excluded = true;
  for (const task of ordered) finishDraft(w, run, task, now + 3600);
  assert.equal(contacts.filter((p) => p.draft).length, 49);
  assert.equal(contacts[1].draft, null);
  for (const person of contacts.filter((p) => p.draft)) {
    assert.equal(person.draft.target, person.messages.at(-1).id);
    assert.equal(person.draft.contact, person.id);
  }
});
