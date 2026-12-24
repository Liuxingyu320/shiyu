import {
  DAY,
  uid,
  relationship,
  hasSecret,
  privateText,
  forbidden,
  replyHold,
  latest,
  inbound,
  suggestion,
  day,
  excluded,
  collides,
  memoryState,
} from "./domain.mjs";
export const axes = {
  length: "表达长度",
  emoji: "表情频率",
  question: "提问频率",
  warmth: "温暖程度",
  humor: "幽默程度",
  adapt: "因人调整",
};
export const presets = {
  随性自然: [45, 25, 35, 62, 40, 50],
  温柔体贴: [60, 32, 42, 90, 18, 55],
  活泼开朗: [55, 72, 52, 76, 65, 55],
  简洁直接: [20, 5, 20, 38, 10, 32],
  轻松幽默: [45, 50, 35, 60, 85, 60],
  成熟知性: [75, 10, 32, 68, 15, 45],
};
export const createStyle = (name = "随性自然") => ({
  name,
  values: Object.fromEntries(Object.keys(axes).map((k, i) => [k, presets[name][i]])),
  locks: [],
  phrase: "",
  noWords: "",
});
export const styleOf = (w) => w.versions.at(-1).style;
const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
const average = (xs) => xs.reduce((s, x) => s + x, 0) / (xs.length || 1);
export const statKeys = ["length", "emoji", "question"];
export function metrics(rows) {
  const n = rows.length || 1;
  return {
    length: average(rows.map((m) => Array.from(m.text).length)),
    emoji: (100 * rows.filter((m) => /\p{Extended_Pictographic}/u.test(m.text)).length) / n,
    question: (100 * rows.filter((m) => /[?？]/.test(m.text)).length) / n,
  };
}
export const learnable = (m) =>
  m.from === "me" &&
  !privateText(m.text) &&
  !/(?:https?:\/\/|转发|复制此|^引用|^@|^回复.+[:：])/.test(m.text);
export function learn(contacts, since = 0) {
  const groups = [],
    holdouts = [],
    counts = new Map();
  for (const c of contacts) {
    if (!c.learning || c.stopped) continue;
    const samples = c.messages.filter((m) => m.at >= since && learnable(m) && !excluded(c, m));
    if (!samples.length) continue;
    if (samples.length >= 4) holdouts.push({ contact: c.name, msg: samples.pop() });
    for (const m of samples)
      for (const word of new Set(
        m.text.match(
          /哈{2,}|嘿嘿|好呀|可以呀|没事|好嘞|嗯嗯|行呀|好呢|确实|真的|好哇|辛苦啦|好啊|好吧|好啦|[啦呀嘛呢哦哇嗯喔]/g,
        ) || [],
      ))
        counts.set(word, (counts.get(word) || 0) + 1);
    groups.push({ id: c.id, name: c.name, n: samples.length, ...metrics(samples) });
  }
  const n = groups.reduce((a, x) => a + x.n, 0);
  const stats = Object.fromEntries(statKeys.map((k) => [k, Math.round(average(groups.map((g) => g[k])))]));
  return {
    n,
    stats,
    groups,
    holdouts,
    terms: [...counts]
      .sort((a, b) => b[1] - a[1])
      .filter(([, v]) => v > 1)
      .slice(0, 6),
    ready: n >= 6,
  };
}
export function propose(before, report) {
  if (!report.ready) throw Error("至少需要 6 条可学习的本人原创消息，不含留出的回放样本。");
  const result = structuredClone(before);
  result.name = "我的说话风格";
  for (const k of statKeys)
    if (!before.locks.includes(k))
      result.values[k] = clamp(k === "length" ? report.stats.length * 3 : report.stats[k]);
  return result;
}
export function saveStyle(w, style, reason, now = Date.now()) {
  if (
    !style.name.trim() ||
    style.name.length > 36 ||
    privateText(style.name + " " + style.phrase + " " + style.noWords)
  )
    throw Error("模板需要简短的名称，请勿包含隐私。");
  w.versions.push({ id: uid(), style: structuredClone(style), reason, at: now });
  for (const c of w.contacts) c.draft = null;
}
export function adapt(style, c, now = Date.now()) {
  const rel = relationship(c, now),
    values = { ...style.values };
  const allowed = c.learning && !c.stopped ? c.messages : [];
  const self = allowed.filter((m) => learnable(m) && !excluded(c, m) && m.at >= now - 90 * DAY);
  const peers = allowed.filter((m) => m.from === "peer" && !excluded(c, m) && m.at >= now - 90 * DAY);
  const a = metrics(self.slice(-40)),
    b = metrics(peers.slice(-40));
  const cap =
    c.learning && !rel.stale && peers.length >= 3 && self.length >= 3
      ? Math.round(([0, 8, 16, 22][rel.stage] * values.adapt) / 100)
      : 0;
  const targets = {
    length: (a.length * 0.8 + b.length * 0.2) * 3,
    emoji: a.emoji * 0.8 + b.emoji * 0.2,
    question: a.question,
  };
  for (const k of statKeys)
    if (!style.locks.includes(k)) {
      values[k] = clamp(values[k] + Math.min(cap, Math.max(-cap, targets[k] - values[k])));
    }
  if (c.tone === "short" && !style.locks.includes("length")) values.length = Math.min(25, values.length);
  if (c.tone === "quiet") {
    if (!style.locks.includes("emoji")) values.emoji = 0;
    if (!style.locks.includes("question")) values.question = 0;
  }
  return { values, cap, samples: c.learning ? self.length : 0 };
}
export function simulate(style, input, values = style.values, variant = 0) {
  if (privateText(input)) return "这条请本人判断。";
  const v = values;
  const heads =
    v.warmth >= 70
      ? ["好呀，听你说。", "嗯嗯，我在听。"]
      : v.humor > 60
        ? ["哈哈，有点意思。", "这个开场挺有趣。"]
        : ["嗯，听到了。", "好呀，我在。"];
  if (/[?？]$/.test(input.trim()) && !style.phrase) {
    let text = (v.warmth >= 70 ? "嗯嗯，" : "") + (variant % 2 ? "我还得确认一下。" : "这个我还不太确定。");
    if (v.emoji >= 40) text += " 🙂";
    if (style.noWords.split(/[，,、\s]+/).some((x) => x && text.includes(x)))
      return "请自行编写，示例含有禁用表达。";
    return text;
  }
  let str = style.phrase || heads[variant % 2];
  if (v.length >= 34) str += v.warmth >= 60 ? "谢谢你跟我分享。" : "我也想多听一点。";
  if (v.length > 68) str += "慢慢说就好，不着急。";
  if (v.question >= 40) str += "你想从哪儿聊起？";
  if (v.emoji >= 40) str += variant % 2 ? " 🌿" : " 😊";
  if (
    style.noWords
      .split(/[，,、\s]+/)
      .filter(Boolean)
      .some((k) => str.includes(k))
  )
    return "请自行编写，示例含有禁用表达。";
  return str;
}
export function draftFor(w, c, useId = "", now = Date.now(), variant = 0, once = "", batchSize = 1) {
  const why = replyHold(w, c, now);
  if (why) throw Error(why);
  const s = styleOf(w),
    a = adapt(s, c, now),
    m = useId ? suggestion(w, c, now) : null;
  if (useId && m?.id !== useId) throw Error("该话题当前不可用，请重新查看建议。");
  if (once) Object.assign(a.values, feedbackValues(s, once));
  const input = inbound(c)
    .slice(-batchSize)
    .map((m) => m.text)
    .join("\n");
  let text = simulate(s, input, a.values, variant);
  if (m) {
    const tag = m.tags.split("、")[0];
    if (a.values.question === 0) text += " 你之前说的" + tag + "，我还记得。";
    else
      text +=
        m.type === "event"
          ? " 对了，之前说的" + tag + "，最近怎么样？"
          : " 说到" + tag + "，最近有什么新发现吗？";
  }
  if (
    forbidden(c, text) ||
    privateText(text) ||
    s.noWords.split(/[，,、\s]+/).some((x) => x && text.includes(x))
  )
    throw Error("草稿触及交流边界，请本人处理。");
  return {
    id: uid(),
    at: now,
    contact: c.id,
    target: latest(c).id,
    version: w.versions.at(-1).id,
    memory: m?.id || "",
    text,
    variant,
    once,
  };
}
export function validDraft(w, c, now = Date.now()) {
  const d = c.draft;
  return (
    !!d &&
    d.contact === c.id &&
    d.target === latest(c)?.id &&
    w.versions.at(-1).id === d.version &&
    !replyHold(w, c, now) &&
    day(d.at) === day(now) &&
    (!d.memory || suggestion(w, c, now)?.id === d.memory)
  );
}
// A typed reply is scoped to this contact, latest incoming message and style.
// Returning to the same contact must never apply it to a later message.
export function draftTicket(w, c, now = Date.now()) {
  if (validDraft(w, c, now)) return c.draft.id;
  if (replyHold(w, c, now)) return "";
  return ["local", c.id, latest(c).id, w.versions.at(-1).id, day(now)].join(".");
}
export function saveDraftText(w, c, text, ticket, now = Date.now()) {
  if (!ticket || draftTicket(w, c, now) !== ticket) throw Error("草稿已失效，请重新试写。");
  if (!text.trim() || text.length > 500 || hasSecret(text) || forbidden(c, text))
    throw Error("请检查长度、隐私凭据和该联系人的交流边界。");
  const base = validDraft(w, c, now)
    ? c.draft
    : {
        id: uid(),
        contact: c.id,
        target: latest(c).id,
        at: now,
        version: w.versions.at(-1).id,
        memory: "",
        variant: 0,
        once: "",
      };
  c.draft = { ...base, text, edited: true };
}
export function sevenDays(c, now = Date.now()) {
  const recent = c.messages.filter((m) => m.at >= now - 7 * DAY);
  return {
    n: recent.length,
    mine: recent.filter((m) => m.from === "me").length,
    peer: recent.filter((m) => m.from === "peer").length,
    topics: c.memories
      .filter(
        (m) =>
          m.at >= now - 7 * DAY &&
          memoryState(m, now) === "ok" &&
          !collides(c, m) &&
          !["boundary", "private"].includes(m.type) &&
          (!m.source || c.messages.some((x) => x.id === m.source && !excluded(c, x))) &&
          !privateText(m.text) &&
          !forbidden(c, m.text),
      )
      .map((m) => m.text)
      .slice(0, 3),
  };
}

export function feedbackValues(style, feedback) {
  const change =
    feedback === "short" ? { length: 25 } : feedback === "quiet" ? { emoji: 0, question: 0 } : null;
  if (!change) throw Error("请选择有效的调整方式。");
  if (Object.keys(change).some((k) => style.locks.includes(k)))
    throw Error("涉及已锁定的参数，请先在助手性格中解锁。");
  return change;
}
export function applyFeedback(w, c, ticket, feedback, scope, now = Date.now()) {
  if (!validDraft(w, c, now) || ticket !== c.draft.id) throw Error("原草稿已失效，请先重新生成。");
  const { memory, variant } = c.draft;
  const base = styleOf(w),
    change = feedbackValues(base, feedback);
  if (scope === "person") c.tone = feedback;
  else if (scope === "global") {
    const next = structuredClone(base);
    Object.assign(next.values, change);
    saveStyle(w, next, feedback === "short" ? "草稿反馈 · 更简短" : "草稿反馈 · 少问少表情", now);
  } else if (scope !== "once") throw Error("调整范围无效。");
  c.draft = draftFor(w, c, memory, now, variant + 1, scope === "once" ? feedback : "");
}

// A run is unique to one active seat in one tab. A reload cannot claim another run.
// Jobs store message IDs only. Text is read from the target contact at draft time.
const mergeQuiet = 3000,
  mergeLimit = 10000;
function closingLine(text) {
  return /^(?:晚安|拜拜|再见|回头聊|先这样吧?|改天聊|下次聊|不用回了|不用回复了)[呀啦啊哦～~！!。\s]*$/.test(
    text.trim(),
  );
}
export function planDraft(w, c, row, run, now = Date.now()) {
  const previous = c.job;
  c.job = null;
  if (
    !run ||
    row?.origin !== "local" ||
    row.from !== "peer" ||
    row.id !== latest(c)?.id ||
    c.mode !== "auto" ||
    c.draft ||
    replyHold(w, c, now) ||
    closingLine(row.text)
  )
    return;
  const prior = c.messages.at(-2);
  const merge =
    previous &&
    !previous.reason &&
    previous.run === run &&
    previous.contact === c.id &&
    previous.target === prior?.id &&
    previous.version === w.versions.at(-1).id &&
    now >= previous.last &&
    now < previous.due;
  const start = merge ? previous.start : now;
  c.job = {
    id: uid(),
    contact: c.id,
    run,
    target: row.id,
    version: w.versions.at(-1).id,
    ids: merge ? [...previous.ids, row.id] : [row.id],
    start,
    last: now,
    due: Math.min(now + mergeQuiet, start + mergeLimit),
  };
}

// Check eligibility again after the delay and after the seat was verified.
export function jobBlock(w, c, run, now = Date.now()) {
  const job = c.job;
  if (!job || job.contact !== c.id || job.target !== latest(c)?.id || job.version !== w.versions.at(-1).id)
    return "对话或性格模板已变化";
  if (job.reason) return job.reason;
  if (job.run !== run) return "上次会话的任务，请本人复核";
  if (now < job.last || now - job.due > 60_000 || day(job.last) !== day(now)) return "任务已超时，请本人复核";
  if (c.mode !== "auto" || c.draft) return "拟稿方式已变化";
  const hold = replyHold(w, c, now);
  if (hold) return hold;
  const rows = c.messages.slice(-job.ids.length);
  if (
    !job.ids.length ||
    rows.length !== job.ids.length ||
    rows.some(
      (m, i) =>
        m.id !== job.ids[i] ||
        m.from !== "peer" ||
        m.origin !== "local" ||
        m.at <= (c.resumedAt || 0) ||
        excluded(c, m),
    )
  )
    return "来信已变化，请本人复核";
  if (closingLine(latest(c).text)) return "对话已结束";
  return "";
}
export function draftJobs(w, run) {
  if (!w || w.paused) return [];
  return w.contacts
    .map((c) => c.job)
    .filter((j) => j && j.run === run && !j.reason)
    .sort((a, b) => a.due - b.due || a.start - b.start || a.last - b.last);
}
export function reconcileJobs(w, run, now = Date.now()) {
  for (const c of w.contacts) {
    if (!c.job) continue;
    if (c.draft || latest(c)?.id !== c.job.target) {
      c.job = null;
    } else if (c.job.run === run && !c.job.reason) {
      const reason = jobBlock(w, c, run, now);
      if (reason) c.job.reason = "上一轮拟稿已取消";
    }
  }
}
export function finishDraft(w, run, task, now = Date.now(), { writing = false, withTopic = false } = {}) {
  const c = w.contacts.find((x) => x.id === task.contact);
  if (!c?.job || c.job.id !== task.id || c.job.run !== run || c.job.reason || c.job.due > now) return false;
  const job = c.job;
  const reason = jobBlock(w, c, run, now) || (writing ? "已有手写内容，请本人处理" : "");
  if (reason) {
    job.reason = reason;
    return false;
  }
  try {
    // Topics are explicitly enabled for the isolated practice scenario only.
    const memory = withTopic ? suggestion(w, c, now)?.id || "" : "";
    const d = draftFor(w, c, memory, now, 0, "", job.ids.length);
    c.draft = { ...d, autoCount: job.ids.length };
    c.job = null;
    return true;
  } catch {
    job.reason = "本轮试写未完成，请本人处理";
    return false;
  }
}
export function flowStatus(w, c, run, enabled = true, now = Date.now()) {
  const last = latest(c);
  const manual = (reason) => ({ kind: "manual", label: "需本人处理", reason });
  const idle = (label, reason) => ({ kind: "idle", label, reason });
  if (c.stopped) return idle("停止联系", "需重新确认意愿");
  if (!last || !inbound(c).length)
    return idle(
      last && ["me", "assistant"].includes(last.from) ? "已回应" : "暂无新来信",
      c.takeUntil > now ? "本人接管中" : "等待下一条来信",
    );
  if (c.mode === "manual" || c.takeUntil > now) return manual("本人接管中");
  if (!enabled) return manual("授权不可用");
  if (w.paused) return manual("助手已暂停");
  if (!c.assist) return manual("未允许助手参与");
  if (validDraft(w, c, now))
    return {
      kind: "ready",
      label: "已有草稿",
      reason: c.draft.edited ? "本人已保存" : c.draft.autoCount ? "自动拟稿完成" : "已生成本地草稿",
      count: c.draft.autoCount,
    };
  const hold = replyHold(w, c, now);
  if (hold === "本轮需要本人处理") {
    const batch = inbound(c);
    if (batch.some((m) => excluded(c, m))) return manual("涉及隐私或交流边界");
    if (batch.some((m) => /见面|见一面|约个时间/.test(m.text))) return manual("涉及见面安排");
    return manual("请核对本轮来信");
  }
  if (hold) return manual(hold);
  if (c.job && c.job.target === last.id) {
    const reason = jobBlock(w, c, run, now);
    if (reason) return manual(reason);
    return {
      kind: "waiting",
      label: c.job.due > now ? "合并来信" : "等待拟稿",
      reason: "自动拟稿",
      count: c.job.ids.length,
      due: c.job.due,
    };
  }
  if (closingLine(last.text)) return idle("对话已结束", "不再自动接话");
  if (last.origin === "import") return idle("历史记录", "不会自动拟稿");
  return idle("待回复", c.mode === "auto" ? "只自动处理新来信" : "可打开对话试写");
}
