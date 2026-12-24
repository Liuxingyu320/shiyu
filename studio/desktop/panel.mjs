import { $, avatar, assistantMark, brand, icon, waterside } from "./ui.mjs";
import { trialTag, trialPrompt, trialReply } from "./rehearsal.mjs";

const api = window.shiyuPanel;
const checks = {
  cookie:"Cookie", storage:"本地存储", indexedDB:"数据库",
  restricted:"网页权限", fresh:"新会话空白", hidden:"后台不可见",
};
let round = null;
let tag = null;
const initialPrompt = $("prompt").textContent;
$("copyHint").textContent = /Mac/.test(navigator.platform) ? "按 ⌘C 复制" : "按 Ctrl+C 复制";
for (const el of document.querySelectorAll("[data-icon]")) el.innerHTML = icon(el.dataset.icon, 17);
$("logo").innerHTML = brand;
$("landscape").innerHTML = waterside +
  '<div class="postcard">' + avatar({avatar:3}, 32) + '</div><div class="reply">' + icon("writing", 24) + '</div>';
$("back").onclick = () => api.back();

function warn(text) {
  $("warning").hidden = !text;
  $("warning").textContent = text;
}
function showManual(open) {
  $("manualStep").hidden = !open;
  $("draftStep").hidden = open;
  $("instruction").value = open ? trialPrompt(tag) : "";
  $("returned").value = "";
  $("returned").placeholder = open ? tag + "｜回复正文" : "";
  $("invalid").hidden = true;
  $("useManual").disabled = true;
}
function toggle(active) {
  tag = active ? trialTag() : null;
  showManual(false);
  $("prompt").textContent = initialPrompt;
  $("platforms").hidden = $("checkCard").hidden = $("welcome").hidden = active;
  $("practice").hidden = !active;
  $("source").textContent = active ? "模拟会话" : "他趣会话";
  $("link").textContent = active ? "虚构来信" : "未连接";
  $("footnote").textContent = active
    ? "5 分钟后结束，关闭即清空本轮。"
    : "切换名额、暂停助手或退出时，临时会话将关闭。";
  $("reply").value = "";
  $("reply").readOnly = false;
  $("manual").disabled = $("example").disabled = false;
  $("decision").textContent = "仅在此窗口预览，不会发送。";
  $("decision").className = "";
  $("ack").checked = false;
  $("ack").disabled = $("confirm").disabled = true;
  $("confirm").hidden = $("review").hidden = $("choices").hidden = false;
}
$("check").onclick = async () => {
  warn("");
  $("start").disabled = $("check").disabled = true;
  $("status").className = "pill";
  $("status").textContent = "正在检查";
  $("results").hidden = true;
  try {
    const report = await api.check();
    const names = Object.keys(checks);
    if (!report) throw Error();
    $("results").innerHTML = names.map(k => '<li class="' + (report[k] ? "" : "fail") + '">' +
      icon(report[k] ? "check" : "close", 14) + checks[k] + "</li>").join("");
    $("results").hidden = false;
    if (!names.every(k => report[k] === true)) throw Error();
    $("status").className = "pill green";
    $("status").textContent = "全部通过";
  } catch {
    $("status").textContent = "未通过";
    warn("隔离自检未完成，请关闭窗口后重试。");
  } finally {
    $("check").disabled = false;
    $("start").disabled = $("status").textContent !== "全部通过";
  }
};
$("start").onclick = async () => {
  warn("");
  $("start").disabled = $("check").disabled = true;
  try {
    round = await api.practice();
    if (!round) throw Error();
    toggle(true);
    $("reply").focus();
  } catch {
    warn("演练页没有载入，请检查名额后重新打开联调窗口。");
  } finally {
    $("start").disabled = $("check").disabled = false;
  }
};
$("stop").onclick = async () => {
  warn("");
  $("stop").disabled = true;
  try {
    if (!(await api.stop())) throw Error();
    round = null;
    toggle(false);
    $("start").focus();
  } catch {
    api.back();
  } finally {
    $("stop").disabled = false;
  }
};
function changed() {
  $("ack").checked = false;
  $("ack").disabled = !$("reply").value.trim();
  $("manual").disabled = $("example").disabled = $("reply").value.length > 0;
  if (!$("reply").value) $("prompt").textContent = initialPrompt;
  $("confirm").disabled = true;
}
$("reply").oninput = changed;
$("manual").onclick = () => {
  if (!round || !tag || $("reply").value || $("reply").readOnly) return;
  showManual(true);
  $("instruction").focus();
  $("instruction").select();
};
$("selectPrompt").onclick = () => {
  $("instruction").focus();
  $("instruction").select();
};
$("cancelManual").onclick = () => {
  showManual(false);
  $("manual").focus();
};
$("returned").oninput = () => {
  $("invalid").hidden = true;
  $("useManual").disabled = !$("returned").value.trim();
};
$("useManual").onclick = () => {
  if (!round || !tag || $("reply").value || $("reply").readOnly || $("manualStep").hidden) return;
  try {
    $("reply").value = trialReply(tag, $("returned").value);
    showManual(false);
    $("prompt").textContent = "本轮手动带回，来源未验证。请核对原文和回复。";
    changed();
    $("reply").focus();
  } catch (error) {
    $("invalid").hidden = false;
    $("invalid").textContent = error.message;
    $("returned").focus();
  }
};
$("example").onclick = () => {
  if ($("reply").value || $("reply").readOnly) return;
  $("reply").value = "喜欢呀，尤其是太阳刚落下去那几分钟。你今天拍到的晚霞是什么颜色？";
  changed();
  $("reply").focus();
};
$("ack").onchange = () => { $("confirm").disabled = !$("ack").checked || !$("reply").value.trim(); };
$("confirm").onclick = async () => {
  if (!round || !$("ack").checked || !$("reply").value.trim()) return;
  const submitted = round;
  $("reply").readOnly = $("choices").hidden = $("confirm").hidden = $("review").hidden = true;
  try {
    const confirmed = await api.confirm(submitted);
    if (round !== submitted) return;
    if (!confirmed) throw Error();
    $("decision").className = "done";
    $("decision").textContent = "草稿已核对 · 未发送";
  } catch {
    if (round === submitted) warn("当前演练已失效，请结束后重试。");
  }
};
const info = await api.info();
if (info) {
  $("account").innerHTML = assistantMark(30, info.label) + "<span></span>";
  $("account").lastChild.textContent = info.label + "　·　" + info.binding;
  $("start").disabled = false;
}
