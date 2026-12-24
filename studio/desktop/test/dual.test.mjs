import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as flush } from "node:timers/promises";
import { Lane } from "../dual/lane.mjs";
import { fixtures, LocalInbox } from "../dual/source.mjs";

function setup(route="A", suggest=async texts=>route+" 草稿 "+texts.length) {
  const box = new LocalInbox(route);
  let now=Date.now(), access=true, calls=0;
  const profile={route, start:async()=>{}, suggest:async t=>{calls++;return suggest(t);}, close:()=>{}};
  const lane = new Lane({box,profile,binding:{label:"练习"+route,binding:"TQ"+route},
    authorized:()=>access,clock:()=>now});
  return {
    lane,box,deny:()=>{access=false;},calls:()=>calls,
    async advance(ms=3100) { now+=ms; await lane.tick(); await flush(); await lane.sequence; },
    async ready(){await lane.start();await this.advance();assert.equal(lane.state,"ready");},
    async preview(text="手动修订  📷\n第二行"){
      const id=lane.candidate.id;
      assert.equal(await lane.action("preview",{id,text}),true);
      return {id:lane.review.id,text};
    },
  };
}

test("same name, separate profiles and separate targets, concurrent sends require two reviews",async()=>{
  const a=setup(),b=setup("B");
  await Promise.all([a.ready(),b.ready()]);
  assert.equal(a.lane.view().name,b.lane.view().name);
  assert.notEqual(a.lane.view().peer,b.lane.view().peer);
  const one=await a.preview(), two=await b.preview("第二路");
  assert.equal((await a.box.read()).rows.length,1);
  assert.equal((await b.box.read()).rows.length,1);
  assert.equal(await b.lane.action("approve",one),false);
  assert.equal(await a.lane.action("approve",{...one,text:"已改"}),false);
  assert.deepEqual(await Promise.all([a.lane.action("approve",one),a.lane.action("approve",one)]),[true,false]);
  assert.equal((await a.box.read()).rows[1].text,one.text);
  assert.equal((await b.box.read()).rows.length,1);
  assert.equal(await b.lane.action("approve",two),true);
  assert.equal((await b.box.read()).rows[1].text,two.text);
});

test("quiet window merges a burst, single operation at ten seconds, duplicate polls ignored",async()=>{
  const t=setup();await t.lane.start();
  for(let i=0;i<4;i++){ await t.advance(2300); await t.lane.action("arrive",{kind:"more"}); }
  assert.equal(t.calls(),0);
  await t.advance(800);
  assert.equal(t.lane.candidate.size,5);
  await t.advance(25);
  assert.equal(t.calls(),1);
  assert.equal(t.lane.state,"ready");
  assert.equal((await t.box.read()).rows.length,5);
  await t.preview();
  assert.deepEqual(t.lane.view().review.originals,t.box.rows.map(r=>r.text));
});

test("late result cannot replace the newest incoming message, no stale approval or replay",async()=>{
  const wait=Promise.withResolvers();
  const t=setup("A",async rows=>rows.at(-1)===fixtures.A.lines.first ? wait.promise : "新的回复");
  await t.lane.start(); await t.advance();assert.equal(t.lane.state,"writing");
  await t.box.arrive("more"); await t.advance(1);
  wait.resolve("过期回复");await flush();await t.advance();
  assert.equal(t.lane.candidate.text,"新的回复");
  const old=await t.preview();
  await t.box.arrive("again");
  assert.equal(await t.lane.action("approve",old),false);
  await t.advance();assert.equal(t.lane.state,"ready");
  assert.equal(await t.lane.action("approve",old),false);
  assert.equal(t.lane.sent,0);
});

test("approval expires, cancellation cannot be replayed, only reviewed content is accepted",async()=>{
  const t=setup();await t.ready();
  const first=await t.preview();
  assert(await t.lane.action("cancel",first));
  const second=await t.preview("新版本");
  assert(!(await t.lane.action("approve",first)));
  await t.advance(30001);
  assert.equal(t.lane.state,"ready");
  assert(!(await t.lane.action("approve",second)));
  assert(!(await t.lane.action("preview",{id:t.lane.candidate.id,text:"  "})));
  assert(!(await t.lane.action("preview",{id:t.lane.candidate.id,text:"字".repeat(501)})));
  await t.advance(300001);
  assert.equal(t.lane.state,"held");
});

test("pause ignores old messages, manual handling and fees suspend suggestions, stop is sticky",async()=>{
  const t=setup();await t.ready(); const a=await t.preview();
  await t.lane.action("pause");await t.box.arrive("more");
  assert(!(await t.lane.action("approve",a)));
  await t.lane.action("resume");await t.advance();assert.equal(t.lane.state,"idle");
  for (const kind of ["risk","paid","self"]) {
    await t.lane.action("arrive",{kind});await t.advance();
    assert.equal(t.lane.state,"held");
    assert(!t.lane.candidate);
    await t.lane.action("resume");
  }
  await t.lane.action("take"); await t.lane.action("arrive",{kind:"again"});await t.advance();
  assert.equal(t.lane.state,"held");
  await t.lane.action("resume");
  await t.lane.action("arrive",{kind:"stop"});
  assert(!(await t.lane.action("resume")));
  await t.box.arrive("again");await t.advance();
  assert.equal(t.lane.state,"stopped");
  assert.equal(t.calls(),1);
});

test("a lost receipt is reconciled from the device without a second commit",async()=>{
  const t=setup();await t.ready();const ticket=await t.preview();
  let writes=0;
  const commit=t.box.commit.bind(t.box);
  t.box.commit=async j=>{writes++;await commit(j);throw Error("lost ack");};
  assert(!(await t.lane.action("approve",ticket)));
  assert.equal(t.lane.state,"unknown");
  assert.equal(t.lane.view().pendingText,ticket.text);
  assert(!(await t.lane.action("approve",ticket)));
  assert(!(await t.lane.action("resume")));
  assert(await t.lane.action("recheck"));
  assert.equal(t.lane.state,"sent");
  assert.equal(t.lane.view().pendingText,undefined);
  assert.equal(writes,1);
  assert.equal(t.lane.sent,1);
});

test("fake Android-style source checks the latest sequence again at the point of writing",async()=>{
  const t=setup();await t.ready();const ticket=await t.preview();
  const commit=t.box.commit.bind(t.box);
  t.box.commit=async j=>{await t.box.arrive("self");return commit(j);};
  assert(!(await t.lane.action("approve",ticket)));
  assert.equal(t.lane.state,"unknown");
  assert(!(await t.lane.action("recheck")));
  assert.equal(t.lane.state,"held");
  assert.equal(t.box.rows.filter(r=>r.kind==="out").length,0);
});

test("wrong source, malformed cursor, replaced history and unauthorized actions fail closed",async()=>{
  for(const field of ["route","run","peer","row","cursor"]) {
    const t=setup();await t.ready();
    const pre=await t.preview();
    const forged=await t.box.read();
    if(field==="row") forged.rows[0].text="不匹配";
    else if(field==="cursor") forged.rows=[];
    else forged[field]="changed";
    t.box.read=async()=>forged;
    assert(!(await t.lane.action("approve",pre)));
    assert(t.lane.closed);
  }
  const a=setup(),b=setup("B");
  await Promise.all([a.ready(),b.ready()]);
  const req=await a.preview();a.deny();
  assert(!(await a.lane.action("approve",req)));
  assert(a.lane.closed);
  assert.equal(b.lane.state,"ready");
});

test("source failure does not silently reuse a pending approval", async()=>{
  const t=setup();await t.ready();const old=await t.preview();
  const read=t.box.read.bind(t.box);
  t.box.read=()=>Promise.reject(Error("test disconnect"));
  await t.advance(1); assert.equal(t.lane.state,"offline");
  t.box.read=read;
  assert(await t.lane.action("resume"));
  assert(!(await t.lane.action("approve",old)));
  assert.equal(t.lane.state,"idle");
  await t.lane.close();assert.equal(t.lane.rows.length,0);
});

test("new messages never resume a manual or fee hold, blank generation is not a transport failure",async()=>{
  const b=setup("B");await b.ready();
  await b.lane.action("arrive",{kind:"paid"});
  for(const kind of ["more","self","again"]) {
    await b.lane.action("arrive",{kind});await b.advance();
    assert.equal(b.lane.state,"held");
    assert.equal(b.calls(),1);
    assert(!b.lane.hint.includes("联系方式"));
  }
  const empty=setup("A",async()=>"  ");
  await empty.lane.start();await empty.advance();
  assert.equal(empty.lane.state,"held");
  assert(!empty.lane.candidate);
});

test("a new message cancels an outstanding draft task before a late result arrives",async()=>{
  const deferred=Promise.withResolvers();
  const t=setup("A",async()=>deferred.promise);
  let cancelled=0;
  t.lane.profile.cancel=()=>{cancelled++;};
  await t.lane.start();await t.advance();
  assert.equal(t.lane.state,"writing");
  await t.lane.action("arrive",{kind:"more"});
  assert.equal(cancelled,1);
  deferred.resolve("旧拟稿");await flush();await t.lane.sequence;
  assert.equal(t.lane.state,"waiting");
  assert.equal(t.lane.view().candidate,null);
});
