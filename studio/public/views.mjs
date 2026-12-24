import {
  icon,
  esc,
  selected,
  checked,
  disabled,
  brand,
  assistantMark,
  waterside,
  avatar,
  btn,
  ib,
  pill,
  empty,
  callout,
  heading,
  menuItem,
  options,
  field,
  select,
  input,
  check,
  area,
} from "./ui.mjs";
import {
  DAY,
  day,
  time,
  gapDays,
  relationship,
  stages,
  latest,
  memoryState,
  memoryTypes,
  stateNames,
  memoryDue,
  assess,
  collides,
  policy,
  replyHold,
  suggestion,
  followups,
  closed,
  inbound,
  privateText,
  excluded,
  forbidden,
  calendar,
  addDays,
} from "./domain.mjs";
import {
  axes,
  presets,
  styleOf,
  adapt,
  learn,
  flowStatus,
  validDraft,
  draftTicket,
  simulate,
  sevenDays,
  propose,
} from "./style-engine.mjs";
export const stamp = (t) => day(t).slice(5).replace("-", "/") + " " + time(t);
const relative = (t, now = Date.now()) =>
  gapDays(t, now) === 0 ? time(t) : gapDays(t, now) === 1 ? "昨天" : day(t).slice(5).replace("-", "/");
const shortDay = (t) => t?.replace(/^(\d{4})-0?(\d+)-0?(\d+)/, "$2月$3日") || "";
const sourceLabels = { me: "本人", peer: "对方", assistant: "助手", other: "转发" };
export const usable = (s) => s.seat?.state === "可用" && !s.offline;
export const whyNot = (s) =>
  s.offline
    ? "暂时连不上本机授权服务。请检查服务，重新核验后再试。"
    : "该名额" + (s.seat?.state || "未分配") + "，授权恢复后可继续使用助手。";
export const contactOf = (s) => s.w?.contacts.find((x) => x.id === s.contact);
export function appView(s) {
  const w = s.w,
    seat = s.seat,
    active = s.page,
    ok = usable(s),
    q = w ? followups(w).filter((t) => ok || t.kind !== "话题建议") : [];
  const nav = (id, label, g, n = 0) => menuItem(id, g, label, id === active, n);
  const navBody = `<aside class="sidebar" aria-label="主导航">
    <div class="topbrand">${brand}${ib("toggleNav", "关闭导航", "close", "", "phoneonly")}</div>
    <label class="spacepick"><span aria-hidden="true">${assistantMark(34, seat?.label)}<span><b>${esc(seat?.label || "暂无名额")}</b><small>${esc(seat?.state === "可用" ? seat.binding || "本地助手" : seat?.state || "尚未分配")}</small></span>${icon("swap", 15)}</span>
    <select id="space" aria-label="选择助手名额">${s.account.seats.map((t) => `<option value="${t.id}"${selected(t.id, seat?.id)}>${esc(t.label)}${t.state === "可用" ? "" : " · " + t.state}</option>`).join("") || "<option>暂无名额</option>"}</select></label>
    <nav><div class="navhint">工作区</div>
    ${nav("recent", "最近聊天", "talk")}
    ${nav("people", "通讯录", "contacts")}
    ${nav("queue", "消息中心", "task", s.practice ? 0 : q.length)}
    ${window.shiyuDesktop ? '<button class="menuitem" data-act="desktop">' + icon("panel", 19) + '<span>单账号联调</span></button>' : ""}
    ${window.shiyuDesktop?.dual && s.account.customer.id === "sample" ? '<button class="menuitem" data-act="dual">' + icon("stack", 19) + '<span>双开演练</span></button>' : ""}
    ${nav("calendar", "记忆日历", "calendar")}
    <div class="navhint second">我的助手</div>
    ${nav("style", "助手性格", "sliders")}
    ${nav("learn", "历史学习", "book")}
    ${nav("account", "账号与授权", "shield")}</nav>
    <div class="grow"></div>
    ${w ? `<div class="guide-nav">${nav("setup", "使用引导", "compass")}</div>` : ""}
    <div class="sidefoot">
      ${
        w
          ? `<div class="health"><i class="dot ${ok && !w.paused ? "" : "off"}"></i>${!ok ? "授权不可用" : w.paused ? "已暂停" : "本地草稿模式"}</div>
      ${btn("pause", w.paused ? "恢复助手" : "暂停助手", w.paused ? "play" : "pause", "ghost", "", !ok)}`
          : ""
      }
      <div class="identity"><div class="monogram">${esc(s.account.customer.label[0])}</div><div><b>${esc(s.account.customer.label)}</b><small>${s.account.customer.id === "sample" ? "演示账号" : "本地试用"}</small></div>
      ${ib("logout", "退出登录", "logout")}</div>
    </div></aside>`;
  let main;
  if (active === "account" || !w) main = accountView(s);
  else if (active === "setup") main = setupView(s);
  else if (active === "people" || active === "recent") main = people(s, q);
  else if (active === "queue") main = queue(s, q);
  else if (active === "calendar") main = calendarView(s);
  else if (active === "learn") main = learning(s);
  else main = stylePage(s);
  return `<div class="shell ${s.mobileNav ? "openNav" : ""}"><header class="mobilebar">${ib("toggleNav", "打开导航", "menu")}${brand}<span>${esc(seat?.label || "本地工作区")}</span></header>
    ${navBody}<div data-act="toggleNav" class="veil"></div><main class="main">${!ok && active !== "account" && seat ? callout(whyNot(s), "warn") : ""}${main}</main></div>`;
}
function setupView(s) {
  const c = contactOf(s),
    w = s.w;
  const step = (number, title, description, actions) =>
    `<section class="setup-step"><span class="step-no">${number}</span>
      <div class="grow"><h2>${title}</h2>${description}</div><div class="actions">${actions}</div>
    </section>`;
  const next =
    c && latest(c)
      ? btn("openChat", "打开对话", "talk", "primary", c.id)
      : btn("page", "进入通讯录", "contacts", "primary", "people");
  return `<div class="scroll page setup-page" id="scroll">
    ${heading("使用引导", "当前助手的联系人和草稿保存在这个浏览器中。", next)}
    <section class="panel setup-sheet">
      <div class="guide-banner"><div>${assistantMark(42, s.seat.label)}
      <span><b>${esc(s.seat.label)}</b><small>本机试用 · 仅使用虚构或脱敏资料</small></span></div>${waterside}</div>
      ${step(
        1,
        "核对助手名额",
        `<p>${esc(s.seat.binding || "等待管理端绑定")} · ${esc(s.seat.state)} · ${day(s.seat.until)} 到期</p>`,
        btn("page", "账号与授权", "shield", "outlined", "account"),
      )}
      ${step(
        2,
        c ? "选择联系人并导入本地记录" : "还没有联系人",
        c
          ? `<div class="row wrap"><select id="setupContact" aria-label="选择要设置的联系人">${w.contacts.map((x) => `<option value="${x.id}"${selected(x.id, c.id)}>${esc(x.name)}</option>`).join("")}</select><small>${c.messages.length} 条本地记录</small></div>`
          : "<p>先添加一位联系人，再导入本人有权使用的聊天记录。</p>",
        c
          ? btn("import", "导入记录", "cloud") + btn("entry", "录入消息", "plus")
          : btn("personNew", "添加联系人", "plus", "primary"),
      )}
      ${step(
        3,
        "设定基础性格",
        `<p>当前为「${esc(styleOf(w).name)}」。可以直接调节语气，也可以选择本人的历史表达来学习。</p>`,
        btn("page", "助手性格", "sliders", "outlined", "style") +
          btn("page", "历史学习", "book", "outlined", "learn"),
      )}
      ${step(
        4,
        "选择助手参与方式",
        c
          ? `<p>${esc(c.name)} · ${esc(statusOf(s, c))}。可以按联系人选择手动处理或本地拟稿。</p>`
          : "<p>添加联系人后，可以分别设置拟稿、记忆和学习权限。</p>",
        btn("profile", "关系设置", "user", "outlined", "", !c),
      )}
    </section>
    ${callout("此版本不连接他趣或 Muse，不会自动读取真实消息或对外发送。", "quiet")}
  </div>`;
}
export function recentContacts(w) {
  return w.contacts.filter((c) => latest(c)).sort((a, b) => latest(b).at - latest(a).at);
}
function preview(c, m) {
  if (excluded(c, m)) return "已隐藏消息内容";
  const prefix = { me: "我：", assistant: "助手：", other: "转发：", peer: "" };
  return (prefix[m.from] || "") + m.text;
}
function statusOf(s, c) {
  if (c.stopped) return "停止联系";
  if (c.mode === "manual" || c.takeUntil > Date.now()) return "本人接管";
  if (!usable(s)) return "授权不可用";
  if (s.w.paused) return "助手已暂停";
  if (!c.assist) return "未开启助手";
  if (c.job) {
    const progress = flowStatus(s.w, c, s.run);
    if (progress.kind === "waiting") return progress.label + " · " + progress.count + " 条";
    if (progress.kind === "manual") return progress.reason;
  }
  if (validDraft(s.w, c)) return "已有草稿";
  return replyHold(s.w, c) || (c.mode === "auto" ? "自动拟稿" : "按需拟稿");
}
export function persons(s, q = followups(s.w)) {
  const recent = s.page === "recent";
  const contacts = recent ? recentContacts(s.w) : s.w.contacts;
  if (!s.w.contacts.length)
    return empty(
      "还没有联系人",
      "先添加一位联系人，再录入本地消息。",
      btn("personNew", "新建第一位联系人", "plus", "primary"),
    );
  if (!contacts.length)
    return empty(
      "还没有聊天",
      "选择联系人，录入或导入授权记录。",
      btn("page", "打开通讯录", "contacts", "soft", "people"),
    );
  const todo = new Set(q.filter((t) => t.kind !== "话题建议").map((t) => t.c.id));
  const visible = contacts.filter(
    (c) =>
      (s.filter === "all" ||
        (s.filter === "review"
          ? todo.has(c.id)
          : c.mode === "manual" || c.takeUntil > Date.now() || c.stopped)) &&
      [c.name, c.label, c.alias].join(" ").toLowerCase().includes(s.search.trim().toLowerCase()),
  );
  return visible.length
    ? visible
        .map((c) => {
          const l = latest(c),
            pending = todo.has(c.id),
            taken = c.mode === "manual" || c.takeUntil > Date.now(),
            r = recent ? null : relationship(c);
          const tip = c.stopped
            ? "停止联系"
            : taken
              ? "本人接管"
              : recent
                ? ""
                : r.stale
                  ? "久未联系"
                  : stages[r.stage];
          const flag = recent && (tip || (usable(s) && validDraft(s.w, c) ? "草稿" : ""));
          return `<button class="person ${c.id === s.contact ? "chosen" : ""}" data-act="person" data-id="${c.id}" aria-pressed="${s.contact === c.id}">
      ${avatar(c, 44)}<span class="person-body"><span class="nameline"><strong>${esc(c.name)}</strong>${pending ? '<i title="有待处理事项" aria-label="有待处理事项" class="attention"></i>' : ""}<small>${l ? relative(l.at) : ""}</small></span>
      <span class="subline">${flag ? `<b class="preview-flag">[${flag}] </b>` : ""}${recent ? esc(preview(c, l)) : esc(tip + (c.label ? " · " + c.label : ""))}</span></span></button>`;
        })
        .join("")
    : empty("没有匹配的联系人", "换一个关键词或筛选条件。", btn("resetSearch", "显示全部", "", "soft"));
}
function people(s, q) {
  const w = s.w,
    recent = s.page === "recent",
    c = contactOf(s),
    tabs = { overview: "关系与记忆", chat: "聊天记录", draft: "回复草稿" };
  return `<div class="people ${recent ? "recent" : "address"} ${s.detail ? "detail" : ""}">
    <section class="directory"><div class="listhead">
    <div class="row"><h1>${recent ? "最近聊天" : "通讯录"}</h1><span class="count">${recent ? recentContacts(w).length : w.contacts.length}</span><span class="grow"></span>${ib("personNew", "添加联系人", "plus", "", "add-person")}</div>
          <label class="search">${icon("search", 18)}<input type="search" id="search" aria-label="搜索联系人" placeholder="搜索姓名或备注" value="${esc(s.search)}"></label>
      <div class="filters">${Object.entries({ all: "全部", review: "待处理", human: "已接管" })
        .map(([k, v]) => btn("filter", v, "", s.filter === k ? "chip selected" : "chip", k))
        .join("")}</div>
      </div><div class="listbody" id="listbody">${persons(s, q)}</div>
      <div class="listfoot">${icon("lock", 15)}仅保存在此浏览器</div></section>
    ${
      recent
        ? c && latest(c)
          ? conversation(s, c)
          : `<div class="personal">${empty("选择一段对话", "在通讯录选择联系人，导入已有记录或录入新消息。")}</div>`
        : c
          ? `<section class="personal">
      <div class="profile">
        <div class="row profile-top">${ib("directory", "返回联系人", "left", "", "directoryback")}
        ${avatar(c, 55)}
        <div class="pname"><div class="row"><h1>${esc(c.name)}</h1>${c.label ? pill(c.label) : ""}
        ${c.stopped ? pill("停止联系", "red") : c.mode === "manual" || c.takeUntil > Date.now() ? pill("本人接管", "amber") : !c.assist ? pill("未授权", "amber") : ""}</div>
        <div class="byline">${c.alias ? esc(c.alias) + " · " : ""}${latest(c) ? "最近消息 " + relative(latest(c).at) : "暂无聊天记录"}</div></div>
        <div class="actions">${latest(c) ? btn("openChat", "查看对话", "talk", "primary", c.id) : btn("import", "导入记录", "cloud", "primary")}${btn("profile", "关系设置", "sliders")}${btn("take", c.mode === "manual" || c.takeUntil > Date.now() || c.stopped ? "接管设置" : "人工接管", "user", "soft")}</div>
        </div>
        <nav class="tabs">${Object.entries(tabs)
          .map(
            ([k, v]) =>
              `<button data-act="tab" data-id="${k}" aria-pressed="${s.tab === k}">${v}${k === "chat" ? `<small>${c.messages.length}</small>` : ""}</button>`,
          )
          .join("")}</nav>
      </div>
      <div class="scroll" id="scroll">${s.tab === "overview" ? overview(s, c) : s.tab === "chat" ? chat(s, c) : draft(s, c)}</div></section>`
          : `<div class="personal">${empty("从第一位联系人开始", "授权录入的历史记录只在当前工作区使用。")}</div>`
    }
  </div>`;
}
function conversation(s, c) {
  const w = s.w,
    state = statusOf(s, c);
  const hold = usable(s) ? replyHold(w, c) : whyNot(s);
  const d = !hold && validDraft(w, c) ? c.draft : null;
  const rows = c.messages.slice(-s.pageSize);
  const taken = c.stopped || c.mode === "manual" || c.takeUntil > Date.now();
  const rel = relationship(c);
  const memories = c.memories.filter((m) => !closed(m));
  const proposed = usable(s) ? suggestion(w, c) : null;
  const shown = memories
    .filter(
      (m) =>
        ["interest", "fact", "topic", "event"].includes(m.type) &&
        !privateText(m.text) &&
        !forbidden(c, m.text) &&
        !assess(c, m) &&
        m.id !== proposed?.id &&
        (!m.source || c.messages.some((msg) => msg.id === m.source && !excluded(c, msg))),
    )
    .slice(0, 2);
  return `<section class="personal conversation ${s.hideProfile ? "compact-chat" : ""}">
    <div class="thread">
      <header class="thread-head">
        ${ib("directory", "返回最近聊天", "left", "", "directoryback")}
        <div class="thread-name pname">
          <div class="row"><h1>${esc(c.name)}</h1>${c.label ? pill(c.label) : ""}</div>
          <div class="thread-status ${hold ? "held" : ""}">${icon(hold ? "clock" : "spark", 14)}<span>${esc(state)}</span></div>
        </div>
        <div class="actions">
          ${btn("take", taken ? "接管设置" : "人工接管", "user", taken ? "soft" : "outlined")}
          ${ib("historyView", "查看聊天记录", "history", c.id, "history-link")}
          <button type="button" data-act="toggleProfile" aria-label="联系人资料" title="联系人资料" aria-pressed="${!s.hideProfile}" class="ib profile-toggle">${icon("panel", 20)}</button>
          ${ib("addressView", "查看关系与记忆", "contacts", c.id, "profile-link")}
        </div>
      </header>
      <div class="scroll timeline" id="scroll" data-thread="${c.id}" data-last="${latest(c).id}" role="region" aria-label="聊天内容" tabindex="0">
        ${rows.length < c.messages.length ? btn("more", "加载更早记录", "history", "textbtn") : ""}
        ${rows
          .map((m, i) => {
            const me = m.from === "me" || m.from === "assistant";
            const stampDate = day(m.at),
              yesterday = addDays(day(), -1);
            const date =
              stampDate === day()
                ? "今天"
                : stampDate === yesterday
                  ? "昨天"
                  : stampDate.slice(0, 4) === day().slice(0, 4)
                    ? shortDay(stampDate)
                    : stampDate;
            return `${!i || day(rows[i - 1].at) !== stampDate ? `<div class="dayline"><span>${date}</span></div>` : ""}
          <div class="line-message ${me ? "outgoing" : ""}" data-msg="${m.id}">
            ${me ? (m.from === "assistant" ? assistantMark(35) : `<span class="my-icon" aria-hidden="true">${esc(Array.from(s.account.customer.label)[0])}</span>`) : avatar(c, 35)}
            <div class="speech">
              <div class="msg-meta"><span>${esc(m.from === "peer" ? c.name : sourceLabels[m.from])}</span><time>${time(m.at)}</time>${m.excluded ? "<small>已排除学习</small>" : ""}</div>
              <div class="bubble-row"><p>${esc(m.text)}</p>${ib("remember", "把这条消息记下来", "bookmark", m.id)}</div>
            </div>
          </div>`;
          })
          .join("")}
      </div>
      <section class="compose" aria-label="本地回复草稿">
        <div class="compose-top">
          <span>${icon("writing", 17)}回复草稿</span>
          ${btn("adapt", styleOf(w).name, "sliders", "textbtn tone-link")}
          ${btn("entry", "录入消息", "plus", "textbtn subtle")}
          ${ib("import", "导入聊天记录", "cloud")}
        </div>
        ${
          hold
            ? callout(hold, "warn")
            : `<textarea id="editor" rows="2" aria-label="回复草稿" placeholder="写下回复，或让助手试写一句…" maxlength="500" data-ticket="${esc(draftTicket(w, c))}">${esc(d?.text || "")}</textarea>`
        }
        <div class="compose-foot">
          <small>${icon("lock", 14)}<span id="composeState" role="status">本地草稿 · 不会发送</span></small>
          ${d ? ib("feedback", "调整语气", "settings", d.id) : ""}
          ${btn("generate", d ? "换一种" : "生成草稿", "spark", "soft", "", !!hold)}
          ${btn("saveDraft", "保存草稿", "check", "primary", "", !d)}
        </div>
      </section>
    </div>
    <aside class="inspector scroll" aria-label="当前联系人资料">
      <div class="profile-cover">${waterside}${avatar(c, 70)}</div>
      <div class="inspector-name"><h2>${esc(c.name)}</h2>${ib("profile", "关系设置", "edit")}</div>
      <div class="inspector-label">${esc(c.alias || c.label || "联系人")}<span>·</span>${stages[rel.stage]}</div>
      <div class="profile-counts">
        <button data-act="historyView" data-id="${c.id}"><strong>${c.messages.length}</strong><span>消息</span></button>
        <button data-act="stageInfo"><strong>${rel.days}</strong><span>互动日</span></button>
        <button data-act="addressView" data-id="${c.id}"><strong>${memories.length}</strong><span>记忆</span></button>
      </div>
      ${suggestionCard(s, c)}
      <section class="glance">
        <div class="row"><h2>记忆档案</h2><span class="grow"></span>${btn("addressView", "查看全部", "right", "textbtn", c.id)}</div>
        ${shown.map((m) => `<button data-act="memory" data-id="${m.id}" class="glance-item"><span class="tile ${m.type}">${icon(memoryTypes[m.type].icon, 16)}</span><span><b>${memoryTypes[m.type].name}</b><span>${esc(m.text)}</span></span></button>`).join("") || `<p class="muted">暂无可预览的已确认记忆。</p>`}
        ${btn("memNew", "添加记忆", "plus", "textbtn")}
      </section>
    </aside>
  </section>`;
}
function overview(s, c) {
  const rel = relationship(c),
    todo = c.memories.filter((m) => assess(c, m)).length;
  return `<div class="content">
    <section class="panel stagebox">
      <div class="row"><h2>熟悉程度</h2>${pill(stages[rel.stage], "green")}
      ${rel.stale ? pill("久未联系", "amber") : ""}
      <button type="button" class="reason" data-act="stageInfo">${rel.turns} 轮交流 <span>·</span> ${rel.days} 个互动日 ${icon("info", 15)}</button></div>
      <div class="steps">${stages.map((stage, i) => `<div class="step ${i < rel.stage ? "done" : i === rel.stage ? "current" : ""}"><div class="node">${i < rel.stage ? icon("check", 13) : i === rel.stage ? "<b></b>" : ""}</div><span>${stage}</span></div>`).join("")}</div>
      ${rel.stale || c.pin !== null ? `<p class="stage-note">${rel.stale ? "已超过 30 天没有双向交流，暂不提旧事。" : ""}${c.pin !== null ? " 阶段已手动锁定。" : ""}</p>` : ""}
    </section>
    <div class="columns">
      <section class="panel memories">
        <div class="row"><h2>记忆档案</h2><span class="count">${c.memories.filter((m) => !closed(m)).length}</span><span class="grow"></span>${ib("toggleMemSearch", s.showMemSearch ? "收起记忆搜索" : "搜索当前记忆", s.showMemSearch ? "close" : "search")}${btn("memNew", "添加记忆", "plus", "primary")}</div>
        ${s.showMemSearch ? `<label class="search">${icon("search", 16)}<input id="memSearch" type="search" aria-label="搜索记忆关键词" placeholder="搜索内容、主题或关键词" value="${esc(s.memorySearch)}"></label>` : ""}
        <div class="segments">${[
          ["all", "全部"],
          ["review", "待确认 / 复核" + (todo ? " " + todo : "")],
          ["archive", "已归档"],
        ]
          .map(([k, t]) => btn("memFilter", t, "", s.memFilter === k ? "chip selected" : "chip", k))
          .join("")}
        <div class="grow"></div><select id="category" aria-label="按记忆类型筛选">${options({ "": "所有类型", ...Object.fromEntries(Object.entries(memoryTypes).map(([id, x]) => [id, x.name])) }, s.category)}</select></div>
        <div class="memoryrows">${memoryRows(s, c, rel)}</div>
        ${c.memories.length ? `<div class="panelbottom">${btn("clearMem", "清空此人记忆", "", "textbtn subtle")}</div>` : ""}
      </section>
      <div class="context">${suggestionCard(s, c)}
        ${preferences(s, c)}
        <div class="privacy-note">${icon("shield", 17)}<p>建议只用于本轮草稿，不会自动联系对方。</p></div>
      </div>
    </div></div>`;
}
export function memoryRows(s, c, rel) {
  const rows = c.memories.filter(
    (m) =>
      (!s.memorySearch?.trim() ||
        (m.type !== "private" &&
          !privateText(m.text) &&
          [m.text, m.key, m.tags].join(" ").toLowerCase().includes(s.memorySearch.trim().toLowerCase()))) &&
      (s.memFilter === "archive" ? closed(m) : s.memFilter === "review" ? assess(c, m) : !closed(m)) &&
      (!s.category || m.type === s.category),
  );
  return (
    rows
      .map((m) => {
        const p = policy(s.w, c, m, Date.now(), rel);
        const meta = memoryTypes[m.type],
          state = memoryState(m),
          d = memoryDue(m);
        const badge = closed(m)
          ? pill(stateNames[m.state])
          : collides(c, m)
            ? pill("有冲突", "red")
            : state !== "ok"
              ? pill(stateNames[state], "amber")
              : m.type === "private"
                ? ""
                : m.type === "boundary"
                  ? pill("不提及", "rose")
                  : p.ok && usable(s)
                    ? pill("可提及", "green")
                    : "";
        const when = m.date ? shortDay(m.date) : shortDay(day(m.verified || m.at));
        return `<button class="memory" data-act="memory" data-id="${m.id}"><span class="tile ${m.type}">${icon(meta.icon, 19)}</span>
      <span class="grow"><span class="row"><b>${meta.name}</b>${badge}<small>${when}</small></span>
      <span class="memorytxt">${esc(m.type === "private" || privateText(m.text) ? "私人记录 · 点击查看" : m.text)}</span>
      <span class="meta">${m.fromDate ? "日期提取" : m.source ? "来自对话" : "本人记录"}${!closed(m) ? " · " + (state === "pending" ? "等你确认" : state === "review" ? "复核日 " + d : m.type === "boundary" ? "持续生效" : m.allow ? "已允许话题建议" : "不主动提及") : ""}</span></span>${icon("right", 15)}</button>`;
      })
      .join("") ||
    empty(
      s.memorySearch ? "没有匹配的记忆" : "这里还没有记忆",
      s.memorySearch
        ? "私人事项不参与搜索。"
        : s.memFilter === "review"
          ? "当前没有待核实的内容。"
          : "你可以从聊天记录中选择原话，或手动添加。",
    )
  );
}

function suggestionCard(s, c) {
  const w = s.w,
    ok = usable(s),
    m = ok ? suggestion(w, c) : null;
  const hold = replyHold(w, c);
  const why = !ok
    ? "授权未就绪"
    : hold ||
      (!c.mention
        ? "联系人未开启话题建议"
        : relationship(c).stale
          ? "久未联系，先听听对方近况。"
          : "当前没有符合条件的话题。");
  return `<section class="suggest"><div class="row">${icon("spark", 20)}<h2>本轮建议</h2>${ib("rules", "查看提及规则", "info")}</div>
    ${
      m
        ? `<span class="eyebrow">${esc(policy(w, c, m).reason)}</span>
    <strong>${esc(m.text)}</strong>
    <p>${m.type === "event" ? "先回应来信，再问问进展，别预设结果。" : "只在当前话题合适时引用。"}</p>
    <div class="actions">${btn("use", "放入草稿", "edit", "primary", m.id)}${btn("skip", "本轮跳过", "", "textbtn")}</div>
    ${btn("mentioned", "我已提过这件事", "check", "textbtn mark", m.id)}`
        : `<strong>${esc(why)}</strong><p>了解每一条记忆是否适合在本轮提起。</p>${btn("rules", "查看判断依据", "right", "textbtn")}`
    }</section>`;
}
function preferences(s, c) {
  const style = styleOf(s.w),
    a = adapt(style, c);
  return `<section class="panel prefs"><div class="row"><h2>交流偏好</h2>${ib("profile", "调整交流偏好", "edit")}</div>
    <dl><dt>基础性格</dt><dd>${esc(style.name)}</dd><dt>表达方式</dt><dd>${c.tone === "short" ? "简短直接" : c.tone === "quiet" ? "少问少表情" : "跟随模板"}</dd>
    <dt>按需学习</dt><dd>${c.learning ? "已开启" : "已关闭"}</dd><dt>话题建议</dt><dd>${c.mention ? "已开启" : "已关闭"}</dd></dl>
    <div class="prefextra">${c.learning ? `近 90 天参考 ${a.samples} 条本人表达，${a.cap ? "每项最多微调 " + a.cap + " 点。" : "暂不自动调整。"}` : "当前联系人不会用于风格学习。"}</div>
    ${btn("adapt", "查看调整详情", "sliders", "textbtn")}</section>`;
}
function chat(s, c) {
  const sum = sevenDays(c);
  return `<div class="content"><section class="panel chat"><div class="row wrap"><h2>本地记录</h2>
    <div class="actions">${btn("import", "导入记录", "cloud")}${btn("entry", "录入消息", "plus", "primary")}</div></div>
    <div class="seven"><b>最近 7 天</b>　对方 ${sum.peer} 条， 本人 ${sum.mine} 条${sum.topics.length ? `<p>已确认的记录 · ${esc(sum.topics.join(" / "))}</p>` : ""}</div>
    <p class="muted">按时间从近到远排列。仅录入已获授权的内容，消息不会发出。</p>
    <div class="chatlog">${
      [...c.messages]
        .reverse()
        .slice(0, s.pageSize)
        .map(
          (
            m,
          ) => `<div class="msg ${m.from}"><div class="row"><b>${sourceLabels[m.from]}</b><small>${stamp(m.at)}</small>${btn("remember", "记下来", "plus", "textbtn", m.id)}${btn("excludeMsg", m.excluded ? "恢复参与" : "排除学习", "", "textbtn subtle", m.id)}${btn("deleteMsg", "删除", "", "textbtn subtle", m.id)}</div>
    <p>${esc(m.text)}</p></div>`,
        )
        .join("") || empty("还没有聊天记录", "从录入一条本地消息开始。")
    }
    ${s.pageSize < c.messages.length ? btn("more", "再看 50 条", "chevron", "soft") : ""}</div></section></div>`;
}
function draft(s, c) {
  const ok = usable(s),
    w = s.w,
    l = latest(c),
    hold = ok ? replyHold(w, c) : whyNot(s),
    progress = flowStatus(w, c, s.run, ok);
  const d = validDraft(w, c) && ok ? c.draft : null,
    mem = c.memories.find((m) => m.id === d?.memory);
  return `<div class="content"><div class="columns"><div class="stack">
    <section class="panel"><div class="row wrap"><h2>本轮来信</h2><div class="actions">${btn("entry", "录入消息", "plus")}</div></div>
    ${
      inbound(c)
        .map((m) => `<div class="inbox">${esc(m.text)} <small>${stamp(m.at)}</small></div>`)
        .join("") || empty(l ? "本轮已回应" : "暂无来信")
    }
    ${hold ? callout(hold, "warn") : ""}</section>
    <section class="panel draft"><div class="row wrap"><h2>本地草稿</h2>${pill("仅试写", "amber")}</div>
    <p class="muted">本地规则生成，不连接 Muse，保存不会发出消息。</p>
    ${
      d
        ? `<textarea id="editor" data-ticket="${d.id}" rows="5" maxlength="500" aria-label="回复草稿">${esc(d.text)}</textarea>
      <p class="muted">基于「${esc(styleOf(w).name)}」${mem ? " · 参考 " + esc(mem.text) : " · 未使用历史话题"} · ${stamp(d.at)}</p>`
        : progress.kind === "waiting"
          ? callout("正在合并 " + progress.count + " 条来信。最后一条后等 3 秒，最多合并 10 秒。")
          : empty(
              c.draft ? "上一份草稿已失效" : "暂无草稿",
              hold
                ? "当前不可生成。"
                : progress.kind === "manual"
                  ? progress.reason
                  : "选择建议话题，或直接试写一句。",
            )
    }
    <div class="actions">${d ? btn("feedback", "调整语气", "sliders", "outlined", d.id) : ""}${btn("generate", d ? "换一种" : "试写一句", "spark", "soft", "", !!hold)}${d ? btn("saveDraft", "保存草稿", "check", "primary") : ""}</div>
    </section></div>
    <div class="context">${suggestionCard(s, c)}${preferences(s, c)}</div>
    </div></div>`;
}

const progressFilters = [
  ["all", "全部会话", "talk"],
  ["waiting", "等待拟稿", "clock"],
  ["ready", "已有草稿", "writing"],
  ["manual", "需本人处理", "user"],
];
const progressTone = { ready: "green", manual: "amber", waiting: "merging", idle: "" };
const waitHint = (state) => (state.kind === "waiting" ? ` <span data-wait-until="${state.due}"></span>` : "");
function progressRow(c, state) {
  const last = latest(c),
    taken = c.mode === "manual" || c.takeUntil > Date.now() || c.stopped;
  const note = state.count > 1 ? `合并了 ${state.count} 条来信` : state.reason;
  const mode =
    c.mode === "manual" ? "本人处理" : !c.assist ? "未开启" : c.mode === "auto" ? "自动拟稿" : "按需拟稿";
  return `<article class="flow-row" data-flow="${state.kind}" data-contact="${c.id}">
    <button class="flow-person" data-act="openChat" data-id="${c.id}" aria-label="打开与${esc(c.name)}的对话">
      ${avatar(c, 42)}<span><span class="nameline"><strong>${esc(c.name)}</strong><small>${relative(last.at)}</small></span>
      <span class="flow-preview">${esc(preview(c, last))}</span></span>
    </button>
    <div class="flow-state">${pill(state.label, progressTone[state.kind])}${note && note !== state.label ? `<small>${esc(note)}${waitHint(state)}</small>` : ""}</div>
    ${btn("flowMode", mode, "sliders", "textbtn flow-mode", c.id)}
    <div class="flow-tools">
      <button class="btn textbtn entry-link" data-act="flowEntry" data-id="${c.id}" aria-label="为${esc(c.name)}录入消息" title="录入消息">${icon("plus", 16)}<span>录入</span></button>
      ${btn("flowTake", taken ? "接管设置" : "本人接管", "", "textbtn", c.id)}
      ${btn("openChat", state.kind === "ready" ? "查看草稿" : "打开对话", "", "soft", c.id)}
    </div></article>`;
}
function practiceCard(c, state) {
  const m = c.memories.find((m) => m.id === c.draft?.memory);
  const held = c.mode === "manual";
  return `<article class="panel flow-demo" data-flow="${state.kind}">
    <header>${avatar(c, 44)}<div class="grow"><h2>${esc(c.name)}</h2>
      <small>${c.messages.length} 条来信</small></div>${pill(state.label, progressTone[state.kind])}</header>
    <div class="demo-lines">${c.messages.map((row) => `<p>${esc(row.text)}</p>`).join("")}</div>
    <div class="demo-result ${state.kind}">
      ${
        state.kind === "ready"
          ? `<b>${icon("writing", 16)}${state.count > 1 ? "合并拟稿" : "本地草稿"}</b><p>${esc(c.draft.text)}</p>`
          : state.kind === "waiting"
            ? `<b>${icon("clock", 16)}等待拟稿${waitHint(state)}</b><p>最后一条来信后等 3 秒，只生成一份草稿。</p>`
            : `<b>${icon("user", 16)}${esc(held ? "已由本人接管" : state.reason)}</b><p>${held ? "已停止当前会话的拟稿。" : state.reason === "涉及见面安排" ? "见面时间和地点需要你亲自确认。" : "这一轮已结束，可以重新演练。"}</p>`
      }
    </div>
    <footer>${m ? `<small>${icon("bookmark", 14)}${esc(m.text)}</small>` : `<small>${held || state.kind === "manual" ? "未生成有效草稿" : "仅读取此人的记忆"}</small>`}
    ${state.kind === "manual" ? "" : btn("practiceTake", "本人接管", "user", "textbtn", c.id)}</footer>
  </article>`;
}
function queue(s, items) {
  const demo = !!s.practice,
    { w, run } = s.practice || s,
    now = Date.now();
  const title = demo ? "多人演练" : "消息处理中心";
  const description = demo
    ? "4 条虚构来信，3 位联系人。演练不保存，也不会发送消息。"
    : s.seat.label + " · 仅在此浏览器拟稿，不会发出消息。";
  const actions = demo
    ? btn("practice", "再来一次", "refresh", "outlined", "again") +
      btn("practice", "退出演练", "close", "primary", "exit")
    : btn("practice", "多人演练", "play", "primary", "start", !usable(s) || w.paused);
  const tabs = `<div class="flow-tabs row">
    <div class="tabs">
      <button data-act="flowTab" data-id="progress" aria-pressed="${!s.showTodos}">会话进度</button>
      <button data-act="flowTab" data-id="todos" aria-pressed="${s.showTodos}">待处理<small>${items.length}</small></button>
    </div>
    ${s.showTodos && contactOf(s) ? btn("rules", "提及规则", "info", "textbtn") : ""}
  </div>`;
  const start = `<div class="scroll page flow-center" id="scroll">${heading(title, description, actions)}${demo ? "" : tabs}`;
  if (!demo && s.showTodos) return start + reminders(s, items) + "</div>";
  const rows = recentContacts(w).map((c) => [c, flowStatus(w, c, run, usable(s), now)]);
  const filter = s.flowFilter;
  const shown = rows.filter(([, state]) => filter === "all" || filter === state.kind);
  const stats = progressFilters
    .map(([id, label, glyph]) => {
      const count = id === "all" ? rows.length : rows.filter(([, state]) => state.kind === id).length;
      return `<button type="button" class="panel" data-act="flowFilter" data-id="${id}" aria-pressed="${id === filter}">
      <span class="tile">${icon(glyph, 21)}</span><span><b>${label}</b><strong>${count}</strong></span>
      ${id === filter ? icon("check", 17) : ""}</button>`;
    })
    .join("");
  const noRows = rows.length
    ? empty(
        "没有符合条件的会话",
        filter === "waiting" ? "开启自动拟稿后，新的本地来信会先在这里合并。" : "可以切换到其他进度查看。",
        btn("flowFilter", "查看全部会话", "", "soft", "all"),
      )
    : empty(
        "暂时还没有会话",
        "在通讯录中选择联系人，录入第一条消息。",
        btn("page", "打开通讯录", "contacts", "soft", "people"),
      );
  const list = demo
    ? `<section class="demo-grid">${shown.map(([c, state]) => practiceCard(c, state)).join("")}</section>`
    : `<section class="panel flow-list" aria-label="会话进度">
        <div class="flow-head"><span>会话与最近消息</span><span>处理进度</span><span>助手模式</span><span>操作</span></div>
        ${shown.map(([c, state]) => progressRow(c, state)).join("")}
      </section>`;
  return (
    start +
    `<div class="adminstats flow-stats" role="group" aria-label="按会话进度筛选">${stats}</div>
    ${shown.length ? list : `<div class="panel">${noRows}</div>`}
    <div class="flow-help">${icon(demo ? "shield" : "clock", 16)}<span>${
      demo
        ? "每份草稿只读取对应联系人的来信和已允许提及的记忆。退出演练后，虚构联系人会一并消失。"
        : w.paused
          ? "助手已暂停。恢复后只处理新来信。"
          : "同一联系人连续发来消息时，最后一条后等 3 秒再拟稿，最多合并 10 秒。导入历史不会触发自动拟稿。"
    }</span></div></div>`
  );
}

function reminders(s, items) {
  const visible = items.filter((i) => usable(s) || i.kind !== "话题建议");
  const groups = ["人工处理", "记忆复核", "话题建议"];
  return `<div class="reminders">
    ${groups
      .map((g, i) => {
        const rows = visible.filter((it) => it.kind === g);
        return `<section class="panel queue"><div class="row"><h2>${g}</h2>${pill(rows.length, i === 0 ? "amber" : "green")}</div>
        ${
          rows
            .map(
              ({
                c,
                m,
                reason,
              }) => `<button class="queueentry" data-act="openTodo" data-id="${c.id}" data-memory="${m?.id || ""}" data-kind="${i}">
        ${avatar(c, 39)}<strong>${esc(c.name)}</strong>
        <span class="grow">${m ? esc(privateText(m.text) || m.type === "private" ? "私人记录" : m.text) : "查看本轮来信"}</span>
        ${pill(reason, i === 2 ? "green" : "amber")}${icon("right", 16)}</button>`,
            )
            .join("") || '<p class="muted">当前没有此类事项。</p>'
        }</section>`;
      })
      .join("")}
    </div>`;
}
export function reportOf(s) {
  return learn(
    s.w.contacts.filter((c) => s.chosen.includes(c.id)),
    s.range ? Date.now() - s.range * DAY : 0,
  );
}
function learning(s) {
  const w = s.w,
    r = reportOf(s),
    style = styleOf(w);
  const next = r.ready ? propose(style, r) : style;
  return `<div class="scroll page" id="scroll">${heading("历史学习", "从自己的表达中生成风格模板。只在本地分析，不上传原文。", btn("page", "我的性格", "sliders", "outlined", "style"))}
    <div class="learncols"><section class="panel"><div class="row wrap"><h2>指定学习</h2>
      <select id="range" aria-label="学习时间范围">${options({ 7: "最近 7 天", 30: "最近 30 天", 90: "最近 90 天", 0: "全部时间" }, s.range)}</select></div>
      <p class="muted">只选择你有权使用的对话。联系人设置中可开启或关闭按需学习。</p>
      <div class="study">${w.contacts.map((c) => `<label class="studyrow"><input type="checkbox" data-study="${c.id}"${checked(s.chosen.includes(c.id))}${disabled(!c.learning || c.stopped)}>${avatar(c, 36)}<b>${esc(c.name)}</b><small>${c.learning && !c.stopped ? c.messages.filter((m) => m.from === "me").length + " 条本人消息" : "未授权"}</small></label>`).join("") || empty("暂无可选联系人")}</div>
      <div class="actions">${btn("chooseAll", "全选已授权", "", "textbtn")}${btn("chooseNone", "清除选择", "", "textbtn")}</div>
    </section><section class="panel"><div class="row"><h2>风格报告</h2>${pill(r.ready ? "可生成模板" : "样本不足", r.ready ? "green" : "amber")}</div>
      <div class="summaryNums"><div><strong>${r.groups.length}</strong>位有效联系人</div><div><strong>${r.n}</strong>条本人原创</div><div><strong>${r.holdouts.length}</strong>条留作回放</div></div>
      <p class="muted">每人等权。排除对方、助手、转发、已标记禁区和明显隐私。每人满 4 条时留最后 1 条单独回放。</p>
      <div class="stats">
      ${[
        ["length", "平均长度", " 字"],
        ["emoji", "带表情", "%"],
        ["question", "带问号", "%"],
      ]
        .map(
          ([k, l, unit]) => `<div><span>${l}</span><strong>${r.n ? r.stats[k] + unit : "—"}</strong>
      <span>${axes[k]}　${style.values[k]} → ${next.values[k]} ${style.locks.includes(k) ? "已锁定" : ""}</span></div>`,
        )
        .join("")}</div>
      <p class="muted">常用表达　${esc(r.terms.map(([t, n]) => t + " × " + n).join("　") || "暂无重复表达")}</p>
      ${callout(r.ready ? "仅调整表达长度、表情频率和提问频率。其他参数和已锁定项不变。" : "至少需要 6 条可用的本人原创消息。也可先手动设置性格。")}
      <div class="actions">${btn("blind", "历史盲测", "bubble", "outlined", "", !r.holdouts.length || !usable(s))}${btn("applyStudy", "确认生成模板", "spark", "primary", "", !r.ready || !usable(s))}</div>
    </section></div>
    <section class="panel"><h2>按需学习</h2><p class="muted">只在打开联系人和试写时读取最近 90 天的本地样本。熟悉程度影响微调上限，别人的说话习惯不会写回你的基础模板。数字只描述样本特征，不代表心理测评。</p></section></div>`;
}
export function stylePage(s) {
  const w = s.w,
    style = s.editStyle || styleOf(w);
  return `<div class="scroll page" id="scroll">${heading("助手性格", "基础表达保持一致，按每位联系人的交流习惯有限调整。", btn("copyStyle", "复制参数", "copy", "outlined", "", !usable(s) || s.account.seats.filter((v) => v.state === "可用").length < 2) + btn("page", "学习我的说话风格", "book", "outlined", "learn"))}
    <div class="stylecols"><form class="panel" id="styleForm">
    <div class="row wrap"><h2>基础模板</h2><select id="preset" aria-label="选择预设"><option value="">选择预设</option>${options(Object.fromEntries(Object.keys(presets).map((k) => [k, k])), "")}</select></div>
    ${field("模板名称", input("name", style.name, 'required maxlength="36"'))}
    <div class="sliders">${Object.entries(axes)
      .map(
        ([k, l]) =>
          `<div><label>${l}<input type="range" min="0" max="100" name="${k}" value="${style.values[k]}"><output>${style.values[k]}</output></label>${check("lock-" + k, "锁定", style.locks.includes(k), 'aria-label="锁定' + l + '"')}</div>`,
      )
      .join("")}</div>
    ${field("常用开场（可选）", input("phrase", style.phrase, 'maxlength="32" placeholder="例如，嗯嗯，我在听"'))}
    ${field("不使用的词", input("noWords", style.noWords, 'maxlength="120" placeholder="多个词用逗号分隔"'))}
    <div class="formend"><button class="btn primary"${disabled(!usable(s))}>保存新版本</button></div>
    </form>
    <div class="stack"><section class="panel"><div class="row">${icon("bubble")}<h2>试聊室</h2></div>
    <p class="muted">本地短句示范，只预览语气、句长和表情效果，不理解消息语义。</p>
    ${field("模拟来信", area("trial", s.trial || "今天在路上看到了一只小猫。", 'id="trial" maxlength="200"'))}
    <div id="trialAnswer" class="replybox">${esc(usable(s) ? simulate(style, s.trial || "") : "授权不可用")}</div>
    ${btn("tryStyle", "换个表达", "refresh", "soft", "", !usable(s))}
    </section>
    <section class="panel"><h2>版本记录</h2><div class="versions">${[...w.versions]
      .reverse()
      .map(
        (v, i) =>
          `<div class="row"><span class="grow"><b>V${w.versions.length - i} · ${esc(v.style.name)}</b><small>${stamp(v.at)}　${esc(v.reason)}</small></span>${i ? btn("restore", "恢复", "", "textbtn", v.id, !usable(s)) : pill("当前", "green")}</div>`,
      )
      .join("")}</div></section></div></div></div>`;
}
function accountView(s) {
  const w = s.w;
  return `<div class="scroll page" id="scroll">${heading("账号与授权", s.account.customer.label + "　·　" + s.account.customer.login, btn("logout", "退出登录", "logout"))}
    ${s.offline ? callout(whyNot(s), "warn") : ""}
    <section class="panel"><div class="row"><h2>我的助手名额</h2>${pill(s.account.seats.length + " 个")}<span class="grow"></span>${btn("refresh", "核验授权", "refresh")}</div>
    ${
      s.account.seats
        .map(
          (
            t,
          ) => `<div class="seatrow">${assistantMark(38, t.label)}<div class="grow"><b>${esc(t.label)}　${pill(t.state, t.state === "可用" ? "green" : "amber")}</b><small>身份标识　${esc(t.binding || "等待管理端绑定")}　 ·　到期　${day(t.until)} ${time(t.until)}</small></div>
      ${t.id === s.seat?.id ? pill("当前名额") : btn("switch", "切换", "", "soft", t.id)}</div>`,
        )
        .join("") || empty("尚未分配名额", "请联系管理端分配助手并确认绑定。")
    }</section>
    ${
      w
        ? `<section class="panel"><h2>工作时间</h2><p class="muted">北京时间，每日生效。起止时间相同表示全天，跨零点也可使用。</p>
      <form id="hours" class="actions">${["start", "end"].map((k) => field(k === "start" ? "开始时刻" : "结束时刻", select(k, Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i, i + " 时"])), w[k]))).join("")}<button class="btn primary">保存</button></form></section>`
        : ""
    }
    <section class="panel"><h2>本地数据说明</h2><p class="muted">此版本使用浏览器本地存储与虚构资源。浏览器存储未经单独加密，请勿在公用电脑使用或录入真实敏感信息。换浏览器不会同步，清除网站数据会丢失记录。管理端收不到聊天内容，仅核验名额与设备。未接入他趣、Muse 或任何外部模型。</p></section></div>`;
}

function calendarView(s) {
  const t = day(),
    dates = Array.from({ length: 7 }, (_, i) => addDays(t, i)),
    all = calendar(s.w),
    filter = dates.includes(s.focusDate) ? s.focusDate : "";
  const filtered = all.filter((entry) => !filter || filter === entry.when);
  return `<div class="scroll page" id="scroll">
    ${heading("记忆日历", "从今天起的 7 天，按北京时间排列。只提醒你，不会自动发消息。", btn("page", "查看待处理", "task", "outlined", "queue"))}
    <section class="panel weekpanel">
      <div class="row"><h2>${shortDay(t)} — ${shortDay(dates.at(-1))}</h2>${pill(all.length + " 项")}<span class="grow"></span>${btn("focusDate", "全部日期", "", "textbtn")}</div>
      <div class="week">${dates
        .map((date, i) => {
          const n = all.filter((k) => k.when === date).length;
          return `<button class="datecell ${filter === date ? "active" : ""}" data-act="focusDate" data-id="${date}" aria-pressed="${filter === date}">
        <small>${i ? "周" + "日一二三四五六"[new Date(date).getUTCDay()] : "今天"}</small>
        <b>${Number(date.slice(-2))}</b><span>${n ? n + "项" : "—"}</span></button>`;
        })
        .join("")}</div>
    </section>
    <section class="panel"><h2>${filter ? shortDay(filter) : "七日安排"}</h2>
      ${
        filtered
          .map(({ c, m, when, kind }) => {
            const why = policy(s.w, c, m);
            const redact = m.type === "private" || privateText(m.text);
            const status =
              m.type === "event" && when > t && m.state === "ok" ? "到日后仍需满足提及条件" : why.reason;
            return `<button class="agenda" data-act="openTodo" data-kind="1" data-id="${c.id}" data-memory="${m.id}"><time>${shortDay(when)}</time>${avatar(c, 36)}
        <span class="grow"><b>${esc(c.name)}　${pill(kind, kind.startsWith("待") ? "amber" : "green")}</b><span class="memorytxt">${esc(redact ? "私人记录 · 仅本人复核" : m.text)}</span>
        <small>${esc(!usable(s) ? whyNot(s) : status)}</small></span>${icon("right", 16)}</button>`;
          })
          .join("") || empty("这段时间没有安排", "在联系人档案中添加重要事件、本人约定或设置复核。")
      }
    </section>
    <p class="muted smallprint">已过复核日和需要确认的内容保留在「待处理」。关闭日期提取不会移除已有记录。</p>
  </div>`;
}
