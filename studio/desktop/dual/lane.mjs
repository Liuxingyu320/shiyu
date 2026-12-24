import { randomUUID } from "node:crypto";
import { asksStop, incomingRisk, day } from "../../public/domain.mjs";
import { fixtures, kinds, validateSnapshot, validText } from "./source.mjs";

const incoming = ["first","more","again"];
const isLatest = (job, snapshot) => job && job.seq === snapshot.at(-1)?.seq;
const fresh = (job, now) => job && now >= job.created && now < job.until && day(now) === day(job.created);

// One lane per authorized pair. The renderer can edit a candidate, but the
// authoritative original, account, recipient and approved text stay here.
export class Lane {
  constructor({ box, profile, binding, authorized, clock = Date.now, notify = () => {} }) {
    if (!box || box.route !== profile.route || !fixtures[box.route]) throw Error("通道与拟稿空间不匹配");
    Object.assign(this,{box,profile,binding,authorized,clock,notify});
    this.peer = fixtures[box.route].peer;
    this.rows = [];
    this.state = "starting";
    this.hint = "正在打开独立的演练环境";
    this.sequence = Promise.resolve();
    this.sent = 0;
    this.closed = false;
    this.stopped = false;
    this.needsPerson = false;
    this.review = this.candidate = this.job = this.pending = null;
  }
  view() {
    const fixture=fixtures[this.box.route];
    return {
      route:this.box.route, name:fixture.name, peer:this.peer, source:this.box.label,
      label:this.binding.label, identity:this.binding.binding, topic:fixture.topic,
      state:this.state, hint:this.hint, sent:this.sent, due:this.job?.due,
      candidate:this.candidate && { id:this.candidate.id, text:this.candidate.text, size:this.candidate.size },
      review:this.review && { id:this.review.id, text:this.review.text, until:this.review.until,
        originals:this.rows.slice(-this.candidate.size).map(row=>row.text) },
      pendingText:this.pending?.text,
      rows:this.rows.slice(-12).map(({kind,seq,text})=>({kind,seq,text})),
    };
  }
  set(state,hint) {
    this.state=state;
    this.hint=hint;
    this.notify();
  }
  invalidate() {
    if (this.job) this.profile.cancel?.();
    this.job=this.candidate=this.review=null;
  }
  valid() {
    if (this.closed) return false;
    if (!this.authorized(this.binding)) {
      this.close("名额或分配已变化，请关闭后重新核验");
      return false;
    }
    return true;
  }
  async start() {
    if (!this.valid()) return;
    try {
      await Promise.all([this.profile.start(), this.box.start()]);
      if (!this.valid()) return;
      this.set("idle","已启动，等待虚构来信");
      await this.tick();
    } catch {
      this.close("演练环境未就绪，请关闭后重新打开");
    }
  }
  close(hint="演练已结束") {
    if (this.closed) return this.cleanup;
    this.closed=true;
    this.invalidate();
    this.pending=null;
    this.rows=[];
    this.set("closed",hint);
    this.cleanup=Promise.allSettled([this.box.close(),this.profile.close()]);
    return this.cleanup;
  }
  // Reads and commits are serialized per device, never across accounts.
  // Drafting is deliberately asynchronous so a new event can supersede it.
  enqueue(work) {
    const next=this.sequence.then(async()=>{
      if (!this.valid() || this.state==="starting") return false;
      try { return await work(); }
      catch {
        if (this.valid()) {
          this.invalidate();
          if (this.pending) this.set("unknown","没有可靠回执，只能核对原记录，禁止重试");
          else this.set("offline","通道读取失败，旧草稿已失效。请重新核对");
        }
        return false;
      }
    });
    this.sequence=next.catch(()=>false);
    return next;
  }
  async read() {
    const snapshot=await this.box.read();
    if (!this.valid()) return false;
    if (!validateSnapshot(this.box,snapshot,this.rows)) {
      this.close("来源、会话或消息顺序异常，已断开此通道");
      return false;
    }
    return snapshot;
  }
  consume(snapshot, baseline=false) {
    if (!snapshot || this.closed) return false;
    const added=snapshot.rows.slice(this.rows.length);
    if (!added.length && !baseline) return true;
    const now=this.clock();
    const prior=this.job;
    this.invalidate();
    this.rows=structuredClone(snapshot.rows);
    if (added.some(row=>row.kind==="stop" || (incoming.includes(row.kind) && asksStop(row.text)))) this.stopped=true;
    if (this.stopped) {
      this.set("stopped","对方已明确要求停止联系，本轮不再拟稿");
      return true;
    }
    if (baseline) {
      this.needsPerson=false;
      this.set("idle","已核对通道，只处理下一条新来信");
      return true;
    }
    const last=added.at(-1);
    if (added.some(row=>row.kind==="paid")) {
      this.needsPerson=true;
      this.set("held","存在费用提示，已停止处理");
    } else if (this.needsPerson) {
      this.set("held","仍由本人处理，恢复后只处理新来信");
    } else if (added.some(row=>row.kind==="self" || row.kind==="out")) {
      this.needsPerson=true;
      this.set("held","本人已回复，已取消本轮草稿");
    } else if (added.some(row=>!incoming.includes(row.kind) || incomingRisk(row.text))) {
      this.needsPerson=true;
      this.set("held","这条涉及联系方式等敏感内容，请本人处理");
    } else {
      const merge=prior && this.state==="waiting" && now<prior.due &&
        now>=prior.created && day(prior.created)===day(now);
      const created=merge ? prior.created : now;
      const texts=[...(merge ? prior.texts : []), ...added.map(row=>row.text)];
      this.job={created, seq:last.seq, texts, due:Math.min(now+3000,created+10000)};
      this.set("waiting",texts.length===1 ? "已自动收到来信，等待对方说完" : "已合并 "+texts.length+" 条连续来信");
    }
    return true;
  }
  tick() {
    if (this.poll) return this.poll;
    this.poll=this.enqueue(async()=>{
      if (["paused","offline","unknown","stopped"].includes(this.state)) return;
      if (!this.consume(await this.read())) return;
      const now=this.clock();
      if (this.review && !fresh(this.review,now)) this.cancel();
      if (this.candidate && !fresh(this.candidate,now)) {
        this.invalidate();
        this.set("held","草稿已超时，请本人核对新消息");
      }
      if (this.state==="waiting" && this.job) {
        if (now<this.job.created || now-this.job.due>60000 || day(this.job.created)!==day(now)) {
          this.invalidate();
          this.set("held","等待时间过长，请本人核对");
        } else if (now>=this.job.due) this.generate(this.job);
      }
    }).finally(()=>{this.poll=null;});
    return this.poll;
  }
  async generate(job) {
    this.set("writing","独立后台正在用本地规则试写");
    let timer;
    try {
      const result=await Promise.race([
        this.profile.suggest(job.texts),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("超时")),10000);}),
      ]);
      await this.enqueue(async()=>{
        if (this.job!==job || !this.consume(await this.read()) || this.job!==job) return;
        const now=this.clock();
        if (!isLatest(job,this.rows) || !validText(result) || now<job.created || now-job.due>60000 ||
            day(now)!==day(job.created)) {
          this.invalidate();
          this.set("held","没有可用的拟稿结果，请本人核对");
          return;
        }
        this.candidate={id:randomUUID(),seq:job.seq,text:result,size:job.texts.length,created:now,until:now+300000};
        this.job=null;
        this.set("ready","草稿已生成，等你核对");
      });
    } catch {
      if (this.valid() && this.job===job) {
        this.invalidate();
        this.set("held","拟稿未完成，已交给本人处理");
      }
    } finally { clearTimeout(timer); }
  }
  cancel() {
    if (this.state!=="review") return false;
    this.review=null;
    this.set("ready","请修改或重新核对草稿");
    return true;
  }
  action(op,arg={}) {
    return this.enqueue(async()=>{
      if (op==="recheck" && this.state==="unknown") return this.checkReceipt(await this.read());
      if (["unknown","stopped"].includes(this.state)) return false;
      if (op==="resume" && ["paused","offline","held"].includes(this.state)) return this.consume(await this.read(),true);
      if (["paused","offline"].includes(this.state)) return false;
      if (op==="pause") {
        this.invalidate();
        this.set("paused","此账号已暂停，其他账号继续工作");
        return true;
      }
      if (op==="cancel") return arg.id===this.review?.id && this.cancel();
      if (op==="arrive" && kinds.includes(arg.kind)) {
        await this.box.arrive(arg.kind);
        return this.consume(await this.read());
      }
      if (op==="take") {
        this.invalidate();
        this.needsPerson=true;
        this.set("held","已交给本人处理，恢复后只处理新来信");
        return true;
      }
      if (op==="preview" || op==="approve") {
        if (!this.consume(await this.read())) return false;
        const now=this.clock();
        if (!fresh(this.candidate,now) || !isLatest(this.candidate,this.rows)) return false;
        if (op==="preview") {
          if (this.state!=="ready" || arg.id!==this.candidate.id || !validText(arg.text)) return false;
          this.review={id:randomUUID(),seq:this.candidate.seq,text:arg.text,created:now,
            until:Math.min(now+30000,this.candidate.until),run:this.box.run,route:this.box.route,peer:this.peer};
          this.set("review","请核对账号、原文和最终回复");
          return true;
        }
        const review=this.review;
        if (this.state!=="review" || !fresh(review,now) || review.id!==arg.id ||
            !isLatest(review,this.rows) || review.text!==arg.text || !this.valid()) return false;
        // Consume the approval before the first asynchronous write. Never
        // retry an uncertain result, even if the next read fails.
        this.pending=review;
        this.invalidate();
        this.set("sending","正在写入本地模拟会话");
        const result=await this.box.commit(review);
        if (!this.valid()) return false;
        return this.checkReceipt(result);
      }
      return false;
    });
  }
  checkReceipt(snapshot) {
    const p=this.pending;
    if (!p || !snapshot || !validateSnapshot(this.box,snapshot,this.rows)) {
      this.set("unknown","没有可靠回执，只能核对原记录，禁止重试");
      return false;
    }
    const row=snapshot.rows[p.seq];
    if (row?.kind!=="out" || row.receipt!==p.id || row.text!==p.text) {
      if (row && row.kind!=="out") {
        this.pending=null;
        this.consume(snapshot);
      } else this.set("unknown","回执尚未匹配，不会自动重发");
      return false;
    }
    this.sent++;
    this.pending=null;
    this.rows=structuredClone(snapshot.rows.slice(0,p.seq+1));
    this.set("sent","已核对本地模拟回执，没有向外发信");
    if (snapshot.rows.length>this.rows.length) this.consume(snapshot);
    return true;
  }
}
