import { test } from "node:test";
import assert from "node:assert/strict";
import { incoming, trialPrompt, trialReply, trialTag } from "../rehearsal.mjs";

const tag = "SY-1234ABCD";
test("a public label and one fictional line are the only variable prompt data", () => {
  assert.match(trialTag(), /^SY-[0-9A-F]{8}$/);
  assert.equal(trialPrompt(tag),
    "只根据虚构来信“今天去公园拍了晚霞，你喜欢拍照吗？”拟一句简短自然的中文回复。不要用记忆或工具，不要发信。只回一行，格式为 SY-1234ABCD｜回复正文");
  assert(trialPrompt(tag).includes(incoming));
  assert.throws(() => trialPrompt("sample"));
  assert.throws(() => trialPrompt(null));
});
test("a pasted reply stays editable plain text and must belong to this round", () => {
  const reply = "会呀，尤其喜欢拍晚霞。📸";
  assert.equal(trialReply(tag,tag + "｜" + reply + "\n"),reply);
  assert.equal(trialReply(tag,"  " + tag + " | " + reply),reply);
  assert.equal(trialReply(tag,tag + "｜" + "好".repeat(500)).length, 500);
  for (const value of ["", null, "SY-00000000｜上一轮", reply, tag + "｜", tag + "｜回复正文",
      tag + "｜半句\n另一句", tag + "｜有｜两条", tag + "｜换\u2028行", tag + "｜错\u202e位",
      tag + "｜" + "好".repeat(501), tag + "｜" + "好".repeat(1200)]) {
    assert.throws(() => trialReply(tag,value));
  }
  assert.throws(() => trialReply(null,tag + "｜" + reply));
});
