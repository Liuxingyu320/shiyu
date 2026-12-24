// This is intentionally a closed fixture. No workbench record, account
// identifier or IPC confirmation token belongs in the copyable text.
export const incoming = "今天去公园拍了晚霞，你喜欢拍照吗？";
const validTag = tag => typeof tag === "string" && /^SY-[0-9A-F]{8}$/.test(tag);

export function trialTag() {
  return "SY-" + crypto.randomUUID().slice(0, 8).toUpperCase();
}

export function trialPrompt(tag) {
  if (!validTag(tag)) throw Error("演练编号无效。");
  return `只根据虚构来信“${incoming}”拟一句简短自然的中文回复。不要用记忆或工具，不要发信。只回一行，格式为 ${tag}｜回复正文`;
}

export function trialReply(tag, value) {
  if (!validTag(tag)) throw Error("请重新开始演练。");
  if (typeof value !== "string" || value.length > 1024) throw Error("请只粘贴本轮带编号的一行回复。");
  const line = value.trim();
  if (/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(line))
    throw Error("请去掉换行和控制字符。");
  const parts = line.split(/[|｜]/u);
  if (parts.length !== 2 || parts[0].trim() !== tag)
    throw Error("请核对本轮编号和分隔符。");
  const text = parts[1].trim();
  if (!text || text === "回复正文" || text.length > 500)
    throw Error("正文应为 1 至 500 个字符。");
  return text;
}
