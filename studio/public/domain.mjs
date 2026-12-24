// All dates used by the workspace and the membership service use China Standard Time.
export const DAY = 86400000,
  HOUR = 3600000;
export const day = (t = Date.now()) => new Date(+t + 8 * HOUR).toISOString().slice(0, 10);
export const time = (t) => new Date(+t + 8 * HOUR).toISOString().slice(11, 16);
export const midnight = (s) => Date.parse(s + "T00:00:00+08:00");
export const dateOK = (s) =>
  /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(midnight(s)) && day(midnight(s)) === s;
export const addDays = (s, n) => day(midnight(s) + n * DAY);
export const gapDays = (from, to) => Math.round((midnight(day(to)) - midnight(day(from))) / DAY);
export const uid = () => crypto.randomUUID();
export const norm = (s) =>
  String(s || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\p{P}]/gu, "");
export const words = (s) => [
  ...new Set(
    String(s || "")
      .split(/[,，、;；\s]+/)
      .map(norm)
      .filter(Boolean),
  ),
];
export const stages = ["初次认识", "逐渐熟悉", "日常交流", "长期熟人"];
export const memoryTypes = {
  fact: { name: "基本事实", days: 90, icon: "user" },
  interest: { name: "兴趣偏好", days: 60, icon: "heart", proactive: true },
  topic: { name: "近期话题", days: 14, icon: "bubble", proactive: true },
  event: { name: "重要事件", icon: "calendar", proactive: true },
  promise: { name: "本人约定", icon: "check" },
  boundary: { name: "交流边界", icon: "shield" },
  private: { name: "私人事项", days: 30, icon: "lock" },
};
export const hasSecret = (s) =>
  /(?:密码|验证码|登录凭证|身份证号|银行卡号|密码是|access[ _-]?token|sessionid|cookie\s*[:=]|[0-9]{15,19}|-----BEGIN [A-Z ]*KEY-----)/i.test(
    s,
  );
export const privateText = (s) =>
  hasSecret(s) ||
  /(?:电话|手机|住址|详细地址|微信|病情|看病|癌症|诊断|抑郁|住院|手术|欠款|贷款|工资|收入|薪资|负债|离婚|转账|红包|隐私|未成年|1[3-9]\d{9}|[\w.-]+@[\w.-]+\.\w+)/i.test(
    s,
  );
export const incomingRisk = (s) =>
  privateText(s) ||
  /(?:加微|联系方式|见面|约个时间|视频通话|语音通话|打赏|礼物|借钱|付款|汇款|充值|见一面|打钱|自杀|不想活|骚扰|不要回复|不想聊|本人来|你本人|找本人)/i.test(
    s,
  );
export const asksStop = (s) =>
  /(?:不要|别再|不想再|停止|请勿|别|不再|不用再|不要再)(?:给我|跟我|跟你|和我|和你|彼此|互相|继续|主动|来|再|发|回){0,5}(?:联系|找我|私信|信息|消息|说话|聊天|打扰|发了|回了)|拉黑|拒绝联系|不希望你联系/.test(
    norm(s),
  );
export const latest = (c) => c.messages.at(-1);
export const fieldValue = (c, k, w) => c[k] ?? w[k];
export function relationship(c, now = Date.now()) {
  let turn = null,
    n = 0,
    first,
    last,
    days = new Set();
  for (const msg of c.messages) {
    if (msg.at > now || !["peer", "me"].includes(msg.from)) continue;
    if (!turn || turn.from === msg.from || msg.at - turn.at > DAY) {
      turn = msg;
      continue;
    }
    days.add(day(msg.at));
    n++;
    first ??= msg.at;
    last = msg.at;
    turn = null;
  }
  const across = first ? gapDays(first, last) : 0;
  const auto =
    n >= 20 && days.size >= 8 && across >= 30
      ? 3
      : n >= 8 && days.size >= 4
        ? 2
        : n >= 3 && days.size >= 2
          ? 1
          : 0;
  const stale = last !== undefined && now - last >= 30 * DAY;
  return { auto, stage: c.pin ?? auto, turns: n, days: days.size, across, last, stale };
}
export function memoryDue(m) {
  if (m.type === "event") return addDays(m.date, 3);
  if (m.type === "promise") return m.date;
  const n = m.interval || memoryTypes[m.type]?.days;
  return n ? addDays(day(m.verified || m.at), n) : "";
}
export function memoryState(m, now = Date.now()) {
  if (m.state !== "ok") return m.state;
  const due = memoryDue(m);
  return due && day(now) >= due ? "review" : "ok";
}
export const stateNames = {
  pending: "待确认",
  ok: "已确认",
  review: "待复核",
  archive: "已归档",
  done: "已完成",
};
export const closed = (m) => ["done", "archive"].includes(m.state);
export function collides(c, m) {
  return (
    !closed(m) &&
    !!norm(m.key) &&
    c.memories.some(
      (x) => x.id !== m.id && !closed(x) && norm(x.key) === norm(m.key) && norm(x.text) !== norm(m.text),
    )
  );
}
export function boundaryTerms(c) {
  return c.memories.filter((m) => m.type === "boundary" && !closed(m)).flatMap((m) => words(m.tags));
}
export function forbidden(c, s) {
  const v = norm(s);
  return boundaryTerms(c).some((x) => v.includes(x));
}
export function excluded(c, m) {
  return (
    m.excluded ||
    privateText(m.text) ||
    forbidden(c, m.text) ||
    c.memories.some((x) => x.source === m.id && ["boundary", "private"].includes(x.type))
  );
}
export function cleanMemory(c, raw, now = Date.now()) {
  const type = raw.type,
    meta = memoryTypes[type],
    text = String(raw.text || "").trim(),
    tags = words(raw.tags).join("、");
  if (!Object.hasOwn(memoryTypes, type) || !norm(text) || text.length > 240)
    throw Error("请填写有效的记忆正文，最多 240 字。");
  if (hasSecret(text + tags + (raw.key || ""))) throw Error("请移除密码、验证码或证件等私密凭据。");
  if (raw.source && !c.messages.some((m) => m.id === raw.source)) throw Error("来源不属于当前联系人。");
  if (!meta.days && type !== "boundary" && !dateOK(raw.date)) throw Error("请选择有效的事件日期。");
  if (type === "boundary" && !tags) throw Error("请填写需要避开的话题关键词。");
  if (c.memories.some((m) => m.id !== raw.id && !closed(m) && norm(m.text) === norm(text)))
    throw Error("这条记忆已经存在，请直接编辑原记录。");
  if (raw.allow && (!meta.proactive || privateText([text, tags, raw.key].join(" ")) || !tags))
    throw Error("主动建议限非隐私的兴趣、话题或事件，且需要关联关键词。");
  const old = c.memories.find((m) => m.id === raw.id);
  const interval = meta.days ? Number(raw.interval || meta.days) : null;
  if (meta.days && (!Number.isInteger(interval) || interval < 1 || interval > meta.days))
    throw Error("复核间隔为 1–" + meta.days + " 天。");
  return {
    id: old?.id || uid(),
    text,
    type,
    interval,
    key: String(raw.key || "")
      .trim()
      .slice(0, 32),
    tags,
    source: raw.source || "",
    date: ["event", "promise"].includes(type) ? raw.date : "",
    at: old?.at || now,
    verified: raw.confirm ? now : null,
    state: raw.confirm ? "ok" : "pending",
    allow: !!raw.allow && !!raw.confirm,
    used: old?.used || null,
  };
}
export function inbound(c) {
  const pack = [];
  for (let i = c.messages.length - 1; i >= 0; i--) {
    const m = c.messages[i];
    if (m.from !== "peer" || m.at <= (c.resumedAt || 0)) break;
    pack.push(m);
  }
  return pack.reverse();
}
export function addMessages(c, messages) {
  const seen = new Set(c.messages.map((m) => JSON.stringify([m.at, m.from, m.text])));
  const added = [];
  for (const m of messages) {
    const key = JSON.stringify([m.at, m.from, m.text]);
    if (seen.has(key)) continue;
    seen.add(key);
    added.push(m);
  }
  if (!added.length) return 0;
  if (added.length + c.messages.length > 5000)
    throw Error("单个联系人本地最多保存 5000 条，请缩小导入范围。");
  const previous = latest(c);
  c.messages = [...c.messages, ...added].sort((a, b) => a.at - b.at);
  if (added.some((m) => m.from === "peer" && m.at > (c.resumedAt || 0) && asksStop(m.text)))
    c.stopped = true;
  // Backfilling older history must not erase the user's work. Derived drafts
  // still depend on the full conversation. validDraft rechecks permissions.
  if (c.stopped || !c.draft?.edited || previous !== latest(c) || c.draft.target !== previous?.id ||
      c.draft.contact !== c.id || added.some((m) => m.origin !== "import"))
    c.draft = null;
  return added.length;
}
export function parseHistory(raw, now = Date.now()) {
  const lines = raw.replace(/^\uFEFF/, "").split(/\r?\n/),
    rows = [];
  if (raw.length > 1000000 || lines.length > 5001) throw Error("单次最多 5000 行，文件不超过 1 MB。");
  const authors = { 对方: "peer", 本人: "me", 助手: "assistant", 转发: "other" };
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue;
    const [stamp, who, ...parts] = line.split("|"),
      txt = parts.join("|").trim(),
      when = stamp.trim();
    const at = Date.parse(when.replace(" ", "T") + "+08:00");
    const bad = (reason) => {
      throw Error("第 " + (i + 1) + " 行" + reason + "，未导入任何记录。");
    };
    if (
      !/^\d{4}-\d\d-\d\d \d\d:\d\d(:\d\d)?$/.test(when) ||
      !dateOK(when.slice(0, 10)) ||
      !Number.isFinite(at) ||
      time(at) !== when.slice(11, 16) ||
      at > now
    )
      bad("日期无效或晚于现在");
    if (!Object.hasOwn(authors, who?.trim()) || !txt || txt.length > 1200)
      bad("需要“对方、本人、助手或转发”及 1–1200 字正文");
    if (hasSecret(txt)) bad("含有私密凭据");
    rows.push({ id: uid(), from: authors[who.trim()], at, text: txt, origin: "import" });
  }
  if (!rows.length) throw Error("没有找到可导入的消息。");
  return rows;
}
export function replyHold(w, c, now = Date.now()) {
  if (c.stopped) return "对方已要求停止联系";
  if (w.paused) return "助手已暂停";
  if (c.mode === "manual" || c.takeUntil > now) return "本人接管中";
  if (!c.assist) return "未允许助手参与";
  if (w.start !== w.end) {
    const hr = +time(now).slice(0, 2);
    if (!(w.start < w.end ? hr >= w.start && hr < w.end : hr >= w.start || hr < w.end))
      return "当前在工作时间外";
  }
  const batch = inbound(c);
  if (!batch.length) return "等待下一条来信";
  if (batch.some((m) => asksStop(m.text) || incomingRisk(m.text) || excluded(c, m)))
    return "本轮需要本人处理";
  if (now - batch.at(-1).at > DAY) return "旧消息请本人复核";
  return "";
}
export function policy(w, c, m, now = Date.now(), rel = relationship(c, now)) {
  const state = memoryState(m, now);
  const deny = (reason, kind = "block") => ({ ok: false, reason, kind });
  if (closed(m)) return deny(stateNames[state]);
  if (m.type === "boundary") return deny("始终避开此话题");
  if (m.type === "private" || privateText([m.text, m.tags, m.key].join(" ")))
    return deny("私人事项，仅本人可见");
  if (collides(c, m)) return deny("同一主题有不同说法，待核实", "review");
  if (state === "pending") return deny("请先确认来源", "review");
  if (state === "review") return deny(m.type === "promise" ? "该由本人跟进了" : "已到复核日", "review");
  if (m.type === "promise") return deny("只提醒本人，不代为承诺");
  if (m.source) {
    const src = c.messages.find((x) => x.id === m.source);
    if (!src || excluded(c, src)) return deny("原消息缺失或不允许使用");
  }
  if (!m.allow || !memoryTypes[m.type].proactive) return deny("仅作背景，不主动提及", "passive");
  if (!words(m.tags).length || forbidden(c, [m.text, m.tags, m.key].join(" "))) return deny("触及交流边界");
  if (!c.mention) return deny("已关闭话题建议");
  const hold = replyHold(w, c, now);
  if (hold) return deny(hold);
  if (rel.stale) return deny("久未联系，先回应眼前的问题");
  if (rel.stage < 1) return deny("初次认识，先不提旧事");
  if (m.used && (m.type === "event" || now - m.used < 30 * DAY)) return deny("近期已经提过");
  if (c.lastMention && now - c.lastMention < DAY) return deny("24 小时内已提过其他话题");
  if (c.skip === latest(c)?.id) return deny("本轮已跳过");
  if (m.type === "event") {
    if (day(now) < m.date) return deny("还没到约定日期", "later");
    return { ok: true, reason: "在事件跟进期内", kind: "event" };
  }
  const batch = norm(
    inbound(c)
      .map((m) => m.text)
      .join(" "),
  );
  const match = words(m.tags).find((t) => batch.includes(t));
  return match
    ? { ok: true, reason: "来信提到“" + match + "”", kind: "topic" }
    : deny("本轮未聊到相关话题", "later");
}
export function suggestion(w, c, now = Date.now()) {
  const rel = relationship(c, now);
  const eligible = c.memories.filter((m) => policy(w, c, m, now, rel).ok);
  return eligible.sort(
    (a, b) => Number(b.type === "event") - Number(a.type === "event") || b.verified - a.verified,
  )[0];
}
export function markMention(w, c, id, now = Date.now()) {
  const m = suggestion(w, c, now);
  if (!m || m.id !== id) throw Error("情况已变化，请重新检查建议。");
  m.used = c.lastMention = now;
  c.draft = null;
}
export function assess(c, m, now = Date.now()) {
  return !closed(m) && (memoryState(m, now) !== "ok" || collides(c, m));
}
export function followups(w, now = Date.now()) {
  const items = [];
  for (const c of w.contacts) {
    const why = replyHold(w, c, now);
    if (
      why === "本轮需要本人处理" ||
      why === "旧消息请本人复核" ||
      (why === "本人接管中" && inbound(c).length)
    )
      items.push({ c, kind: "人工处理", reason: why });
    for (const m of c.memories)
      if (assess(c, m, now))
        items.push({
          c,
          m,
          kind: "记忆复核",
          reason: collides(c, m) ? "内容冲突" : stateNames[memoryState(m, now)],
        });
    const s = suggestion(w, c, now);
    if (s) items.push({ c, m: s, kind: "话题建议", reason: policy(w, c, s, now).reason });
  }
  return items;
}

// Calendar parsing only. Multiple dates, ambiguous times, private content and
// blocked words require a person. A date never implies permission to mention it.
export function explicitDate(text, at) {
  const compact = text.normalize("NFKC");
  if (/昨天|前天|大后天|改期|取消|不用|别提|不去|没空|也许|可能|如果|不一定|待定/.test(compact)) return "";
  const matches = compact.match(
    /(?<!\d)(?:\d{4}年)?\d{1,2}月\d{1,2}[日号]|(?<!\d)\d{4}-\d\d-\d\d(?!\d)|今天|明天|后天|[本这下]周[一二三四五六日天]/g,
  );
  if (matches?.length !== 1) return "";
  const marker = matches[0],
    d = day(at);
  const delta = ["今天", "明天", "后天"].indexOf(marker);
  if (delta !== -1) return addDays(d, delta);
  if (marker[1] === "周") {
    const n = (new Date(d).getUTCDay() + 6) % 7;
    const target = "一二三四五六日".indexOf(marker[2].replace("天", "日"));
    return addDays(d, target - n + (marker[0] === "下" ? 7 : 0));
  }
  const parts = marker.match(/\d+/g);
  if (parts.length === 2) parts.unshift(d.slice(0, 4));
  const date = parts.map((t) => t.padStart(2, "0")).join("-");
  return dateOK(date) ? date : "";
}
export function captureDates(c, rows, now = Date.now()) {
  if (!c.calendar || !c.assist || c.stopped || c.takeUntil > now || c.mode === "manual") return 0;
  const ids = new Set(rows.map((m) => m.id));
  const known = new Set(c.memories.map((m) => m.source)),
    seen = new Set(c.memories.map((m) => norm(m.text)));
  let count = 0;
  for (const m of [...c.messages].reverse()) {
    if (count === 20) break;
    if (
      !ids.has(m.id) ||
      known.has(m.id) ||
      m.from !== "peer" ||
      m.text.length > 200 ||
      incomingRisk(m.text) ||
      excluded(c, m) ||
      asksStop(m.text) ||
      seen.has(norm(m.text))
    )
      continue;
    const date = explicitDate(m.text, m.at);
    if (!date || date < day(now) || date > addDays(day(now), 366)) continue;
    const memory = cleanMemory(
      c,
      { type: "event", text: m.text, source: m.id, date, confirm: false, allow: false },
      now,
    );
    memory.fromDate = true;
    c.memories.unshift(memory);
    count++;
    seen.add(norm(m.text));
  }
  return count;
}
export function calendar(w, now = Date.now()) {
  const today = day(now),
    end = addDays(today, 6);
  const timeline = [];
  for (const c of w.contacts)
    for (const m of c.memories) {
      if (closed(m)) continue;
      const review = memoryDue(m);
      if (m.date && m.date >= today && m.date <= end)
        timeline.push({
          c,
          m,
          when: m.date,
          kind: m.state === "pending" ? "待确认日期" : m.type === "promise" ? "本人约定" : "重要事件",
        });
      else if (review && review >= today && review <= end && m.state === "ok")
        timeline.push({ c, m, when: review, kind: "复核提醒" });
    }
  return timeline.sort((a, b) => a.when.localeCompare(b.when));
}
