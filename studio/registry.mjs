import { randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { DAY, day, time, midnight } from "./public/domain.mjs";
const id = randomUUID;
const insist = (value, msg) => {
  if (!value) throw Error(msg);
};
export function plusMonth(t, n) {
  const [y, m, d] = day(t).split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return Date.UTC(y, m + n - 1, Math.min(d, last)) - 8 * 3600000 + (t - midnight(day(t)));
}
export const mark = (t) => day(t) + " " + time(t);
export function makeRegistry(now = Date.now()) {
  const customers = [{ id: "sample", login: "demo", label: "山野工作室", active: true, device: null }];
  const resources = Array.from({ length: 9 }, (_, i) => ({
    id: "M0" + (i + 1).toString().padStart(2, "0"),
    mail: "m••" + (i + 1) + "@example.test",
    mailOK: i !== 7,
    museOK: i !== 6,
    isolated: i === 8,
    batch: "演示批次",
    cost: 0,
  }));
  const seats = ["夏日来信", "微风日记", "晚间电台"].map((label, i) => ({
    id: id(),
    customer: "sample",
    label,
    resource: resources[i].id,
    binding: "TQ·0" + (i + 1),
    space: id(),
    until: now + [26, 12, -2][i] * DAY,
    paused: false,
    fixture: i,
  }));
  return {
    revision: 0,
    customers,
    seats,
    resources,
    logs: [{ at: now, action: "本机演示数据已就绪", target: "示例客户" }],
  };
}
export const free = (db, r) =>
  r && r.mailOK && r.museOK && !r.isolated && !db.seats.some((s) => s.resource === r.id);
export function stateOf(db, s, now = Date.now()) {
  const r = db.resources.find((x) => x.id === s.resource);
  if (!db.customers.find((x) => x.id === s.customer)?.active) return "客户已停用";
  if (s.paused) return "已暂停";
  if (now >= s.until) return "已到期";
  if (!r) return "待分配";
  if (r.isolated) return "已隔离";
  if (!r.mailOK) return "邮箱异常";
  if (!r.museOK) return "待重新授权";
  if (!s.binding) return "待绑定";
  return "可用";
}
export function clientView(db, customer, now = Date.now()) {
  const c = db.customers.find((x) => x.id === customer);
  insist(c?.active, "账号已停用");
  return {
    customer: { id: c.id, label: c.label, login: c.login },
    revision: db.revision,
    seats: db.seats
      .filter((s) => s.customer === c.id)
      .map((s) => ({
        id: s.id,
        label: s.label,
        space: s.space,
        accessRevision: s.accessRevision ?? 0,
        until: s.until,
        binding: s.binding,
        fixture: s.fixture,
        state: stateOf(db, s, now),
      })),
  };
}
export function adminView(db, now = Date.now()) {
  return {
    revision: db.revision,
    customers: db.customers.map(({ id, active, login, label, device }) => ({
      id,
      active,
      login,
      label,
      paired: !!device,
    })),
    resources: db.resources,
    seats: db.seats.map((s) => ({ ...s, state: stateOf(db, s, now) })),
    logs: db.logs,
  };
}
const passHash = (label, pwd) => scryptSync(pwd, label, 32);
export function checkLogin(db, login, pwd, device) {
  const c = db.customers.find((c) => c.login === login);
  insist(
    typeof pwd === "string" &&
      pwd.length <= 96 &&
      typeof device === "string" &&
      /^[a-f0-9-]{36}$/.test(device),
    "登录参数无效",
  );
  const match = timingSafeEqual(
    passHash(c?.id || "unknown", pwd),
    Buffer.from(c?.pass || "00".repeat(32), "hex"),
  );
  insist(c && match && c.active, "账号、密码不正确或已停用");
  insist(!c.device || c.device === device, "已绑定其他浏览器，请由管理端先解绑。");
  if (!c.device) {
    c.device = device;
    db.revision++;
    db.logs.unshift({ at: Date.now(), action: "绑定新浏览器", target: c.login });
  }
  return c.id;
}
function title(s, n = 24) {
  insist(
    typeof s === "string" && s.trim().length <= n && s.trim() && !/[\x00-\x1f]/.test(s),
    "请填写 1–" + n + " 字的名称或编号",
  );
  return s.trim();
}
export function change(original, b, now = Date.now()) {
  insist(b.revision === original.revision, "数据已变化，请刷新后重试");
  const db = structuredClone(original);
  const c = db.customers.find((x) => x.id === b.customer);
  const r = db.resources.find((x) => x.id === b.resource);
  const s = db.seats.find((x) => x.id === b.seat);
  const months = Number(b.months);
  const bound = (v) => {
    const v2 = title(v, 48).normalize("NFKC").toUpperCase();
    insist(!/\s/.test(v2) && !db.seats.some((x) => x.binding === v2), "该身份已绑定，或标识含空格");
    return v2;
  };
  let action, target;
  switch (b.op) {
    case "customer": {
      const login = title(b.login).toLowerCase();
      insist(
        /^[a-z0-9_.-]{3,24}$/.test(login) && !db.customers.some((x) => x.login === login),
        "登录名需为 3–24 位字母、数字、点或短横线，且不可重复。",
      );
      insist(
        typeof b.password === "string" && b.password.length >= 10 && b.password.length <= 96,
        "本地试用密码为 10–96 个字符",
      );
      const k = id();
      db.customers.push({
        id: k,
        label: title(b.label),
        login,
        active: true,
        device: null,
        pass: passHash(k, b.password).toString("hex"),
      });
      action = "新增试用客户";
      target = login;
      break;
    }
    case "toggle":
    case "unpair": {
      insist(c, "无此客户");
      if (b.op === "toggle") {
        c.active = !c.active;
        action = c.active ? "恢复客户" : "停用客户";
      } else {
        c.device = null;
        action = "解绑浏览器";
      }
      target = c.login;
      break;
    }
    case "stock": {
      // Only masked, non-login inventory codes are accepted. No session material.
      const batch = title(b.batch),
        cost = Number(b.cost);
      insist(Number.isFinite(cost) && cost >= 0 && cost <= 99999, "请检查采购单价");
      const lines = String(b.lines || "")
        .trim()
        .split(/\r?\n/);
      insist(lines.length <= 100, "每批最多 100 组");
      for (const [i, l] of lines.entries()) {
        const [ref, mail, ...rest] = l.trim().split(/\s+/);
        insist(
          !rest.length &&
            /^[A-Za-z0-9_-]{2,24}$/.test(ref) &&
            /^[\p{L}0-9_.•*-]{2,36}$/u.test(mail || "") &&
            !db.resources.some(
              (x) => x.id.toLowerCase() === ref.toLowerCase() || x.mail.toLowerCase() === mail.toLowerCase(),
            ),
          "第 " + (i + 1) + " 行重复或格式错误，请仅使用资源编号和唯一邮箱代号。",
        );
        db.resources.push({ id: ref, mail, batch, cost, mailOK: true, museOK: true, isolated: false });
      }
      target = batch;
      action = "登记 " + lines.length + " 组资源";
      break;
    }
    case "resource": {
      insist(r, "资源不存在");
      if (r.isolated && b.cleared === "yes") r.isolated = false;
      r.mailOK = b.mailOK === "yes";
      r.museOK = b.museOK === "yes";
      action = "更新资源状态";
      target = r.id;
      break;
    }
    case "assign": {
      insist(c?.active && Number.isInteger(months) && months >= 1 && months <= 36, "检查客户及期限");
      const unit = b.resource ? r : db.resources.find((x) => free(db, x));
      insist(free(db, unit), "没有可分配的空闲资源");
      const seat = {
        id: id(),
        customer: c.id,
        label: title(b.label),
        resource: unit.id,
        binding: b.binding ? bound(b.binding) : "",
        space: id(),
        until: plusMonth(now, months),
        paused: false,
      };
      db.seats.push(seat);
      target = c.login + " · " + seat.label + " · " + unit.id;
      action = "分配 " + months + " 个月";
      break;
    }
    case "renew":
    case "pause":
    case "swap":
    case "bind":
    case "release": {
      insist(s, "找不到该名额");
      target = db.customers.find((x) => x.id === s.customer).login + " · " + s.label;
      if (b.op === "renew") {
        insist(Number.isInteger(months) && months >= 1 && months <= 36, "续期应为 1–36 个月");
        s.until = plusMonth(Math.max(s.until, now), months);
        action = "续期 " + months + " 个月";
      } else if (b.op === "pause") {
        s.paused = !s.paused;
        action = s.paused ? "暂停名额" : "恢复名额";
      } else if (b.op === "bind") {
        s.binding = bound(b.binding);
        s.space = id();
        delete s.fixture;
        action = "更新身份绑定";
      } else {
        if (b.op === "swap") insist(free(db, r), "新资源不可用");
        const old = db.resources.find((x) => x.id === s.resource);
        if (old) {
          old.isolated = true;
          target += " · " + old.id;
        }
        if (b.op === "release") {
          insist(old, "名额没有可回收的资源");
          s.resource = null;
          action = "回收并隔离资源";
        } else {
          s.resource = r.id;
          action = "分配资源 " + r.id;
        }
      }
      break;
    }
    default:
      throw Error("未知管理操作");
  }
  // Changing a resource can leave an apparently usable seat and the same
  // contact store. Invalidate its pending work without disclosing inventory.
  const affected =
    b.op === "resource"
      ? db.seats.filter((unit) => unit.resource === r.id)
      : ["swap", "release", "bind", "renew", "pause"].includes(b.op)
        ? [s]
        : [];
  for (const unit of affected) {
    const prior = original.seats.find((x) => x.id === unit.id);
    if (
      prior.space !== unit.space ||
      prior.resource !== unit.resource ||
      stateOf(original, prior, now) !== stateOf(db, unit, now)
    ) {
      unit.accessRevision = (prior.accessRevision ?? 0) + 1;
    }
  }
  db.revision++;
  db.logs.unshift({ action, target, at: now });
  db.logs = db.logs.slice(0, 500);
  return db;
}
