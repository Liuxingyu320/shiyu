import { test } from "node:test";
import assert from "node:assert/strict";
import { activeBinding, allowedRequest, publicEntry, trustedSender, viewport } from "../policy.mjs";
import { createStudioService, studioAsset } from "../../server.mjs";

test("only public addresses and exact, matching origins can be selected", () => {
  assert.equal(publicEntry(""), null);
  for (const value of ["http://demo.example.com", "https://127.0.0.1", "https://app.local", "https://localhost",
      "https://demo.example.com/oauth", "https://demo.example.com?a=1", "https://other@demo.example.com",
      "https://demo.example.com/#fragment", "https://demo.example.com:444", "file:///tmp/fixture"]) {
    assert.throws(() => publicEntry(value));
  }
  const entry = publicEntry("https://demo.example.com/inbox");
  assert(allowedRequest(entry, "https://demo.example.com/home"));
  assert(allowedRequest(entry, "wss://demo.example.com/socket", "webSocket"));
  for (const u of ["https://example.com", "https://domain.demo.example.com", "data:text/html,hello",
      "http://demo.example.com/", "wss://demo.example.com/socket", "shiyu://desk/"]) {
    assert(!allowedRequest(entry, u, "mainFrame"));
  }
  assert(!allowedRequest(null, entry.url));
});

test("seat identity, expiry, pause and swap invalidate the active desktop scope", () => {
  const { request } = createStudioService(null);
  const login = request("client", "/api/login", {demo:true});
  const status = () => request("client", "/api/status", {}, login.session);
  const seat = login.seats[0], first = activeBinding(login, seat.id);
  assert.equal(first.space, seat.space);
  assert.equal(first.revision, seat.accessRevision);
  assert.equal(activeBinding(login, seat.id, seat.until), null);
  assert.equal(activeBinding(login, "missing"), null);
  assert.notEqual(first.key, activeBinding(login, login.seats[1].id).key);
  assert.throws(() => request("client", "/api/registry", {}, login.session));
  const edit = (op, extra = {}) => request("admin", "/api/change", {revision:status().revision, op, seat:seat.id,...extra});
  edit("pause");
  assert.equal(activeBinding(status(), seat.id), null);
  edit("pause");
  const restored = activeBinding(status(), seat.id);
  assert.notEqual(restored.key, first.key);
  edit("swap", {resource:"M004"});
  assert.notEqual(activeBinding(status(), seat.id).key, restored.key);
  edit("bind", {binding:"FICTITIOUS-3"});
  assert.notEqual(activeBinding(status(), seat.id).space, first.space);
  request("client", "/api/logout", {}, login.session);
  assert.throws(status);
});
test("IPC requires the exact local window, main frame and page", () => {
  const frame = {url:"shiyu://desk/panel"};
  const page = {mainFrame:frame};
  const win = {webContents:page,isDestroyed:()=>false};
  const event = {sender:page,senderFrame:frame};
  assert(trustedSender(event,win,"/panel"));
  assert(!trustedSender(event,win,"/"));
  assert(!trustedSender({...event,senderFrame:{...frame}},win,"/panel"));
  assert(!trustedSender({...event,sender:{}},win,"/panel"));
  frame.url="https://demo.example.com/panel";
  assert(!trustedSender(event,win,"/panel"));
  assert.throws(()=>studioAsset("client","/admin.mjs"));
  assert.throws(()=>studioAsset("admin","/app.mjs"));
  assert.throws(()=>studioAsset("panel","/app.mjs"));
});
test("native slot stays outside the controls at both target sizes", () => {
  for(const [w,h] of [[1060,700],[1280,800]]) {
    const b=viewport(w,h);
    assert.equal(b.x+b.width+(w<1140?292:324)+20+25,w);
    assert.equal(b.y+b.height+25,h);
  }
});
