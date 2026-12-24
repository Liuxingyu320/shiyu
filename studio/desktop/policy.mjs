import { isIP } from "node:net";

// This is a public entry address, never a post-login or callback URL. A
// specific deployment supplies it. The workbench cannot navigate arbitrary URLs.
export function publicEntry(value) {
  if (!value) return null;
  const invalid = () => { throw Error("请使用已核对的 HTTPS 公开入口，不含登录信息、查询参数或片段。"); };
  if (typeof value !== "string" || value.length > 260 || /[\\@?#\s]/u.test(value)) invalid();
  let u;
  try { u = new URL(value); } catch { invalid(); }
  const host = u.hostname;
  if (u.protocol !== "https:" || u.port || u.username || u.password || isIP(host) ||
      !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,30}$/u.test(host) ||
      /\.(?:local|localhost|internal|home|lan|invalid|onion)$/i.test(host) ||
      u.pathname.split("/").some(part=>!/^[a-zA-Z0-9_.-]{0,32}$/u.test(part)) ||
      /(?:^|\/)(?:token|login[-_]?key|auth[-_]?token|session|callback|reset|oauth)(?:\/|$)/i.test(u.pathname)) invalid();
  return Object.freeze({url:u.href, origin:u.origin, host});
}

export function allowedRequest(entry, address, type) {
  if (!entry) return false;
  try {
    const target = new URL(address);
    if (target.username || target.password) return false;
    if (type === "webSocket" && target.protocol === "wss:") target.protocol = "https:";
    if (target.origin !== entry.origin) return false;
    return target.protocol === new URL(entry.origin).protocol;
  } catch { return false; }
}

export function activeBinding(account, seatId, now = Date.now()) {
  const seat = account?.seats?.find(s=>s.id===seatId);
  if (!account?.customer?.id || !seat?.id || !seat.space || !seat.binding || seat.state !== "可用" ||
      !Number.isSafeInteger(seat.until) || seat.until <= now) return null;
  const generation = seat.accessRevision ?? account.revision;
  if (!Number.isSafeInteger(generation) || generation < 0) return null;
  return {
    key: JSON.stringify([account.customer.id, seat.id, seat.space, seat.binding, generation]),
    seat:seat.id, space:seat.space, revision:generation,
    label: seat.label, binding:seat.binding, until:seat.until,
  };
}

export const desktopOrigin = "shiyu://desk";
export function trustedSender(event, window, path) {
  if (!window || window.isDestroyed()) return false;
  const page=window.webContents;
  return event.sender === page && !!event.senderFrame && event.senderFrame === page.mainFrame &&
    event.senderFrame.url.split("#")[0] === desktopOrigin + path;
}

export function viewport(width, height) {
  // Exactly mirrors the CSS layout of the native browser slot. Never allow
  // an untrusted guest or renderer to choose its own bounds.
  const side = width < 1140 ? 292 : 324;
  return { x:25, y:161, width:Math.max(1,width - 50 - 20 - side), height:Math.max(1,height-186) };
}
