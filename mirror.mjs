import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { WebSocket } from "ws";
import { createMirrorServer } from "./vendor/muse-mirror/server.mjs";

// Use the upstream Muse Mirror relay for both real PNG frames and text commands.
// This device peer accepts only a scoped draft command for the synthetic app.
export async function connectMirror(device) {
  const relay = createMirrorServer();
  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  const url = "ws://127.0.0.1:" + relay.address().port + "/ws";
  const session = { sessionId: "draft-lab", secret: randomUUID() };
  async function connect(role) {
    const socket = new WebSocket(url);
    await once(socket, "open");
    const ack = once(socket, "message");
    socket.send(JSON.stringify({ type: "hello", role, ...session, deviceName: "Android 模拟会话" }));
    if (JSON.parse((await ack)[0]).type !== "hello-ack") throw new Error("Mirror 握手失败");
    return socket;
  }
  const peer = await connect("device");
  const viewer = await connect("viewer");
  const pending = new Map();
  let capturing, busy = false;

  peer.on("message", async (raw, binary) => {
    if (binary) return;
    const message = JSON.parse(raw);
    if (message.type !== "text") return;
    const ack = { type: "status", id: message.id };
    if (busy) ack.error = "上一次回填仍在处理。";
    else {
      busy = true;
      try { ack.state = await device.fill(message.target, message.text); }
      catch (err) { ack.error = err.message; }
      finally { busy = false; }
    }
    if (peer.readyState === WebSocket.OPEN) peer.send(JSON.stringify(ack));
  });
  viewer.on("message", (raw, binary) => {
    if (binary) { pending.get("frame")?.resolve(raw); return; }
    const msg = JSON.parse(raw);
    const entry = pending.get(msg.id);
    if (entry) msg.error ? entry.reject(new Error(msg.error)) : entry.resolve(msg.state);
  });
  for (const socket of [peer, viewer]) socket.on("close", () => {
    for (const entry of pending.values()) entry.reject(new Error("Mirror 已断开。"));
  });
  function exchange(id, emit) {
    return new Promise((resolve, reject) => {
      const finish = (fn) => (v) => { clearTimeout(timer); pending.delete(id); fn(v); };
      const timer = setTimeout(() => finish(reject)(new Error("Mirror 回读超时，请查看当前草稿。")), 10000);
      pending.set(id, { resolve: finish(resolve), reject: finish(reject) });
      Promise.resolve().then(emit).catch(finish(reject));
    });
  }
  return {
    fill(target, text) {
      const id = randomUUID();
      return exchange(id, () => viewer.send(JSON.stringify({ type: "text", target, text, id })));
    },
    frame() {
      if (!capturing) capturing = exchange("frame", async () => peer.send(await device.screenshot()))
        .finally(() => { capturing = null; });
      return capturing;
    },
    close() { viewer.close(); peer.close(); relay.close(); }
  };
}
