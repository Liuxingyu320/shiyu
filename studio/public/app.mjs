import { $, brand, waterside, btn, field, input, callout, modal, post, toast } from "./ui.mjs";
import { uid, latest, day, time } from "./domain.mjs";
import {
  axes,
  styleOf,
  createStyle,
  saveStyle,
  simulate,
  saveDraftText,
  draftFor,
  draftTicket,
  draftJobs,
  finishDraft,
  reconcileJobs,
} from "./style-engine.mjs";
import { openSpace, readSpace, writeSpace, practiceSpace } from "./space.mjs";
import { contactOf, appView, persons, usable, whyNot, memoryRows, recentContacts } from "./views.mjs";
import { dialogs } from "./dialogs.mjs";
let s = null,
  busy = false,
  draftTimer,
  countdownTimer,
  drafting = false,
  autoWrite = null,
  saving = false,
  syncing = false,
  session = "",
  lastMinute = "";
const storageKey = "shiyu.session";
// Follow the last message on resize only if the reader was at the end.
let followEnd = true;
const timelineSize = new ResizeObserver(([entry]) => {
  const el = entry.target;
  if (el.isConnected && el.clientHeight && followEnd) el.scrollTop = el.scrollHeight;
});
const initial = () => ({
  run: uid(),
  flowFilter: "all",
  showTodos: false,
  page: "people",
  contact: "",
  filter: "all",
  search: "",
  memorySearch: "",
  memFilter: "all",
  category: "",
  mobileNav: false,
  detail: false,
  edits: new Map(),
  hideProfile: false,
  tab: "overview",
  pageSize: 50,
  range: 30,
  chosen: [],
  editStyle: null,
  trial: "",
  variant: 0,
});
function updateEditor() {
  const el = $("editor");
  if (!el) return;
  const save = document.querySelector('[data-act="saveDraft"]');
  const note = $("composeState"),
    edit = s.edits.get(s.contact);
  const dirty = edit?.ticket === el.dataset.ticket;
  const done = contactOf(s)?.draft?.edited && !dirty && !el.dataset.ticket.startsWith("local.");
  if (note)
    note.textContent = saving
      ? "正在保存…"
      : dirty
        ? "未保存 · 不会发送"
        : done
          ? "已保存 · 未发送"
          : "本地草稿 · 不会发送";
  el.readOnly = saving;
  if (save) {
    save.disabled = saving || !el.value.trim() || done;
    save.lastChild.textContent = saving ? "保存中…" : done ? "已保存" : "保存草稿";
  }
}
const preventEarlyReload = (event) => {
  event.preventDefault();
  event.returnValue = "";
};
function render(keep = false) {
  if (!s) return;
  timelineSize.disconnect();
  const before = $("scroll"),
    y = keep ? before?.scrollTop || 0 : 0,
    bottom = before ? Math.max(0, before.scrollHeight - before.scrollTop - before.clientHeight) : 0,
    inspectorY = document.querySelector(".inspector")?.scrollTop || 0,
    ls = $("listbody")?.scrollTop || 0,
    old = s.edits.get(s.contact);
  $("app").innerHTML = appView(s);
  const scroll = $("scroll");
  if (scroll?.dataset.thread) {
    const same =
      keep && before?.dataset.thread === scroll.dataset.thread && before.dataset.last === scroll.dataset.last;
    scroll.scrollTop = scroll.scrollHeight - scroll.clientHeight - (same ? bottom : 0);
    followEnd = !same || bottom <= 3;
    scroll.onscroll = () => {
      if (scroll.isConnected && scroll.clientHeight)
        followEnd = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight <= 3;
    };
    timelineSize.observe(scroll);
    if (same) document.querySelector(".inspector").scrollTop = inspectorY;
  } else if (scroll) scroll.scrollTop = y;
  if ($("listbody")) {
    $("listbody").scrollTop = ls;
    if (!keep) $("listbody").querySelector(".person.chosen")?.scrollIntoView({ block: "nearest" });
  }
  if ($("editor") && old?.ticket === $("editor").dataset.ticket) $("editor").value = old.text;
  updateEditor();
  lastMinute = day() + time(Date.now());
  scheduleDraft();
  showRemaining();
}
function loginPage(message = "") {
  window.shiyuDesktop?.end();
  clearTimeout(draftTimer);
  clearTimeout(countdownTimer);
  timelineSize.disconnect();
  s = null;
  session = "";
  $("dialog").close();
  $("toast").hidden = true;
  try {
    sessionStorage.setItem(storageKey, "out");
  } catch {}
  $("app").innerHTML = `<div class="login"><form id="login" class="loginbox">
    <div class="login-cover">${waterside}${brand}</div>
    <h1>打开我的工作区</h1><p>仅本机试用，请勿输入第三方账号或真实密码。</p>
    ${message ? callout(message, "warn") : ""}
    ${field("试用账号", input("login", "", 'required autocomplete="username" maxlength="24"'))}
    ${field("试用密码", input("password", "", 'type="password" required maxlength="96" autocomplete="current-password"'))}
    <button class="btn primary">登录</button>${btn("demo", "使用演示账号", "", "soft")}</form></div>`;
}
async function enter(credentials) {
  const before = session;
  const data = credentials ? await post("login", credentials) : await post("status", {}, session);
  if (!credentials && session !== before) return;
  if (data.session) {
    session = data.session;
    sessionStorage.setItem(storageKey, session);
    delete data.session;
  }
  const last = sessionStorage.getItem("shiyu.seat." + data.customer.id);
  await switchSpace(data, last);
  openMessages();
}
// A preview link can open the center without selecting a contact or starting a job.
function openMessages() {
  if (location.hash !== "#messages" || !s?.w || $("dialog").open) return;
  history.replaceState(null, "", location.pathname + location.search);
  Object.assign(s, { page: "queue", practice: null, flowFilter: "all", showTodos: false, mobileNav: false });
  render();
}
window.addEventListener("hashchange", openMessages);
async function switchSpace(account, id, notice = "") {
  window.shiyuDesktop?.end();
  const seat =
    account.seats.find((x) => x.id === id) ||
    account.seats.find((x) => x.state === "可用") ||
    account.seats[0];
  const key = seat ? [account.customer.id, seat.id, seat.space].join(".") : null;
  const w = key
    ? await openSpace(key, account.customer.id === "sample" && seat.fixture !== undefined, seat.fixture)
    : null;
  $("dialog").close();
  const recent = w && recentContacts(w)[0];
  s = {
    ...initial(),
    seat,
    w,
    account,
    key,
    contact: recent?.id || w?.contacts[0]?.id || "",
    offline: false,
    page: !w ? "account" : recent ? "recent" : w.contacts.length ? "people" : "setup",
  };
  if (seat) sessionStorage.setItem("shiyu.seat." + account.customer.id, seat.id);
  render();
  if (notice) toast(notice);
}
async function switchChecked(id) {
  const old = s;
  await refresh();
  if (old !== s) return;
  if (!s || s.offline) {
    render(true);
    throw Error("连接授权服务后才能切换名额。");
  }
  await switchSpace(s.account, id);
}
async function refresh(force = false) {
  if (!session || !s) return;
  const target = s,
    key = session;
  try {
    const account = await post("status", {}, key);
    if (s !== target || key !== session) return;
    if (account.revision < s.account.revision) return;
    const seat = account.seats.find((x) => x.id === s.seat?.id);
    if (seat?.space !== s.seat?.space || (!seat && account.seats.length)) {
      await switchSpace(account, seat?.id, "绑定已更新，已切换工作区。");
      return;
    }
    // Older local servers only expose a registry revision. Fail closed for
    // pending work when such a server cannot prove its assignment is unchanged.
    const accessChanged =
      seat?.accessRevision !== s.seat?.accessRevision ||
      (seat?.accessRevision == null &&
        account.revision !== s.account.revision &&
        !!(s.practice || draftJobs(s.w, s.run).length));
    const update =
      force ||
      accessChanged ||
      s.offline ||
      seat?.state !== s.seat?.state ||
      JSON.stringify(account.seats) !== JSON.stringify(s.account.seats);
    if (accessChanged || seat?.state !== s.seat?.state) {
      window.shiyuDesktop?.end();
      $("dialog").close();
      s.run = uid();
      s.practice = null;
    }
    Object.assign(s, { account, seat, offline: false });
    if (update) render(true);
  } catch (e) {
    if (s !== target || key !== session) return;
    if (e.status === 401) {
      loginPage(e.message);
      return;
    }
    if (!s.offline) {
      window.shiyuDesktop?.end();
      s.offline = true;
      s.run = uid();
      s.practice = null;
      $("dialog").close();
      render(true);
    }
    if (force) throw Error("授权核验失败，请检查本地服务后重试。");
  }
}
async function checkSeat() {
  const before = s,
    run = s?.run,
    version = s?.w?.revision;
  await refresh();
  if (!s || s !== before || version !== s.w?.revision) throw Error("当前名额已变化，请重新操作。");
  if (!usable(s)) throw Error(whyNot(s));
  if (run !== s.run) throw Error("当前名额的授权已更新，请核对后再操作。");
}
async function commit(work, notice, next, autoTask = null) {
  const view = s,
    key = view?.key;
  if (!key) throw Error("当前没有可用空间");
  // A dialog for contact B can be submitted just as A's write finishes.
  if (autoWrite && !autoTask) {
    await autoWrite;
    if (s !== view) throw Error("工作区已切换，请重新操作。");
  }
  const copy = structuredClone(view.w);
  work(copy);
  reconcileJobs(copy, view.run);
  await writeSpace(key, copy);
  if (view !== s) throw Error("工作区已切换，本次只更新原来的记录。");
  view.w = copy;
  for (const [id, edit] of view.edits) {
    const person = copy.contacts.find((c) => c.id === id);
    if (autoTask?.contact === id && person?.draft?.autoCount && person.draft.target === autoTask.target) {
      // Keep keystrokes entered during the asynchronous IndexedDB transaction.
      edit.ticket = person.draft.id;
    }
    if (!person || draftTicket(copy, person) !== edit.ticket) view.edits.delete(id);
  }
  if (next) next();
  if (!autoTask || (view.page === "queue" && !view.practice)) {
    render(true);
  } else if (view.page === "recent" && (autoTask.contact !== view.contact || view.edits.has(view.contact))) {
    // A different contact's draft must not recreate the active editor or
    // interrupt an in-progress Chinese input method composition.
    $("listbody").innerHTML = persons(view);
    if (autoTask.contact === view.contact) {
      const status = document.querySelector(".thread-status span");
      if (status) status.textContent = contactOf(view)?.job?.reason || "已有手写内容，请本人处理";
      const editor = $("editor");
      if (editor) editor.dataset.ticket = view.edits.get(view.contact).ticket;
      updateEditor();
    }
  } else if (autoTask.contact === view.contact && ["recent", "people", "setup"].includes(view.page)) {
    render(true);
  }
  if (notice) toast(typeof notice === "function" ? notice() : notice);
}

// Only the tab that received the new message may run its job. A single timer
// handles the nearest deadline, including any isolated practice conversations.
function nextDraft() {
  if (!s || !usable(s) || !s.w || s.w.paused) return;
  // A modal might change its own contact's permissions or add a message.
  // Hold that contact only. The other conversations can still make progress.
  const real = draftJobs(s.w, s.run).find((j) => !$("dialog").open || j.contact !== s.contact);
  const demo = s.practice && draftJobs(s.practice.w, s.practice.run)[0];
  if (demo && (!real || demo.due < real.due)) return { scope: s.practice, task: demo };
  if (real) return { scope: s, task: real };
}
function scheduleDraft(minDelay = 0) {
  clearTimeout(draftTimer);
  if (drafting || document.hidden) return;
  const next = nextDraft();
  if (next) draftTimer = setTimeout(drainDraft, Math.max(minDelay, next.task.due - Date.now()));
}
// Update only the time labels. Do not rebuild an active editor every second.
function showRemaining() {
  clearTimeout(countdownTimer);
  if (document.hidden) return;
  let next = Infinity;
  for (const el of document.querySelectorAll("[data-wait-until]")) {
    const left = Number(el.dataset.waitUntil) - Date.now();
    el.textContent = left > 0 ? "· " + Math.ceil(left / 1000) + " 秒" : "· 等待核验";
    if (left > 0) next = Math.min(next, ((left - 1) % 1000) + 1);
  }
  if (Number.isFinite(next)) countdownTimer = setTimeout(showRemaining, next);
}
const interrupted = () =>
  busy || syncing || document.hidden || !!document.querySelector("dialog[open] [type=submit]:disabled");
async function drainDraft() {
  const next = nextDraft();
  if (!next || drafting) return;
  if (next.task.due > Date.now()) return scheduleDraft();
  if (interrupted()) return scheduleDraft(250);
  const view = s,
    { scope, task } = next,
    { run, w } = scope;
  drafting = true;
  try {
    await checkSeat();
    // A click, refresh, or modal may have changed the target while checking membership.
    if (
      interrupted() ||
      s !== view ||
      scope.run !== run ||
      scope.w !== w ||
      nextDraft()?.task !== task ||
      task.due > Date.now()
    )
      return;
    if (scope !== view) {
      finishDraft(w, run, task, Date.now(), { withTopic: true });
      render(true);
      return;
    }
    const focus = document.activeElement;
    const field = focus.matches("input,select,textarea") && focus.id ? focus.id : "";
    const start = focus.selectionStart,
      end = focus.selectionEnd;
    busy = true;
    try {
      autoWrite = commit(
        (copy) => finishDraft(copy, run, task, Date.now(), { writing: view.edits.has(task.contact) }),
        null,
        null,
        task,
      );
      await autoWrite;
    } finally {
      autoWrite = null;
      busy = false;
    }
    if (s === view && field && $(field) && !focus.isConnected) {
      $(field).focus({ preventScroll: true });
      if (start != null) $(field).setSelectionRange(start, end);
    }
  } catch (e) {
    // Do not retry on conflicting writes or a changed authorization.
    if (s === view && view.run === run && view.w === w) {
      view.run = uid();
      render(true);
      toast(e.message);
    }
  } finally {
    drafting = false;
    scheduleDraft(interrupted() ? 250 : 0);
  }
}
const readStyle = () => {
  const form = $("styleForm"),
    data = new FormData(form);
  return {
    name: String(data.get("name")).trim(),
    phrase: String(data.get("phrase")).trim(),
    noWords: String(data.get("noWords")).trim(),
    values: Object.fromEntries(Object.keys(axes).map((k) => [k, Number(data.get(k))])),
    locks: Object.keys(axes).filter((k) => data.has("lock-" + k)),
  };
};
function paintTrial() {
  if (!$("trialAnswer")) return;
  $("trialAnswer").textContent = usable(s)
    ? simulate(readStyle(), $("trial").value, readStyle().values, s.variant)
    : "授权不可用";
}
function choose(id, tab = "overview", page = "people") {
  Object.assign(s, {
    practice: null,
    contact: id,
    memorySearch: "",
    memFilter: "all",
    category: "",
    detail: true,
    page,
    showMemSearch: false,
    tab,
    pageSize: 50,
  });
  render();
}
async function act(b, replace = false) {
  const { act: key, id } = b.dataset;
  if (key === "demo") return enter({ demo: true });
  if (!s) return;
  const c = contactOf(s),
    w = s.w;
  switch (key) {
    case "dual":
    case "desktop":
      if (!window.shiyuDesktop) return;
      if (!s.w) throw Error("请先分配并绑定一个可用名额。");
      await checkSeat();
      if (s.w.paused) throw Error("请先恢复当前助手。");
      if (key === "dual") {
        const original = s;
        const pair = [0, 1].map((n) => s.account.seats.find((item) => item.fixture === n));
        if (s.account.customer.id !== "sample" || pair.some((item) => item?.state !== "可用"))
          throw Error("双开演练需要两个可用的示例名额，请在管理台核对。");
        for (const seat of pair) {
          if (seat.id === original.seat.id) continue;
          const stored = await readSpace([original.account.customer.id, seat.id, seat.space].join("."));
          if (stored?.paused) throw Error("「" + seat.label + "」的助手已暂停，请先恢复后再双开。");
        }
        if (s !== original || s.w.paused) throw Error("工作区已变化，请重新核对。");
        const revisions = pair.map(({ id, space, accessRevision }) => ({ id, space, accessRevision }));
        if (!(await window.shiyuDesktop.dual(s.seat.id, s.seat.space, s.seat.accessRevision, revisions)))
          throw Error("双开演练需要两个可用的示例名额，请在管理台核对。");
      } else if (!(await window.shiyuDesktop.open(s.seat.id, s.seat.space, s.seat.accessRevision)))
        throw Error("联调窗口未打开，请重新核验名额与绑定。");
      break;
    case "toggleNav":
      s.mobileNav = !s.mobileNav;
      render(true);
      break;
    case "page":
      s.practice = null;
      s.flowFilter = "all";
      s.showTodos = id === "queue" && s.page === "calendar" && !b.classList.contains("menuitem");
      if (w && (id === "people" || id === "recent")) {
        if (id === "recent" && (!c || !latest(c))) s.contact = recentContacts(w)[0]?.id || "";
        if (id === "people" && !c) s.contact = w.contacts[0]?.id || "";
        Object.assign(s, { search: "", filter: "all", tab: "overview", pageSize: 50 });
      }
      s.page = id;
      s.focusDate = "";
      s.detail = false;
      s.mobileNav = false;
      render();
      break;
    case "flowTab":
      s.showTodos = id === "todos";
      s.flowFilter = "all";
      render();
      break;
    case "flowFilter":
      s.flowFilter = id;
      render(true);
      break;
    case "practice":
      if (id === "exit") s.practice = null;
      else {
        await checkSeat();
        if (s.w.paused) throw Error("请先恢复助手。");
        s.practice = practiceSpace();
        s.showTodos = false;
      }
      s.flowFilter = "all";
      render();
      break;
    case "practiceTake": {
      const demo = s.practice;
      const person = demo?.w.contacts.find((p) => p.id === id);
      if (!person) break;
      person.mode = "manual";
      person.draft = null;
      reconcileJobs(demo.w, demo.run);
      render(true);
      break;
    }
    case "flowTake":
    case "flowEntry":
    case "flowMode":
      if (s.practice || !w.contacts.some((x) => x.id === id)) break;
      s.contact = id;
      await dialogs(s, { commit, checkSeat })(
        { flowTake: "take", flowMode: "profile", flowEntry: "entry" }[key],
      );
      break;
    case "refresh":
      await refresh(true);
      if (s) toast("授权状态已更新");
      break;
    case "logout": {
      const old = session;
      loginPage();
      try {
        await post("logout", {}, old);
      } catch {
        toast("已退出本地界面，未连接到授权服务。");
      }
      break;
    }
    case "switch":
      await switchChecked(id);
      break;
    case "filter":
      s.filter = id;
      render(true);
      break;
    case "focusDate":
      s.focusDate = s.focusDate === id ? "" : id;
      render(true);
      break;
    case "resetSearch":
      s.filter = "all";
      s.search = "";
      render(true);
      break;
    case "directory":
      s.detail = false;
      render();
      break;
    case "person":
      choose(id, "overview", s.page);
      break;
    case "toggleProfile":
      s.hideProfile = !s.hideProfile;
      render(true);
      break;
    case "openChat":
    case "historyView":
    case "addressView":
      s.search = "";
      s.filter = "all";
      choose(id, key === "historyView" ? "chat" : "overview", key === "openChat" ? "recent" : "people");
      break;
    case "tab":
      s.tab = id;
      render();
      break;
    case "more":
      s.pageSize += 50;
      render(true);
      break;
    case "toggleMemSearch":
      s.showMemSearch = !s.showMemSearch;
      s.memorySearch = "";
      render(true);
      $("memSearch")?.focus();
      break;
    case "memFilter":
      s.memFilter = id;
      render(true);
      break;
    case "openTodo":
      choose(id, b.dataset.kind === "0" ? "draft" : "overview");
      if (b.dataset.kind === "1") await dialogs(s, { commit, checkSeat })("memory", b.dataset.memory);
      if (b.dataset.kind === "2") s.tab = "overview";
      break;
    case "pause":
      await checkSeat();
      window.shiyuDesktop?.end();
      s.practice = null;
      await commit(
        (t) => {
          t.paused = !t.paused;
          for (const p of t.contacts) p.draft = null;
        },
        w.paused ? "已恢复助手" : "已暂停当前名额的助手",
      );
      break;
    case "skip":
      await commit((t) => {
        const p = t.contacts.find((x) => x.id === c.id);
        p.skip = latest(p)?.id;
        p.draft = null;
      }, "本轮不再推荐话题");
      break;
    case "use":
    case "generate": {
      const edit = s.edits.get(c.id);
      if (
        !replace &&
        ((edit?.text.trim() && edit.ticket === $("editor")?.dataset.ticket) || c.draft?.edited)
      ) {
        const view = s;
        return modal(
          "替换这份草稿？",
          callout("重新生成后，当前手写内容将被替换。", "warn"),
          "重新生成",
          async () => {
            if (s !== view || c !== contactOf(s)) throw Error("当前会话已变化。");
            await act(b, true);
          },
        );
      }
      await checkSeat();
      await commit(
        (t) => {
          const p = t.contacts.find((x) => x.id === c.id);
          p.draft = draftFor(t, p, key === "use" ? id : "", Date.now(), (p.draft?.variant ?? -1) + 1);
        },
        "已生成本地示例，未发送。",
        () => {
          s.tab = "draft";
          s.edits.delete(c.id);
        },
      );
      $("scroll").scrollTop = s.page === "recent" ? $("scroll").scrollHeight : 0;
      break;
    }
    case "saveDraft": {
      const txt = $("editor").value,
        ticket = $("editor").dataset.ticket;
      saving = true;
      window.addEventListener("beforeunload", preventEarlyReload);
      updateEditor();
      try {
        await checkSeat();
        await commit(
          (t) => {
            const p = t.contacts.find((x) => x.id === c.id);
            saveDraftText(t, p, txt, ticket);
          },
          "草稿已保存到此浏览器，未发送。",
          () => {
            s.edits.delete(c.id);
          },
        );
      } finally {
        saving = false;
        window.removeEventListener("beforeunload", preventEarlyReload);
        updateEditor();
      }
      break;
    }
    case "chooseAll":
      s.chosen = w.contacts.filter((x) => x.learning && !x.stopped).map((x) => x.id);
      render(true);
      break;
    case "chooseNone":
      s.chosen = [];
      render(true);
      break;
    case "tryStyle":
      await checkSeat();
      s.variant++;
      paintTrial();
      break;
    default:
      await dialogs(s, { commit, checkSeat })(key, id);
  }
}
async function execute(work) {
  if (busy) return;
  busy = true;
  try {
    await work();
  } catch (e) {
    if (!s) loginPage(e.message);
    else toast(e.message);
  } finally {
    busy = false;
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b || b.dataset.act === "close") return;
  e.preventDefault();
  execute(() => act(b));
});
document.addEventListener("input", (e) => {
  const x = e.target;
  if (x.id === "search") {
    s.search = x.value;
    $("listbody").innerHTML = persons(s);
  }
  if (x.id === "memSearch") {
    s.memorySearch = x.value;
    document.querySelector(".memoryrows").innerHTML = memoryRows(s, contactOf(s));
  }
  if (x.id === "editor") {
    if (x.defaultValue === x.value) s.edits.delete(s.contact);
    else s.edits.set(s.contact, { ticket: x.dataset.ticket, text: x.value });
    updateEditor();
  }
  if (x.id === "trial") {
    s.trial = x.value;
    paintTrial();
  }
  if (x.form?.id === "styleForm") {
    s.editStyle = readStyle();
    if (x.type === "range") x.nextElementSibling.value = x.value;
    paintTrial();
  }
});
document.addEventListener("change", (e) => {
  const x = e.target;
  if (x.id === "space") execute(() => switchChecked(x.value));
  if (x.id === "setupContact") {
    s.contact = x.value;
    render(true);
    $("setupContact")?.focus({ preventScroll: true });
  }
  if (x.id === "category") {
    s.category = x.value;
    render(true);
  }
  if (x.id === "range") {
    s.range = Number(x.value);
    render(true);
  }
  if (x.dataset.study) {
    s.chosen = x.checked ? [...s.chosen, x.dataset.study] : s.chosen.filter((k) => k !== x.dataset.study);
    render(true);
    document.querySelector('[data-study="' + x.dataset.study + '"]')?.focus({ preventScroll: true });
  }
  if (x.id === "preset" && x.value) {
    const prior = s.editStyle || styleOf(s.w);
    s.editStyle = createStyle(x.value);
    for (const k of prior.locks) s.editStyle.values[k] = prior.values[k];
    s.editStyle.locks = prior.locks;
    s.editStyle.noWords = prior.noWords;
    render(true);
  }
});
document.addEventListener("submit", (e) => {
  if (e.target.id === "modalform") return;
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  execute(async () => {
    if (e.target.id === "login") {
      let device = localStorage.getItem("shiyu.device");
      if (!device) {
        device = uid();
        localStorage.setItem("shiyu.device", device);
      }
      await enter({ ...data, device });
    }
    if (e.target.id === "styleForm") {
      const proposed = readStyle();
      await checkSeat();
      await commit(
        (w) => saveStyle(w, proposed, "手动调整"),
        "新版本已保存",
        () => (s.editStyle = null),
      );
    }
    if (e.target.id === "hours")
      await commit((w) => {
        w.start = Number(data.start);
        w.end = Number(data.end);
      }, "工作时间已更新");
  });
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && s?.mobileNav && !$("dialog").open) {
    s.mobileNav = false;
    render(true);
  }
});
async function tick() {
  if (!s || busy || syncing || drafting || document.hidden) return;
  syncing = true;
  try {
    await refresh();
    if (
      s &&
      lastMinute !== day() + time(Date.now()) &&
      !$("dialog").open &&
      !document.activeElement.closest("input,select,textarea,button")
    )
      render(true);
  } finally {
    syncing = false;
  }
}
setInterval(tick, 15000);
document.addEventListener("visibilitychange", tick);
document.addEventListener("visibilitychange", () => scheduleDraft());
document.addEventListener("visibilitychange", showRemaining);
$("dialog").addEventListener("close", () => scheduleDraft());
window.addEventListener("focus", tick);
execute(async () => {
  const old = sessionStorage.getItem(storageKey);
  if (old === "out") return loginPage();
  session = old || "";
  await enter(old ? null : { demo: true });
});
