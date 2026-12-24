import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { day, time, midnight } from "../public/domain.mjs";
import {
  makeRegistry,
  change,
  checkLogin,
  adminView,
  clientView,
  stateOf,
  free,
  plusMonth,
} from "../registry.mjs";
import { startStudio } from "../server.mjs";
const now = midnight("2026-12-13") + 18 * 3600000;
function fixture() {
  let db = makeRegistry(now);
  const send = (op, fields = {}) => (db = change(db, { op, revision: db.revision, ...fields }, now));
  return {
    send,
    get data() {
      return db;
    },
    id: db.seats[0].id,
  };
}
test("natural month calendar uses Shanghai time at month end", () => {
  for (const [source, n, result] of [
    ["2026-01-31", 1, "2026-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2026-12-30", 1, "2027-01-30"],
    ["2028-02-29", 12, "2029-02-28"],
  ]) {
    const t = plusMonth(midnight(source) + 3600000 * 19, n);
    assert.equal(day(t), result);
    assert.equal(time(t), "19:00");
  }
});
test("renewal bases, exact expiry, inventory uniqueness and isolated replacement", () => {
  const x = fixture(),
    [a, b, c] = x.data.seats;
  assert.equal(stateOf(x.data, a, a.until), "已到期");
  x.send("renew", { seat: a.id, months: 1 });
  assert.equal(x.data.seats[0].until, plusMonth(a.until, 1));
  x.send("renew", { seat: c.id, months: 3 });
  assert.equal(x.data.seats[2].until, plusMonth(now, 3));
  assert.throws(() => x.send("swap", { seat: a.id, resource: b.resource }));
  assert.throws(() => x.send("bind", { seat: a.id, binding: b.binding }));
  assert.throws(() =>
    x.send("assign", { label: "违规重复", customer: "sample", months: 1, binding: b.binding }),
  );
  const old = x.data;
  x.send("swap", { seat: a.id, resource: "M004" });
  assert.equal(x.data.seats[0].space, a.space);
  assert.equal(x.data.resources[0].isolated, true);
  assert.equal(free(x.data, x.data.resources[0]), false);
  assert.throws(() => change(x.data, { op: "renew", seat: a.id, months: 1, revision: old.revision }), /刷新/);
  x.send("bind", { seat: a.id, binding: "Alias-A" });
  assert.notEqual(x.data.seats[0].space, a.space);
  assert.equal(x.data.seats[1].space, b.space);
  assert.equal(x.data.seats[0].fixture, undefined);
  x.send("resource", { resource: "M001", mailOK: "yes", museOK: "yes", cleared: "yes" });
  assert(free(x.data, x.data.resources[0]));
  x.send("release", { seat: a.id });
  assert.equal(stateOf(x.data, x.data.seats[0], now), "待分配");
});
test("only a changed seat invalidates pending work after a resource swap or brief suspension", () => {
  const x = fixture();
  const seats = () => clientView(x.data, "sample", now).seats;
  const [first, second] = seats();
  x.send("renew", { seat: first.id, months: 1 });
  assert.equal(seats()[0].accessRevision, first.accessRevision);
  x.send("swap", { seat: first.id, resource: "M004" });
  assert.equal(seats()[0].space, first.space);
  assert.equal(seats()[0].accessRevision, first.accessRevision + 1);
  assert(!JSON.stringify(seats()).includes("M004"));
  for (let i = 0; i < 2; i++) x.send("pause", { seat: first.id });
  assert.equal(seats()[0].state, "可用");
  assert.equal(seats()[0].accessRevision, first.accessRevision + 3);
  x.send("resource", { resource: "M004", mailOK: "yes" });
  x.send("resource", { resource: "M004", mailOK: "yes", museOK: "yes" });
  assert.equal(seats()[0].accessRevision, first.accessRevision + 5);
  assert.deepEqual(seats()[1], second);
});
test("independent resource flags and account switch", () => {
  const x = fixture();
  x.send("resource", { resource: "M001", mailOK: "yes" });
  assert.equal(stateOf(x.data, x.data.seats[0], now), "待重新授权");
  x.send("resource", { resource: "M001", museOK: "yes" });
  assert.equal(stateOf(x.data, x.data.seats[0], now), "邮箱异常");
  x.send("pause", { seat: x.id });
  assert.equal(stateOf(x.data, x.data.seats[0], now), "已暂停");
  x.send("toggle", { customer: "sample" });
  assert.throws(() => clientView(x.data, "sample", now));
});
test("inventory is all-or-nothing, no email or credential file accepted", () => {
  const x = fixture(),
    n = x.data.resources.length;
  const add = (lines) => x.send("stock", { batch: "批次A", cost: "1", lines });
  for (const text of [
    "M011 EMAIL1\nM011 EMAIL2",
    "M011 EMAIL1\nM012 EMAIL1",
    "ABC user@example.test",
    "ABC alias data",
    "M001 NEW",
  ])
    assert.throws(() => add(text));
  assert.equal(x.data.resources.length, n);
  add("M011 EMAIL1\nM012 EMAIL2");
  assert.equal(x.data.resources.length, n + 2);
});
test("new customer, no other customer resources, device pairing, no secrets in public views", () => {
  const x = fixture(),
    password = randomUUID(),
    device = randomUUID();
  x.send("customer", { label: "虚构", login: "abc", password });
  const customer = x.data.customers[1].id;
  assert(!JSON.stringify(adminView(x.data, now)).includes(x.data.customers[1].pass));
  assert(!JSON.stringify(x.data).includes(password));
  assert.equal(clientView(x.data, customer, now).seats.length, 0);
  x.send("assign", { customer, label: "试用", months: 1, binding: "T-123" });
  const v = clientView(x.data, customer, now);
  assert.equal(v.seats.length, 1);
  assert(!JSON.stringify(v).includes("M004"));
  assert(!JSON.stringify(v).includes("MAIL"));
  assert.equal(checkLogin(x.data, "abc", password, device), customer);
  assert.throws(() => checkLogin(x.data, "abc", password, randomUUID()), /其他浏览器/);
  x.send("unpair", { customer });
  assert.equal(checkLogin(x.data, "abc", password, randomUUID()), customer);
});
test("two loopback services restrict method, origin, session and static files", async (t) => {
  const srv = await startStudio({ dir: null, adminPort: 0, clientPort: 0 });
  t.after(srv.close);
  const [a, c] = ["admin", "client"].map((k) => "http://127.0.0.1:" + srv.ports[k]);
  const request = (site, endpoint, payload = {}, from = site, token = "") =>
    fetch(site + "/api/" + endpoint, {
      method: "POST",
      headers: { Origin: from, "Content-Type": "application/json", "X-Studio-Session": token },
      body: JSON.stringify(payload),
    });
  assert.equal((await request(c, "status")).status, 401);
  assert.equal((await request(a, "registry", {}, c)).status, 403);
  assert.equal((await request(c, "registry")).status, 404);
  assert.equal((await fetch(c + "/admin.mjs")).status, 404);
  assert.equal((await fetch(a + "/domain.mjs")).status, 200);
  const { session } = await (await request(c, "login", { demo: true })).json();
  assert.equal((await request(c, "status", {}, c, session)).status, 200);
  const data = await (await request(a, "registry")).json();
  const disabled = await request(a, "change", {
    op: "toggle",
    customer: "sample",
    revision: data.revision,
  });
  assert.equal(disabled.status, 200);
  assert.equal((await request(c, "status", {}, c, session)).status, 401);
  assert.equal((await request(c, "login", { demo: true })).status, 401);
});

test("persisted inventory survives service restart without leaking customer data", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "shiyu-isolated-test-"));
  let srv;
  t.after(async () => {
    if (srv) await srv.close();
    await rm(dir, { recursive: true, force: true });
  });
  const one = async () => startStudio({ dir, adminPort: 0, clientPort: 0 });
  const read = async (route, payload = {}) => {
    const origin = "http://127.0.0.1:" + srv.ports.admin;
    const r = await fetch(origin + "/api/" + route, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    assert.equal(r.status, 200);
    return r.json();
  };
  srv = await one();
  const data = await read("registry");
  const changed = await read("change", { op: "pause", seat: data.seats[0].id, revision: data.revision });
  await assert.rejects(
    () => startStudio({ clientPort: 0, adminPort: srv.ports.admin, dir: null }),
    (e) => e.code === "EADDRINUSE",
  );
  assert.deepEqual(await read("registry"), changed);
  await srv.close();
  srv = await one();
  assert.deepEqual(await read("registry"), changed);
});
