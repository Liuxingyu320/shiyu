import {
  $,
  esc,
  icon,
  brand,
  assistantMark,
  btn,
  ib,
  menuItem,
  heading,
  modal,
  callout,
  field,
  check,
  input,
  area,
  select,
  pill,
  empty,
  post,
  toast,
} from "./ui.mjs";
import { day, time } from "./domain.mjs";
let db,
  page = "seats",
  search = "",
  filter = "",
  navOpen = false;
const fmt = (t) => day(t) + " " + time(t);
const customer = (id) => db.customers.find((x) => x.id === id);
const owner = (r) => db.seats.find((s) => s.resource === r.id);
const resourceState = (r) =>
  r.isolated ? "待清理" : !r.mailOK ? "邮箱异常" : !r.museOK ? "待授权" : owner(r) ? "已分配" : "空闲";
const available = (r) => resourceState(r) === "空闲";
const labels = { seats: "名额与绑定", customers: "客户管理", pool: "资源库存", audit: "操作记录" };
const needsAttention = (r) => !r.mailOK || !r.museOK || r.isolated;
const sections = { seats: "助手列表", customers: "客户列表", pool: "Muse 资源", audit: "操作明细" };
const shortcuts = {
  allCustomers: ["customers", ""],
  usable: ["seats", "可用"],
  free: ["pool", "空闲"],
  pending: ["pool", "待处理"],
};
const actBtn = (k, t, v) => btn(k, t, "", "textbtn", v);
const palette = (x) =>
  ["空闲", "可用", "启用"].includes(x)
    ? "green"
    : ["已暂停", "已到期", "邮箱异常", "已停用", "客户已停用", "已隔离"].includes(x)
      ? "red"
      : ["待清理", "待绑定", "待授权", "待重新授权", "待分配"].includes(x)
        ? "amber"
        : "";
const statePill = (x) => pill(x, palette(x));
const primaryBtn = (k, v) => btn(k, v, "plus", "primary");
function table(headers, rows) {
  if (!rows.length) return empty("暂无匹配记录", "请调整筛选条件，或新增本地演示记录。");
  return `<div class="tablewrap"><table><thead><tr>${headers.map((t) => `<th scope="col">${t}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((val) => `<td>${val}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function list() {
  const match = (...args) => args.join(" ").toLowerCase().includes(search.trim().toLowerCase());
  if (page === "seats")
    return table(
      ["客户 / 登录名", "助手名额", "身份标识", "Muse", "到期时间", "状态", "操作"],
      db.seats
        .filter(
          (s) =>
            match(s.label, customer(s.customer).label, customer(s.customer).login, s.resource, s.binding) &&
            (!filter || s.state === filter),
        )
        .map((s) => [
          `<b>${esc(customer(s.customer).label)}</b><small>${esc(customer(s.customer).login)}</small>`,
          `<span class="binding-name">${assistantMark(32, s.label)}${esc(s.label)}</span>`,
          esc(s.binding || "未绑定"),
          s.resource ? `<span class="resource-id">${esc(s.resource)}</span>` : "—",
          `<span class="due ${s.state === "已到期" ? "past" : ""}">${day(s.until)} <small>${time(s.until)}</small></span>`,
          statePill(s.state),
          `<div class="actions">${actBtn("renew", "续期", s.id)}${actBtn("seat", "管理", s.id)}</div>`,
        ]),
    );
  if (page === "customers")
    return table(
      ["客户名称", "登录名", "助手名额", "浏览器", "状态", "操作"],
      db.customers
        .filter((c) => match(c.label, c.login))
        .map((c) => [
          `<b>${esc(c.label)}</b>`,
          esc(c.login),
          db.seats.filter((x) => x.customer === c.id).length,
          c.id === "sample" ? "本机演示" : c.paired ? "已绑定" : "首次登录绑定",
          statePill(c.active ? "启用" : "已停用"),
          `<div class="actions">${c.active ? actBtn("assign", "分配名额", c.id) : ""}${c.paired ? actBtn("unpair", "解绑浏览器", c.id) : ""}${actBtn("toggle", c.active ? "停用" : "恢复", c.id)}</div>`,
        ]),
    );
  if (page === "pool")
    return table(
      ["Muse 编号", "邮箱代号", "批次", "单价", "分配给", "资源状态", "操作"],
      db.resources
        .filter(
          (r) =>
            match(r.id, r.mail, r.batch) &&
            (!filter || (filter === "待处理" ? needsAttention(r) : resourceState(r) === filter)),
        )
        .map((r) => [
          `<b>${esc(r.id)}</b>`,
          esc(r.mail),
          esc(r.batch),
          "¥" + r.cost.toFixed(2),
          owner(r) ? esc(customer(owner(r).customer).label + " / " + owner(r).label) : "—",
          statePill(resourceState(r)),
          actBtn("resource", "检查状态", r.id),
        ]),
    );
  return table(
    ["操作时间", "操作内容", "操作对象"],
    db.logs.filter((x) => match(x.target, x.action)).map((x) => [fmt(x.at), esc(x.action), esc(x.target)]),
  );
}
function render() {
  const free = db.resources.filter(available).length;
  const nav = (k, ic, n = 0) => menuItem(k, ic, labels[k], page === k, n);
  const stats = [
    [
      "客户总数",
      db.customers.length,
      "users",
      "allCustomers",
      db.customers.filter((c) => c.active).length + " 个已启用",
    ],
    [
      "可用名额",
      db.seats.filter((x) => x.state === "可用").length,
      "shield",
      "usable",
      "共 " + db.seats.length + " 个名额",
    ],
    ["空闲资源", free, "stack", "free", "共 " + db.resources.length + " 个资源"],
    [
      "待处理资源",
      db.resources.filter(needsAttention).length,
      "task",
      "pending",
      db.resources.filter((r) => r.isolated).length + " 个待清理",
    ],
  ];
  const filters =
    page === "seats"
      ? ["可用", ...db.seats.map((x) => x.state)]
      : page === "pool"
        ? ["空闲", "待处理", ...db.resources.map(resourceState)]
        : [];
  const act =
    page === "seats"
      ? primaryBtn("assign", "分配名额")
      : page === "customers"
        ? primaryBtn("customer", "新增客户")
        : page === "pool"
          ? primaryBtn("stock", "登记资源")
          : "";
  $("app").innerHTML =
    `<div class="shell ${navOpen ? "openNav" : ""}"><header class="mobilebar">${ib("toggleNav", "打开导航", "menu")}${brand}<span>管理端</span></header>
    <aside class="sidebar"><div class="topbrand">${brand}${ib("toggleNav", "关闭导航", "close", "", "phoneonly")}</div>
    <div class="navhint second">运营管理 · 本机演示</div><nav>${nav("seats", "stack")}${nav("customers", "contacts")}${nav("pool", "archive")}${nav("audit", "clock")}</nav>
    <div class="grow"></div><div class="health">${icon("shield")}仅限本机使用</div></aside><div class="veil" data-act="toggleNav"></div>
    <main class="main"><div class="scroll page admin">
    ${heading(labels[page], "授权管理台　/　本机试用环境", btn("reload", "刷新", "refresh") + act)}
    <div class="adminstats">${stats.map(([k, v, g, id, note]) => `<button class="panel" data-act="shortcut" data-id="${id}" aria-label="查看${k}，${v} 个"><span class="tile">${icon(g, 21)}</span><span><b>${k}</b><strong>${v}</strong></span>${icon("right", 16)}<small>${note}</small></button>`).join("")}</div>
    ${callout(page === "pool" ? "库存只登记代号与可用状态。回收后须完成清理确认才可再分配。" : "本机管理演示不接入真实服务。请使用虚构标识，勿输入真实密码或第三方登录凭据。")}
    <section class="panel registry"><div class="row wrap"><h2>${sections[page]}</h2><span class="grow"></span>
      ${filters.length ? select("filter", { "": "所有状态", ...Object.fromEntries(filters.map((k) => [k, k])) }, filter) : ""}
      <label class="search">${icon("search", 16)}<input name="adminSearch" type="search" placeholder="搜索当前列表" value="${esc(search)}" aria-label="搜索当前列表"></label>
    </div><div id="records">${list()}</div></section>
    ${
      page === "pool"
        ? `<section class="panel"><h2>采购批次</h2>${table(
            ["批次", "数量", "登记成本", "待处理"],
            [...new Set(db.resources.map((x) => x.batch))].map((k) => {
              const rows = db.resources.filter((x) => x.batch === k);
              return [
                esc(k),
                rows.length,
                "¥" + rows.reduce((a, x) => a + x.cost, 0).toFixed(2),
                rows.filter(needsAttention).length,
              ];
            }),
          )}</section>`
        : ""
    }
    <p class="muted smallprint">工作空间按绑定身份隔离。管理台不保存聊天内容。记录时间为北京时间。</p>
    </div></main></div>`;
  document.querySelector("select[name=filter]")?.setAttribute("aria-label", "按状态筛选");
}
async function reload() {
  db = await post("registry");
  render();
}
async function save(body) {
  db = await post("change", { ...body, revision: db.revision });
  search = "";
  filter = "";
  render();
  toast("已更新本地管理记录");
}
const months = () =>
  field(
    "使用期限",
    select("months", { 1: "1 个月", 3: "3 个月", 6: "6 个月", 12: "12 个月" }, "1"),
    "自然月计算，提前续费从原到期时间顺延。",
  );
const stockChoices = () =>
  Object.fromEntries(db.resources.filter(available).map((r) => [r.id, r.id + " · " + r.mail]));
const warning = (title, detail, action, data) =>
  modal(title, callout(detail, "warn"), action, () => save(data));
async function act(key, id) {
  const c = customer(id),
    r = db.resources.find((x) => x.id === id),
    s = db.seats.find((x) => x.id === id);
  switch (key) {
    case "toggleNav":
      navOpen = !navOpen;
      render();
      break;
    case "shortcut":
    case "page":
      [page, filter] = key === "page" ? [id, ""] : shortcuts[id];
      navOpen = false;
      search = "";
      await reload();
      break;
    case "reload":
      await reload();
      toast("状态已刷新");
      break;
    case "customer":
      modal(
        "新增试用客户",
        field("客户名称", input("label", "", 'maxlength="24" required')) +
          field(
            "登录名",
            input("login", "", 'maxlength="24" required autocomplete="off"'),
            "3–24 位英文字母、数字、点、下划线或短横线。",
          ) +
          field(
            "设置本地试用密码",
            input(
              "password",
              "",
              'type="password" minlength="10" maxlength="96" autocomplete="new-password" required',
            ),
            "仅供试用，请不要复用真实密码。首次登录绑定浏览器。",
          ),
        "创建试用客户",
        (b) => save({ op: key, ...b }),
      );
      break;
    case "unpair":
    case "toggle":
      warning(
        (key === "unpair" ? "解除浏览器绑定" : c.active ? "停用客户" : "恢复客户") + " · " + c.label,
        "该操作将结束当前客户的现有会话。更换浏览器不会自动迁移任何聊天数据。",
        "确认",
        { op: key, customer: c.id },
      );
      break;
    case "assign": {
      if (!db.resources.some(available)) throw Error("没有空闲资源，请先补充库存。");
      if (!db.customers.some((x) => x.active)) throw Error("没有启用中的客户。");
      modal(
        "分配独立助手名额",
        field(
          "客户",
          select(
            "customer",
            Object.fromEntries(
              db.customers.filter((x) => x.active).map((x) => [x.id, x.label + " · " + x.login]),
            ),
            id,
          ),
        ) +
          field("名额名称", input("label", "", 'required maxlength="24" placeholder="例如 小雨"')) +
          field(
            "他趣身份代号",
            input("binding", "", 'maxlength="48" placeholder="只填虚构标识，可稍后绑定"'),
          ) +
          field("资源", select("resource", { "": "自动选择空闲资源", ...stockChoices() }, "")) +
          months(),
        "确认分配",
        (b) => save({ op: key, ...b }),
      );
      break;
    }
    case "renew":
      modal("续期 · " + s.label, callout("当前到期时间 " + fmt(s.until)) + months(), "确认续期", (b) =>
        save({ op: key, seat: id, ...b }),
      );
      break;
    case "seat":
      modal(
        "管理名额 · " + s.label,
        `<dl class="facts"><dt>客户</dt><dd>${esc(customer(s.customer).label)}</dd>
      <dt>身份代号</dt><dd>${esc(s.binding || "待绑定")}</dd><dt>资源</dt><dd>${esc(s.resource || "未分配")}</dd>
      <dt>会员到期</dt><dd>${fmt(s.until)}</dd><dt>状态</dt><dd>${statePill(s.state)}</dd></dl>
      ${callout("换资源保留本人工作区，换身份则打开空白工作区。")}
      <div class="actions">${btn("bind", s.binding ? "更换身份" : "绑定身份", "user", "soft", id)}
      ${btn("swap", s.resource ? "更换资源" : "分配资源", "refresh", "soft", id)}
      ${btn("pause", s.paused ? "恢复名额" : "暂停名额", s.paused ? "play" : "pause", "soft", id)}
      ${s.resource ? btn("release", "回收资源", "", "dangertext", id) : ""}</div>`,
      );
      break;
    case "pause":
    case "release":
      warning(
        s.label,
        key === "release"
          ? "回收后原资源会进入待清理状态，助手停止使用。"
          : s.paused
            ? "确认恢复这个名额？"
            : "该名额停止助手工作，不影响其他名额。",
        "确认",
        { op: key, seat: id },
      );
      break;
    case "swap":
      if (!db.resources.some(available)) throw Error("暂无可用的替代资源。");
      modal(
        "分配资源 · " + s.label,
        field("选择空闲资源", select("resource", stockChoices(), "")) +
          callout("如有旧资源，将隔离并等待清理。"),
        "确认",
        (b) => save({ op: key, seat: id, ...b }),
      );
      break;
    case "bind":
      modal(
        "绑定本地身份代号",
        field("新的身份代号", input("binding", "", 'required maxlength="48"')) +
          callout("仅演示绑定。换绑后原本地工作区将不再通过此名额访问，新身份从空白开始。", "warn"),
        "确认绑定",
        (b) => save({ op: key, seat: id, ...b }),
      );
      break;
    case "stock":
      modal(
        "登记一批资源",
        field("采购批次", input("batch", "", 'required maxlength="24"')) +
          field("单价（元）", input("cost", "0", 'type="number" step="0.01" min="0" max="99999" required')) +
          field(
            "资源编号与邮箱代号",
            area("lines", "", 'required placeholder="M010 MAIL010&#10;M011 MAIL011"'),
            "每行一组，以空格分隔。只登记唯一代号，不接收邮箱地址、密码或登录文件。",
          ) +
          callout("登记为可用仅表示本地记录状态，不会登录或验证第三方服务。"),
        "登记库存",
        (b) => save({ op: key, ...b }),
      );
      break;
    case "resource":
      modal(
        "资源状态 · " + r.id,
        callout("以下由管理员人工维护，不连接邮箱和 Muse。") +
          check("mailOK", "邮箱状态可用", r.mailOK) +
          check("museOK", "Muse 授权可用", r.museOK) +
          (r.isolated ? check("cleared", "已确认撤销旧授权并清理原客户关联，可重新分配", false) : ""),
        "更新状态",
        (b) => save({ op: key, resource: id, ...b }),
      );
      break;
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b || b.dataset.act === "close") return;
  e.preventDefault();
  act(b.dataset.act, b.dataset.id).catch((e) => {
    if ($("dialog").open) {
      $("formError").hidden = false;
      $("formError").textContent = e.message;
    } else toast(e.message);
  });
});
document.addEventListener("input", (e) => {
  if (e.target.name === "adminSearch") {
    search = e.target.value;
    $("records").innerHTML = list();
  }
});
document.addEventListener("change", (e) => {
  if (e.target.name === "filter") {
    filter = e.target.value;
    $("records").innerHTML = list();
  }
});
reload().catch(() => {
  $("app").innerHTML = empty(
    "本机管理服务暂时不可用",
    "请检查服务后刷新。",
    btn("reload", "重试", "refresh", "primary"),
  );
});
