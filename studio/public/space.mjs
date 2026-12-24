import { uid, day, DAY, HOUR, addDays, midnight, cleanMemory, addMessages } from "./domain.mjs";
import { createStyle, planDraft } from "./style-engine.mjs";

export function newPerson(name, idx = 0) {
  return {
    id: uid(),
    name: name.trim(),
    avatar: idx % 8,
    alias: "",
    label: "",
    pin: null,
    assist: false,
    learning: false,
    mention: false,
    calendar: false,
    mode: "assist",
    tone: "base",
    takeUntil: 0,
    stopped: false,
    skip: "",
    messages: [],
    memories: [],
    draft: null,
    job: null,
  };
}

// A throwaway workspace. Never pass it to openSpace/writeSpace or read customer records here.
export function practiceSpace(now = Date.now()) {
  const w = blankSpace(),
    run = uid();
  const topics = ["胶片、摄影", "读书会、读书", ""];
  w.contacts = ["小雨", "阿泽", "晴川"].map((name, i) => {
    const c = Object.assign(newPerson(name, i + 3), {
      mode: "auto",
      assist: true,
      mention: true,
      pin: 2,
    });
    if (i === 1) c.tone = "quiet";
    if (topics[i])
      c.memories.push(
        cleanMemory(
          c,
          {
            type: "interest",
            text: ["喜欢用胶片拍照", "周末常去读书会"][i],
            tags: topics[i],
            allow: true,
            confirm: true,
          },
          now,
        ),
      );
    return c;
  });
  w.versions[0].style.phrase = "真不错呀！";
  w.versions[0].style.values.length = 25;
  // Use the same arrival time so this exercise can start just after midnight.
  for (const [i, text] of [
    [0, "今天去看了摄影展。"],
    [1, "这周的读书计划完成啦。"],
    [2, "周六在哪儿见面？"],
    [0, "好多照片都是在海边拍的。"],
  ]) {
    const c = w.contacts[i],
      row = { id: uid(), from: "peer", at: now, text, origin: "local" };
    addMessages(c, [row]);
    planDraft(w, c, row, run, now);
  }
  return { w, run };
}
export function blankSpace() {
  return {
    version: 1,
    revision: 0,
    contacts: [],
    versions: [{ id: uid(), style: createStyle(), reason: "初始模板", at: Date.now() }],
    paused: false,
    start: 0,
    end: 0,
  };
}
const sampleConversations = [
  ["我最近开始学胶片摄影了。", "好呀，拍到好看的给我看看～"],
  ["周末一起去植物园吗？", "哈哈好啊，上午光线好一点。"],
  ["今天去了一家很小的咖啡店。", "你点的还是冰美式吗？"],
  ["对呀，还看见一只小橘猫。", "哈哈，下次也想去碰碰运气。"],
  ["最近在准备一个小型摄影展。", "好棒，选片是不是特别难呀 😊"],
  ["我把猫的照片也放进去了。", "哈哈，那肯定很受欢迎。"],
  ["以后可以给我推荐些摄影书。", "好呀，我整理一下手里的书单。"],
  ["展览就在这周开幕啦。", "好期待，祝一切顺利！"],
  ["最近不太想聊工作的事。", "知道啦，咱们聊点轻松的。"],
  ["这两天晚霞真好看。", "我也看到了，粉粉的，像一幅画。"],
];
const examples = [
  ["林夏", "摄影搭子", "你上次说的那家咖啡店，周末开门吗？", 10],
  ["周远", "老同学", "周六下午我们在哪儿见面？", 21],
  ["许知安", "书友", "刚看完你推荐的那本书。", 6],
  ["鹿遥", "朋友", "最近在学做面包，终于成功了一次！", 8],
  ["方屿", "同事", "下次再约羽毛球吧。", 2],
  ["程一", "新认识", "你好呀，很高兴认识你。", 0],
  ["唐棠", "邻居", "阳台上的薄荷长得好快。", 5],
  ["陆川", "朋友", "好久不见，你最近怎么样？", 9],
];
const places = ["摄影", "骑行", "阅读", "烘焙", "羽毛球", "旅行", "绿植", "跑步"];
export function sampleSpace(slot, now = Date.now()) {
  const w = blankSpace(),
    today = day(now),
    offset = slot === 1 ? 3 : 0;
  for (const [index, [name, label, msg, count]] of examples.entries()) {
    if (slot === 1 && index > 2) break;
    const c = newPerson(slot === 1 ? ["江禾", "白露", "楚言"][index] : name, index + offset);
    Object.assign(c, { label, assist: true, learning: true, mention: true });
    const rows = [];
    for (let i = 0; i < count; i++) {
      const ago = (count - i) * (index === 1 ? 2 : 1) + (index === 7 ? 38 : 0);
      const start = midnight(addDays(today, -ago)) + 11 * HOUR;
      const [peer, me] =
        index === 0
          ? sampleConversations[i]
          : [
              [
                "今天也有空，一起聊聊" + places[index] + "吗？",
                "最近有些新的想法，和你分享一下。",
                "我找到了一本关于" + places[index] + "的书。",
                "谢谢你上次的推荐，真的很有意思！",
                "最近休息得怎么样？",
                "周末又有时间做自己喜欢的事情了。",
              ][i % 6],
              [
                "好啊，正好想问问你。",
                "嗯嗯，想听听。",
                "是哪一本呀？",
                "哈哈，喜欢就好！",
                "挺好的，你呢？",
                "太好啦，祝你玩得开心 😊",
              ][i % 6],
            ];
      rows.push(
        { id: uid(), from: "peer", at: start, text: peer },
        { id: uid(), from: "me", at: start + 5 * 60000, text: me },
      );
    }
    rows.push({
      id: uid(),
      from: "peer",
      at: now - (index === 0 ? 6 : 13 + index * 41) * 60000,
      text: msg,
    });
    addMessages(c, rows);
    function memory(type, text, tags, ago, opts = {}) {
      const at = now - ago * DAY;
      const m = cleanMemory(c, { type, text, tags, confirm: true, allow: false, ...opts }, at);
      c.memories.push(m);
      return m;
    }
    if (index === 0) {
      memory("event", "摄影展开幕，展出她拍的街巷和猫。", "摄影展", 3, {
        allow: true,
        date: today,
        source: rows[14].id,
      });
      memory("interest", "喜欢用胶片相机拍街景，最近在收集摄影书。", "胶片、摄影书", 4, {
        allow: true,
        key: "摄影",
        source: rows[12].id,
      });
      memory("fact", "平时喝冰美式，喜欢逛安静的小店。", "咖啡", 7, { source: rows[6].id });
      memory("boundary", "最近不想谈工作和加班。", "工作、加班", 2, { source: rows[16].id });
      memory("topic", "想找个晴天一起去植物园拍照。", "植物园", 9, { confirm: false, source: rows[2].id });
      memory("promise", "整理一份摄影书单给她。", "书单", 4, {
        date: addDays(today, 2),
        source: rows[13].id,
      });
    } else if (index === 1) {
      memory("promise", "确认周末集合的时间和地点。", "集合", 3, { date: today });
      memory("interest", "喜欢沿河骑行。", "骑行", 61, { allow: true });
    } else if (index === 2) {
      memory("topic", "正在看一本关于城市的随笔。", "书、随笔", 4, { allow: true });
      memory("interest", "周末参加读书会。", "读书会", 11);
    } else if (index === 3) {
      memory("event", "烘焙小组第一次聚会。", "烘焙", 1, { date: addDays(today, 4), allow: true });
    } else if (index === 6) {
      memory("topic", "准备给阳台上的薄荷换盆。", "薄荷", 17, { allow: true });
    } else if (index === 7) {
      memory("interest", "休息日会去公园跑步。", "跑步", 36, { allow: true });
    }
    w.contacts.push(c);
  }
  return w;
}

// The only persistent chat store is IndexedDB in the client origin.
// Compare revisions in the same transaction to reject a stale second tab.
const database = () =>
  new Promise((resolve, reject) => {
    const r = indexedDB.open("shiyu.local.v1", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("spaces");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
export async function readSpace(k) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const r = db.transaction("spaces").objectStore("spaces").get(k);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally {
    db.close();
  }
}
export async function writeSpace(k, w) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction("spaces", "readwrite"),
        store = tx.objectStore("spaces"),
        r = store.get(k);
      let stale = false;
      r.onsuccess = () => {
        if ((r.result?.revision ?? 0) !== w.revision) {
          stale = true;
          tx.abort();
          return;
        }
        store.put({ ...w, revision: w.revision + 1 }, k);
      };
      tx.oncomplete = () => {
        w.revision++;
        resolve();
      };
      tx.onabort = () =>
        reject(
          Error(
            stale ? "此工作区已被另一窗口更新，请刷新页面后重试。" : "本地写入失败，请检查浏览器存储空间。",
          ),
        );
    });
  } finally {
    db.close();
  }
}
export async function openSpace(key, seed = false, slot = 0) {
  const stored = await readSpace(key);
  if (stored) return stored;
  const w = seed ? sampleSpace(slot) : blankSpace();
  await writeSpace(key, w);
  return w;
}
