export const $ = (id) => document.getElementById(id);
export const esc = (s) =>
  String(s ?? "").replace(
    /[<>&"']/g,
    (k) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[k],
  );
export const selected = (a, b) => (a === b ? " selected" : "");
export const checked = (b) => (b ? " checked" : "");
export const disabled = (b) => (b ? " disabled" : "");
export function options(map, current) {
  return Object.entries(map)
    .map(([v, label]) => `<option value="${esc(v)}"${selected(String(current), v)}>${esc(label)}</option>`)
    .join("");
}
const paths = {
  user: "M15.7 7a3.7 3.7 0 1 1-7.4 0 3.7 3.7 0 0 1 7.4 0z M4.2 20v-1.8c0-6 15.6-6 15.6 0V20",
  contacts:
    "M4 6a3 3 0 0 1 3-3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a3 3 0 0 1-3-3z M2 8h4 M2 12h4 M2 16h4 M14.9 9.4a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 1 1 4.4 0M9.2 16.5c.8-3.6 6.1-3.6 7 0",
  task: "M8 4H5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3 M9 2h6v4H9z M8 14l3 2 5-6",
  book: "M12 6C8 3 6 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7-1-10 2v15",
  sliders:
    "M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2M15 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M10 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0M18 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  shield: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5zM8 12l3 3 5-6",
  lock: "M5 10h14v11H5z M8 10V6a4 4 0 1 1 8 0v4M12 14v3",
  check: "m5 12 4 4 10-10",
  close: "M6 6l12 12M18 6 6 18",
  chevron: "m6 9 6 6 6-6",
  right: "m9 6 6 6-6 6",
  left: "m15 6-6 6 6 6",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6",
  edit: "M4 16 16.6 3.4a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8L8 20l-5 1z M14 6l4 4",
  plus: "M5 12h14M12 5v14",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  calendar:
    "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2 M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2",
  heart: "M12 21 4 13C-3 5 7 0 12 7c5-7 15-2 8 6z",
  bubble: "M5 19 3 22l1-6a9 9 0 1 1 3 3L3 22M9 11h6",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-9v.5",
  spark: "M10 3q0 8 8 9-8 1-8 9-1-8-8-9 7-1 8-9zM18 2v6m-3-3h6m-2 11v4m-2-2h4",
  logout: "M9 4H4v16h5m0-8h12l-4-4m4 4-4 4",
  menu: "M4 6h16M4 12h16M4 18h16",
  pause: "M8 5v14m8-14v14",
  play: "M6 4v16l14-8z",
  archive: "M3 4h18v5H3zM5 9v11h14V9M10 13h4",
  refresh: "M3 10a9 9 0 0 1 15-5l3 4m0-6v6h-6m6 5a9 9 0 0 1-15 5l-3-4m0 6v-6h6",
  cloud: "M8 18H5a4 4 0 0 1 0-8 7 7 0 0 1 14-1 5 5 0 0 1 0 9h-3m-7-4 3-3 3 3m-3-3v10",
  stack: "m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5",
  circle: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  copy: "M8 8h12v13H8zM4 16V3h11",
  talk: "M21 11a8.5 8.5 0 0 1-8.9 8.5 12 12 0 0 1-4-.7L3 21l1.4-5.1A8.2 8.2 0 0 1 3 11C3 6.5 7 3 12 3s9 3.5 9 8z M8 11h.25m3.6 0h.25m3.6 0h.25",
  panel: "M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2zM14 4v16",
  swap: "m7 9 5-5 5 5m-10 6 5 5 5-5",
  bookmark: "M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4V4z",
  writing: "M13 4H6q-3 0-3 3v11q0 3 3 3h11q3 0 3-3v-6M10 11l8-8a2.1 2.1 0 0 1 3 3l-8 8-4 1z",
  history: "M4 8a9 9 0 1 1-.5 7M4 3v5h5M12 7v5l3 2",
  users: "M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0zM3 20v-1q0-5 7-5t7 5v1M17 5q5 3 0 6m2 4q3 1 3 5",
  compass: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM16.5 7.5l-2.7 6.3-6.3 2.7 2.7-6.3z",
  settings:
    "M3 5h8m4 0h6M3 12h2m4 0h12M3 19h11m4 0h3M15 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
};
export const icon = (k, size = 18) =>
  `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
export const brand = `<div class="brand"><svg width="36" height="36" viewBox="0 0 40 40" aria-hidden="true">
  <path d="M4 18C4 8 11 4 20 4h15v11c0 9-8 15-17 15h-5l-9 6Z" fill="var(--logo-fill,#8fceff)"/>
  <path d="M4 30 16 19l6 3L35 9v6c0 9-8 15-17 15h-5l-9 6Z" fill="var(--logo-mid,#4d91ff)"/>
  <path d="M9 25 17 18l5 3 8-8" stroke="var(--logo-stroke,#fff)" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.6"/>
  <circle cx="14" cy="12.5" r="2.4" fill="white"/>
</svg><strong>拾语</strong></div>`;

export const assistantMark = (
  size = 34,
  name = "",
) => `<svg class="assistant-mark art-${name ? (name.codePointAt(0) + 2 * (name.codePointAt(1) || 0) + name.codePointAt(name.length - 1)) % 3 : 0}" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">
  <rect x="0" y="0" width="40" height="40" rx="12" fill="#aed5ff"/>
  <circle cx="26" cy="13" r="6" fill="#fff4c4"/>
  <path d="M0 21 11 14 27 25 40 17v11Q40 40 28 40H12Q0 40 0 28Z" fill="#7299ed"/>
  <path d="M0 25 12 30 26 23 40 20v8Q40 40 28 40H12Q0 40 0 28Z" fill="#4169ca"/>
  <path d="M1 33q10-6 21-2t17 0q-2 9-11 9H12Q4 40 1 33Z" fill="#27469a"/>
  <path d="M2 28q14-6 22 0 6 3 16-2" fill="none" stroke="#f0f6ff" stroke-width="1.3"/>
</svg>`;

// All shapes are local. The landscape is decorative, independent of contact data.
export const waterside = `<svg class="waterside" viewBox="0 0 360 130" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <linearGradient id="mistSky" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop stop-color="#8cb6f9"/><stop offset=".58" stop-color="#e4e4fc"/><stop offset=".82" stop-color="#ffdec0"/>
    </linearGradient>
    <linearGradient id="mistLake" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop stop-color="#91b8fb"/><stop offset=".62" stop-color="#b7d8ff"/><stop offset=".72" stop-color="#ffeadf"/><stop offset=".87" stop-color="#c8dcff"/><stop offset="1" stop-color="#aacfff"/>
    </linearGradient>
  </defs>
  <path fill="url(#mistSky)" d="M0 0h360v130H0z"/>
  <circle fill="#ffedca" cx="259" cy="56" r="23"/>
  <path fill="#fff" opacity=".64" d="M24 32h111q-2-4-19-4-6-3-14-1-7-13-19-4Q65 8 49 27q-23 1-25 5m102 13h73q-3-5-20-4-9-10-23-1-25 0-30 5m167-15h76V17q-30-1-37 6-15-1-17 4z"/>
  <path d="M0 70 59 57 99 64Q142 38 154 50L178 61 208 55 248 70 309 49 360 32V102H0Z" fill="#adbaee"/>
  <path d="M0 37q12-3 22 2l32 16 17-4 36 19 49-8 27 9 49 12H0Z" fill="#779be0"/>
  <path d="M360 46 324 50 299 62 281 63 239 78 208 85 360 90Z" fill="#7198d9"/>
  <path d="M0 52 18 58 44 60 74 70 116 75 169 72 190 77 219 85H0Z" fill="#517bd0"/>
  <path d="M0 82H360V130H0Z" fill="url(#mistLake)"/>
  <path d="M0 64q46 6 79 16t92 7L115 91H0Z" fill="#3e67c0"/>
  <path d="m360 59-40 13-14 3-19 7-37 4h110Z" fill="#3b63b1"/>
  <g stroke="#fffcf5" stroke-linecap="round" stroke-width="1.7" opacity=".95"><path d="M230 87h42m-38 4h16m-5 4h33m-19 5h14m-42 6h26m-3 5h27m-46 5h12M81 95h31m-12 5h22m-49 6h48m91 5h13M170 88h23m103 3h15m-172 18h38"/></g>
  <path d="m0 130 1-46 18-5 28 12 34 6 15 9 50 17 18 7Z" fill="#3157a9"/>
  <path d="M360 84 340 90 328 93 310 103 281 109 300 111 263 120 204 130H360Z" fill="#486cc2"/>
  <g fill="#203f83"><path d="M0 79q15 17 45 26t54 25H0ZM360 94q-24 17-85 36h85z"/>
    <path d="m12 58-6 17h3L0 93h6L0 101h25l-8-15h4l-7-12h3zm21 14-9 23h4l-8 14h27l-8-14h4zm311 7-6 15h2l-7 14h21l-8-14h4z"/>
  </g>
  <g stroke="#365589" stroke-width="1.35" stroke-linecap="round" fill="none"><path d="M190 25q5-1 8 3 2-5 8-6m5 13q4-1 6 2 2-4 6-4m-53 6q3-1 5 1 2-4 6-4"/></g>
  <g transform="translate(219 88)"><path d="M0 12h17l-3 3H3z" fill="#335895"/><path d="M8 11V-3L0 11Z" fill="#fff"/><path d="M10 0v11h5Z" fill="#ffeece"/></g>
</svg>`;

const palette = [
  ["#f2d8bf", "#372d33", "#b35e46", "#ffdbb1"],
  ["#d6e5ec", "#293741", "#3e708c", "#f4c799"],
  ["#e2ddf0", "#4a3634", "#836592", "#ffd6a6"],
  ["#f3dbda", "#7e4936", "#cf6960", "#ffe0c5"],
  ["#e9e6c9", "#594332", "#766c37", "#edb686"],
  ["#d9e7d7", "#393536", "#5e8873", "#ffd9b3"],
  ["#f5e2be", "#835430", "#bd7d43", "#ffdbbd"],
  ["#d6e3f2", "#33374c", "#5c6897", "#eabe98"],
];
export function avatar(c, size = 44) {
  const i = c.avatar % 8,
    [bg, hair, shirt, skin] = palette[i];
  const cut = [
    "M13 30Q11 10 29 10Q50 7 51 30Q42 28 34 18Q31 26 13 30",
    "M15 29Q11 20 16 16L14 9L23 12Q39 3 47 15L53 18L48 31L41 20L23 23L21 20Z",
    "M13 30 Q9 10 34 8Q53 10 51 34L44 21L43 27L34 26L31 19L30 26L20 26L19 22Z",
    "M14 32Q8 20 17 14Q21 7 34 9Q47 7 52 24L49 34L43 24Q28 24 22 16Q22 24 14 32",
    "M14 34Q10 27 14 19Q18 7 33 9Q48 7 50 21L48 34L43 21L32 23L23 21L18 25Z",
    "M14 32Q8 20 14 17Q12 9 22 11Q27 4 35 9Q48 6 48 15Q57 19 49 31L43 21Q40 27 33 22Q24 27 19 21Z",
  ];
  return `<svg width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true" class="portrait"><circle cx="32" cy="32" r="32" fill="${bg}"/>
    ${[0, 2, 3, 6].includes(i) ? `<path d="M13 26Q7 36 11 50Q31 58 54 49Q56 34 49 22Z" fill="${hair}"/>` : ""}
    ${i === 3 ? `<circle cx="36" cy="10" r="8" fill="${hair}"/>` : ""}
    <path d="M7 65Q11 47 32 47T57 65" fill="${shirt}"/>
    <path d="M11 63q4-11 11-12l-2 14zm42 0q-4-11-11-12l2 14z" fill="#291635" opacity=".11"/>
    ${[0, 1, 4, 7].includes(i) ? '<path d="m22 49 6-2h8l6 2-4 7-6-4-6 4z" fill="#fff7f1"/>' : '<path d="M21 49q11 14 22 0" stroke="#fff8e7" stroke-width="2.4" opacity=".7" fill="none"/>'}
    <g fill="${skin}"><path d="M27 40v9q5 7 10 0V40"/><circle cx="16" cy="32" r="3.6"/><circle cx="48" cy="32" r="3.6"/>
    <ellipse cx="32" cy="29" rx="16" ry="18"/></g>
    <path d="M19 27q1 15 16 19-16 1-18-14z" fill="#c86444" opacity=".14"/>
    <path d="${cut[i % 6]}" fill="${hair}"/>
    <path d="M20 20q3-5 10-6m4 0 3 1" fill="none" stroke="#fff" opacity=".17" stroke-width="2.5" stroke-linecap="round"/>
    <path d="M22 27q3-2 6-1m8 0q3-1 6 1" fill="none" stroke="${hair}" opacity=".62" stroke-width="1.3" stroke-linecap="round"/>
    <g fill="#362c2b"><ellipse cx="25" cy="31" rx="1.5" ry="2.1"/><ellipse cx="39" cy="31" rx="1.5" ry="2.1"/></g>
    <path d="M28 38Q32 41 36 38" stroke="#9b5142" stroke-linecap="round" stroke-width="1.6" fill="none"/>
    <path d="M20 35h4m16 0h4" stroke="#df8b78" stroke-width="2.6" opacity=".65" stroke-linecap="round"/>
    ${[1, 6].includes(i) ? '<g fill="none" stroke="#3c3434" stroke-width="1.4"><circle cx="25" cy="31" r="6"/><circle cx="39" cy="31" r="6"/><path d="M31 31h2"/></g>' : ""}</svg>`;
}
export const btn = (key, label, glyph = "", cls = "outlined", id = "", off = false) =>
  `<button type="button" class="btn ${cls}" data-act="${key}" data-id="${esc(id)}"${disabled(off)}>${glyph ? icon(glyph, 16) : ""}${esc(label)}</button>`;
export const ib = (key, label, glyph, id = "", cls = "") =>
  `<button class="ib ${cls}" type="button" data-act="${key}" data-id="${esc(id)}" title="${esc(label)}" aria-label="${esc(label)}">${icon(glyph)}</button>`;
export const pill = (txt, tone = "") => `<span class="pill ${tone}">${esc(txt)}</span>`;
export const empty = (title, detail = "", action = "") =>
  `<div class="empty">${icon("bubble", 30)}<strong>${esc(title)}</strong><p>${esc(detail)}</p>${action}</div>`;
export const check = (name, txt, value, extra = "") =>
  `<label class="tick"><input type="checkbox" name="${name}" value="yes"${checked(value)} ${extra}>${esc(txt)}</label>`;
export function field(label, input, help = "") {
  return `<label class="field"><span>${esc(label)}</span>${input}${help ? `<small>${esc(help)}</small>` : ""}</label>`;
}
export const input = (name, value = "", attrs = "") =>
  `<input name="${esc(name)}" value="${esc(value)}" ${attrs}>`;
export const select = (name, map, current) => `<select name="${name}">${options(map, current)}</select>`;
export const area = (name, value = "", attrs = "") =>
  `<textarea name="${name}" rows="3" ${attrs}>${esc(value)}</textarea>`;
export const callout = (label, tone = "") =>
  `<div class="notice ${tone}">${icon("info", 17)}<span>${esc(label)}</span></div>`;
export async function post(endpoint, body = {}, session = "") {
  const r = await fetch("/api/" + endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(session ? { "X-Studio-Session": session } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5500),
  });
  const d = await r.json();
  if (!r.ok) throw Object.assign(Error(d.error || "操作失败"), { status: r.status });
  return d;
}
let timer;
export function toast(s) {
  $("toast").textContent = s;
  $("toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => {
    $("toast").hidden = true;
  }, 3200);
}
export function modal(title, body, submit, work, extra = "") {
  const d = $("dialog"),
    prev = document.activeElement;
  if (d.open) d.close();
  d.innerHTML = `<form id="modalform"><header><h2 id="dialogTitle">${esc(title)}</h2>${ib("close", "关闭", "close")}</header>
    <div class="modalbody">${body}</div><p id="formError" role="alert" hidden></p>
    <footer>${extra}<span class="grow"></span>${btn("close", submit ? "取消" : "关闭")}${submit ? `<button type="submit" class="btn primary">${esc(submit)}</button>` : ""}</footer></form>`;
  const form = $("modalform");
  d.querySelectorAll('[data-act="close"]').forEach((b) => (b.onclick = () => d.close()));
  d.showModal();
  let busy = false;
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (busy || !work) return;
    busy = true;
    const button = form.querySelector("[type=submit]");
    button.disabled = true;
    try {
      const data = new FormData(form);
      await work(Object.fromEntries(data), data);
      if (form.isConnected) d.close();
    } catch (err) {
      if (form.isConnected) {
        $("formError").hidden = false;
        $("formError").textContent = err.message;
      } else toast(err.message);
    } finally {
      busy = false;
      button.disabled = false;
    }
  };
  d.onclose = () => {
    if (!d.open && prev?.isConnected) prev.focus();
  };
  return form;
}
export const heading = (title, subtitle, actions = "") =>
  `<header class="pagehead"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="actions">${actions}</div></header>`;
export const menuItem = (key, glyph, label, on, count = 0) =>
  `<button class="menuitem ${on ? "on" : ""}" data-act="page" data-id="${key}"${on ? ' aria-current="page"' : ""}>${icon(glyph, 19)}<span>${esc(label)}</span>${count ? `<b>${count}</b>` : ""}</button>`;
