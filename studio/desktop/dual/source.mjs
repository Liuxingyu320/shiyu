import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";

// A closed, local test protocol. Android and the in-memory source share the
// same fictional contacts. Neither accepts a host, package name or phone ID.
export const fixtures = JSON.parse(readFileSync(new URL("./scenarios.json", import.meta.url), "utf8"));
export const kinds = ["first", "more", "again", "risk", "paid", "self", "stop"];
export const routes = ["A", "B"];
export function validText(text) {
  return typeof text === "string" && !!text.trim() && text.length <= 500 &&
    !/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(text);
}
export const rowMatches = (a,b) => a && b && a.seq === b.seq && a.kind === b.kind &&
  a.text === b.text && a.receipt === b.receipt;

export function validateSnapshot(box, snapshot, previous) {
  if (!snapshot || snapshot.run !== box.run || snapshot.route !== box.route ||
      snapshot.peer !== fixtures[box.route]?.peer || !Array.isArray(snapshot.rows) ||
      snapshot.rows.length > 100 || snapshot.rows.length < previous.length) return false;
  const ids = new Set();
  return snapshot.rows.every((row, i) => {
    if (!row || row.seq !== i + 1 || !validText(row.text)) return false;
    if (previous[i] && !rowMatches(previous[i], row)) return false;
    if (row.kind === "out") {
      if (typeof row.receipt !== "string" || !/^[a-f0-9-]{36}$/.test(row.receipt) || ids.has(row.receipt)) return false;
      ids.add(row.receipt);
      return true;
    }
    return row.receipt === undefined && kinds.includes(row.kind) &&
      row.text === fixtures[box.route].lines[row.kind];
  });
}

export class LocalInbox {
  constructor(route) {
    if (!routes.includes(route)) throw Error("测试通道无效");
    this.route = route;
    this.run = randomUUID();
    this.peer = fixtures[route].peer;
    this.rows = [];
    this.label = "本机模拟";
    this.closed = false;
  }
  async start() {
    if (!this.rows.length) await this.arrive("first");
  }
  async read() {
    if (this.closed) throw Error("演练已结束");
    return { run:this.run, route:this.route, peer:this.peer, rows:structuredClone(this.rows) };
  }
  async arrive(kind) {
    if (this.closed || !kinds.includes(kind) || this.rows.length >= 98) throw Error("请重新开始演练");
    this.rows.push({seq:this.rows.length+1, kind, text:fixtures[this.route].lines[kind]});
  }
  async commit(job) {
    if (this.closed || job.run !== this.run || job.route !== this.route || job.peer !== this.peer ||
        !validText(job.text) || !Number.isSafeInteger(job.until) || job.until <= Date.now()) return null;
    const prior = this.rows.find(row => row.receipt === job.id);
    if (prior) return prior.text === job.text && prior.seq === job.seq+1 ? this.read() : null;
    const last = this.rows.at(-1);
    if (!last || last.seq !== job.seq || !["first","more","again"].includes(last.kind) ||
        this.rows.some(row=>row.kind === "stop") || this.rows.length >= 100) return null;
    this.rows.push({seq:job.seq+1,kind:"out",text:job.text,receipt:job.id});
    return this.read();
  }
  close() {
    this.closed = true;
    this.rows.length = 0;
  }
}
