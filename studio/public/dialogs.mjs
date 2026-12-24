import { esc, btn, pill, empty, callout, field, select, input, check, area, modal, toast, $ } from "./ui.mjs";
import {
  DAY,
  day,
  time,
  relationship,
  stages,
  memoryState,
  memoryTypes,
  stateNames,
  memoryDue,
  collides,
  policy,
  closed,
  cleanMemory,
  parseHistory,
  addMessages,
  uid,
  hasSecret,
  markMention,
  privateText,
  captureDates,
} from "./domain.mjs";
import {
  axes,
  adapt,
  styleOf,
  saveStyle,
  propose,
  planDraft,
  simulate,
  applyFeedback,
} from "./style-engine.mjs";
import { newPerson, openSpace, writeSpace } from "./space.mjs";
import { reportOf, contactOf, stamp, usable, whyNot } from "./views.mjs";

const prompt = (title, msg, label, callback) => modal(title, callout(msg, "warn"), label, callback);
export function dialogs(s, api) {
  const { commit, checkSeat } = api;
  const c = contactOf(s),
    w = s.w;
  const pick = (work, notice, next) =>
    commit(
      (fresh) => {
        const target = fresh.contacts.find((x) => x.id === c?.id);
        if (!target) throw Error("联系人已变化。");
        work(target, fresh);
      },
      notice,
      next,
    );
  function profile(fresh = false) {
    const p = fresh ? newPerson("", w.contacts.length) : c;
    const f = modal(
      fresh ? "添加联系人" : "关系与助手设置",
      `<div class="pair">${field("姓名或昵称", input("name", p.name, 'required maxlength="30"'))}
      ${field("关系称谓", input("label", p.label, 'maxlength="18" placeholder="例如 同学、朋友"'))}</div>
      ${field("备注", input("alias", p.alias, 'maxlength="50"'))}
      <div class="pair">${field("熟悉阶段", select("pin", { auto: "随互动自动更新", ...Object.fromEntries(stages.map((l, i) => [i, "锁定 · " + l])) }, p.pin ?? "auto"))}
      ${field("交流方式", select("tone", { base: "跟随基础模板", short: "简短直接", quiet: "少问、不用表情" }, p.tone))}</div>
      ${field("助手模式", select("mode", { manual: "始终本人处理", assist: "点击后试写草稿", auto: "录入新来信后自动出草稿" }, p.mode), "仅作用于本地记录，不连接外部账号和消息。")}
      <div class="checklist">
      ${check("assist", "已获得许可，允许助手在这个会话里试写", p.assist)}
      ${check("learning", "允许本地按需学习，并可在指定学习中选择", p.learning)}
      ${check("calendar", "从新增来信提取明确日期，只加入待确认列表", !!p.calendar)}
      ${check("mention", "允许在现有对话中推荐已授权的话题", p.mention)}
      </div>${callout("关闭学习会停止后续分析，已保存的模板可在助手性格中恢复到早期版本。")}`,
      fresh ? "创建联系人" : "保存设置",
      async (b) => {
        if (!b.name.trim()) throw Error("请输入姓名。");
        if ((b.mention || b.calendar || b.mode === "auto") && !b.assist)
          throw Error("开启日期提取、话题建议或自动试写前，请先确认允许助手参与。");
        await commit(
          (work) => {
            const person = fresh ? p : work.contacts.find((x) => x.id === p.id);
            if (!person) throw Error("联系人已变化。");
            if (work.contacts.some((x) => x.id !== p.id && x.name === b.name.trim()))
              throw Error("已存在同名联系人，请在昵称后加入区分信息。");
            Object.assign(person, {
              name: b.name.trim(),
              label: b.label.trim(),
              alias: b.alias.trim(),
              mode: b.mode,
              tone: b.tone,
              pin: b.pin === "auto" ? null : Number(b.pin),
              assist: !!b.assist,
              learning: !!b.learning,
              calendar: !!b.calendar,
              mention: !!b.mention,
              draft: null,
            });
            if (fresh) work.contacts.unshift(person);
          },
          fresh ? "已添加联系人" : "设置已保存",
          () => {
            if (!b.learning) s.chosen = s.chosen.filter((x) => x !== p.id);
            if (fresh)
              Object.assign(s, {
                page: "people",
                contact: p.id,
                search: "",
                filter: "all",
                tab: "overview",
                detail: true,
                category: "",
                memFilter: "all",
                memorySearch: "",
                showMemSearch: false,
              });
          },
        );
      },
      fresh ? "" : btn("forget", "删除联系人", "", "dangertext"),
    );
    f.elements.assist.onchange = () => {
      if (!f.elements.assist.checked) {
        f.elements.mention.checked = false;
        f.elements.calendar.checked = false;
        if (f.elements.mode.value === "auto") f.elements.mode.value = "assist";
      }
    };
  }
  function memoryForm(m = null, sourceId = "") {
    const source = c.messages.find((x) => x.id === (m?.source || sourceId));
    const initial = m?.type || "topic";
    const f = modal(
      m ? "编辑记忆" : source ? "从原话建立记忆" : "添加记忆",
      `${source ? `<blockquote>来自 ${stamp(source.at)}<p>${esc(source.text)}</p></blockquote>` : ""}
      <div class="pair">${field("记忆类型", select("type", Object.fromEntries(Object.entries(memoryTypes).map(([k, v]) => [k, v.name])), initial))}
      ${field("主题（用于发现冲突）", input("key", m?.key, 'maxlength="32" placeholder="例如 常住城市"'))}</div>
      ${field("记录内容", area("text", m?.text ?? source?.text ?? "", 'required maxlength="240" placeholder="只记下有用的内容"'))}
      ${field("关联关键词", input("tags", m?.tags, 'maxlength="80" placeholder="例如 摄影、展览"'), "用于匹配来信或避开禁区，多个用顿号隔开。")}
      <div id="intervalfield">${field("复核间隔（天）", input("interval", m?.interval || memoryTypes[initial].days || "", 'type="number" min="1" step="1"'))}</div>
      <div id="datefield">${field("事件 / 约定日期", input("date", m?.date || day(), 'type="date"'))}</div>
      <div class="checklist">${check("confirm", "本人已核实，保存为已确认记忆", m ? m.state === "ok" : !source)}
      ${check("allow", "允许在适合的对话中建议提起这件事", !!m?.allow)}</div><div id="tip"></div>`,
      "保存记忆",
      async (b) => {
        await pick(
          (t) => {
            const record = cleanMemory(t, {
              ...b,
              id: m?.id,
              source: source?.id,
              confirm: !!b.confirm,
              allow: !!b.allow,
            });
            if (m) t.memories = t.memories.map((x) => (x.id === m.id ? record : x));
            else t.memories.unshift(record);
            t.draft = null;
          },
          "记忆已保存",
          () => {
            s.category = "";
            s.memFilter = "all";
            s.memorySearch = "";
            s.tab = "overview";
          },
        );
      },
    );
    function sync() {
      const type = f.elements.type.value,
        meta = memoryTypes[type];
      $("datefield").hidden = !["event", "promise"].includes(type);
      $("intervalfield").hidden = !meta.days;
      const period = f.elements.interval;
      period.disabled = !meta.days;
      period.max = meta.days || "";
      if (meta.days && type !== period.dataset.type)
        period.value = (type === initial && m?.interval) || meta.days;
      period.dataset.type = type;
      period.required = !!meta.days;
      const enable = meta.proactive && f.elements.confirm.checked;
      f.elements.allow.disabled = !enable;
      if (!enable) f.elements.allow.checked = false;
      $("tip").innerHTML = callout(
        {
          event: "仅在当天和后两天建议一次，不预设结果。",
          promise: "只在到期时提醒本人，不自动答应或催促对方。",
          boundary: "即刻起屏蔽相关关键词，直到归档或删除。",
          private: "仅在记忆详情展示，不进入草稿和摘要。",
        }[type] || "复核间隔最长 " + meta.days + " 天。未授权内容不进入主动建议。",
      );
    }
    f.elements.type.onchange = sync;
    f.elements.confirm.onchange = sync;
    sync();
  }
  function memory(id) {
    const m = c.memories.find((x) => x.id === id);
    if (!m) throw Error("未找到对应记忆");
    const src = c.messages.find((x) => x.id === m.source),
      pol = policy(w, c, m),
      due = memoryDue(m),
      conflict = collides(c, m);
    const js = (act, label, cls = "soft") => btn(act, label, "", cls, id);
    modal(
      memoryTypes[m.type].name + " · " + c.name,
      `
      <div class="row wrap">${pill(stateNames[memoryState(m)], memoryState(m) === "ok" ? "green" : "amber")}
      ${m.key ? pill(m.key) : ""}${m.tags ? pill(m.tags) : ""}</div>
      ${m.fromDate ? callout("根据原话时间识别到明确日期，未判断事件含义。请核对时间和内容后再保存。") : ""}
      <p class="memtext">${esc(m.text)}</p>
      ${callout(!usable(s) ? whyNot(s) : pol.ok ? "适合本轮提及 · " + pol.reason : pol.reason, pol.ok && usable(s) ? "" : "quiet")}
      <dl class="facts"><dt>创建</dt><dd>${day(m.at)} ${time(m.at)}</dd>
      <dt>核实</dt><dd>${m.verified ? day(m.verified) : "尚未核实"}</dd>
      ${m.date ? `<dt>事件日期</dt><dd>${m.date}</dd>` : ""}
      <dt>下次复核</dt><dd>${closed(m) ? "已结束" : due || "持续生效"}</dd>
      <dt>提及记录</dt><dd>${m.used ? day(m.used) + " " + time(m.used) : "尚未标记提及"}</dd></dl>
      <h3>来源依据</h3>
      ${src ? `<blockquote>${esc(src.text)}<p>${stamp(src.at)} · ${{ peer: "对方", me: "本人", other: "转发", assistant: "助手" }[src.from]}</p></blockquote>` : `<p class="muted">${m.source ? "来源已移除，请重新核实。" : "本人手动记录"}</p>`}
      ${conflict ? callout("同主题有其他说法。请分别核对，归档失效的记录后再允许提及。", "warn") : ""}
      <div class="actions">${!closed(m) ? js("memEdit", "修改", "outlined") : ""}
      ${!closed(m) && memoryState(m) !== "ok" && !conflict && (!m.date || day() < due) ? js("memConfirm", "确认属实", "primary") : ""}
      ${!closed(m) && m.date ? js("memDone", "标记完成") : ""}
      ${!closed(m) ? js("memArchive", "归档") : js("memEdit", "重新核实")}
      ${js("memDelete", "删除", "dangertext")}</div>`,
    );
  }

  function stageInfo() {
    const r = relationship(c);
    modal(
      "熟悉程度的依据",
      `<p>${esc(c.name)} · ${r.turns} 轮双向交流 · ${r.days} 个互动日 · 跨度 ${r.across} 天</p>
      ${callout("按记录计算为「" + stages[r.auto] + "」" + (c.pin !== null ? "，当前锁定「" + stages[c.pin] + "」。" : "。"))}
      <dl class="facts"><dt>初次认识</dt><dd>从第一条消息开始</dd><dt>逐渐熟悉</dt><dd>3 轮，至少 2 个互动日</dd>
      <dt>日常交流</dt><dd>8 轮，至少 4 个互动日</dd><dt>长期熟人</dt><dd>20 轮，至少 8 个互动日，跨度 30 天</dd></dl>
      <p>双方在 24 小时内各有一次发言计为一轮，连续发言合并。转发和助手消息不计。30 天没有新的双向交流会显示久未联系，原有阶段保留。</p>
      <p>只衡量互动频率和时间，不推断亲密关系。关系称谓由本人填写。</p>${btn("profile", "调整关系", "sliders")}`,
    );
  }
  function rules() {
    const rel = relationship(c);
    modal(
      "本轮提及判断",
      `<p>本轮最多推荐一条，以有日期的事优先。同一个人 24 小时最多一条，同一普通话题 30 天不重复，单次事件只跟进一次。</p>
      ${callout("已确认并授权的兴趣和近期话题需要匹配相关来信。事件从当天到后两天有效。约定、私密内容、边界和基本事实不主动提及。")}
      <div class="rulelist">${
        c.memories
          .filter((m) => !closed(m))
          .map((m) => {
            const p = policy(w, c, m, Date.now(), rel);
            return `<button class="rulerow" data-act="memory" data-id="${m.id}"><span>${esc(m.type === "private" || m.type === "boundary" || privateText(m.text) ? "受保护记录" : m.text)}</span>
        <small>${esc(usable(s) ? p.reason : whyNot(s))}</small></button>`;
          })
          .join("") || empty("暂无记忆")
      }</div>`,
    );
  }
  function take() {
    modal(
      "人工接管 · " + c.name,
      `${callout("只作用于这个联系人。接管期间不提供助手回复或话题建议。")}
       ${field("接管时长", select("period", { 5: "5 分钟", 30: "30 分钟", 120: "2 小时", manual: "一直由本人处理", restore: "恢复点击试写" }, c.mode === "manual" || c.takeUntil > Date.now() ? "restore" : "30"))}
       ${c.stopped ? check("consent", "对方已明确重新同意交流，解除停止联系", false) : check("stop", "暂停此人的联系，直到重新确认", false)}
       ${c.takeUntil > Date.now() ? callout("目前接管到 " + stamp(c.takeUntil)) : ""}`,
      "保存",
      (b) =>
        pick((t) => {
          if (c.stopped && !b.consent && b.period === "restore")
            throw Error("仍处于停止联系状态，需要重新确认意愿。");
          if (b.consent) {
            t.stopped = false;
            t.resumedAt = Date.now();
          }
          if (b.stop) t.stopped = true;
          if (b.period === "manual") t.mode = "manual";
          else if (b.period === "restore" || t.mode === "manual") t.mode = "assist";
          t.takeUntil = Number(b.period) ? Date.now() + Number(b.period) * 60000 : 0;
          t.draft = null;
        }, "接管状态已保存"),
    );
  }
  function importMessages(single) {
    const sample =
      day(Date.now() - DAY) + " 09:10|对方|周末看展吗？\n" + day(Date.now() - DAY) + " 09:12|本人|好呀";
    const f = modal(
      single ? "录入消息 · " + c.name : "导入历史 · " + c.name,
      single
        ? `${field("消息来源", select("from", { peer: "对方来信", me: "本人在别处已回复", assistant: "助手生成的历史回复", other: "转发内容" }, "peer"))}
        ${field("消息内容", area("text", "", 'required maxlength="1200" placeholder="这里只记录消息，不会发送"'))}
        ${callout("录入本人回复会让当前联系人进入 30 分钟人工接管。")}`
        : `<p class="muted">每行一条，使用半角竖线分隔。时间按北京时间填写，作者可选本人、对方、助手、转发。请准确标记消息来源。</p>
      ${c.draft?.edited ? callout("补录更早的历史会保留手写草稿。最新消息改变或对方要求停止联系时，草稿将失效。") : ""}
      <pre>${esc(sample)}</pre>
      ${field("从本地文本选择（可选）", '<input type="file" id="historyFile" accept=".txt,.tsv,text/plain">')}
      ${field("粘贴历史消息", area("history", "", "required"))}`,
      single ? "录入" : "确认导入",
      async (b) => {
        const rows = single
          ? [{ id: uid(), at: Date.now(), from: b.from, text: b.text.trim(), origin: "local" }]
          : parseHistory(b.history);
        if (single && (!rows[0].text || hasSecret(rows[0].text))) throw Error("内容为空或含私密凭据。");
        if (!b.authorized) throw Error("请确认记录来源和使用授权。");
        let added = 0,
          captured = 0;
        if ((c.calendar || (single && c.mode === "auto")) && usable(s)) await checkSeat();
        await pick(
          (t, fresh) => {
            added = addMessages(t, rows);
            if (!added) throw Error("全部记录均已存在，未重复导入。");
            if (usable(s) && !fresh.paused) captured = captureDates(t, rows);
            if (single && b.from === "me") t.takeUntil = Date.now() + 30 * 60000;
            if (single && usable(s)) planDraft(fresh, t, rows[0], s.run);
            else t.job = null;
          },
          () => `新增 ${added} 条记录，${captured ? captured + " 条日期待确认，" : ""}未发送消息。`,
          () => {
            s.tab = single && c.mode === "auto" && b.from === "peer" ? "draft" : "chat";
            s.pageSize = 50;
          },
        );
      },
    );
    f.querySelector(".modalbody").insertAdjacentHTML(
      "beforeend",
      check("authorized", "我有权在此浏览器使用这些记录，已排除敏感凭据。", false),
    );
    if (!single)
      $("historyFile").onchange = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 1000000) {
          $("formError").hidden = false;
          $("formError").textContent = "文件不可超过 1 MB。";
          return;
        }
        f.elements.history.value = await file.text();
      };
  }
  function blind() {
    const r = reportOf(s),
      base = styleOf(w),
      proposed = r.ready ? propose(base, r) : base;
    const row = r.holdouts[Math.floor(Math.random() * r.holdouts.length)];
    if (!row) return;
    const first = Math.random() < 0.5,
      orig = first ? "A" : "B",
      a = simulate(proposed, "");
    modal(
      "历史盲测 · " + row.contact,
      `<p>以下哪一句更像你的表达？一条来自本人留出的历史消息，另一条是本地语气示例。只比较措辞。</p>
      <blockquote>A　${esc(first ? row.msg.text : a)}</blockquote><blockquote>B　${esc(first ? a : row.msg.text)}</blockquote>
      <div class="actions"><button class="btn soft" type="button" id="pickA">更像 A</button><button class="btn soft" id="pickB" type="button">更像 B</button>${btn("blind", "换一条", "refresh", "textbtn")}</div>
      <div id="verdict" aria-live="polite"></div>`,
    );
    for (const k of ["A", "B"])
      $("pick" + k).onclick = () => {
        $("verdict").innerHTML = callout(
          "你选择了 " + k + "。" + orig + " 是你的本人原话。此次测试不会修改模板。",
        );
      };
  }
  return async function action(key, id) {
    const current = c?.memories.find((m) => m.id === id);
    const update = (op, txt) =>
      pick((t) => {
        const m = t.memories.find((m) => m.id === id);
        if (!m) throw Error("记录已变更");
        op(m, t);
        t.draft = null;
      }, txt);
    switch (key) {
      case "personNew":
        return profile(true);
      case "profile":
        return profile();
      case "stageInfo":
        return stageInfo();
      case "take":
        return take();
      case "rules":
        return rules();
      case "memory":
        return memory(id);
      case "memNew":
        return memoryForm();
      case "remember":
        return memoryForm(null, id);
      case "memEdit":
        return memoryForm(current);
      case "memConfirm":
        await update((m, t) => {
          if (collides(t, m)) throw Error("请先解决主题冲突");
          m.state = "ok";
          m.verified = Date.now();
        }, "已核实");
        $("dialog").close();
        break;
      case "memArchive":
      case "memDone":
        await update((m) => {
          m.state = key === "memDone" ? "done" : "archive";
          m.allow = false;
        }, "已移入归档");
        $("dialog").close();
        break;
      case "memDelete":
        return prompt(
          "删除这一条记忆？",
          "只删除本地记忆及关联草稿，保留原聊天记录。此操作不可撤销。",
          "确认删除",
          () =>
            update((m, t) => {
              t.memories = t.memories.filter((x) => x.id !== id);
            }, "已删除该记忆"),
        );
      case "forget":
        return modal(
          "删除本地联系人",
          callout(
            "将移除「" +
              c.name +
              "」在这个名额下的全部消息、关系、记忆和草稿，不影响其他联系人或外部平台。既有风格版本不会自动回退。此操作不可撤销。",
            "warn",
          ) + field("输入完整姓名确认", input("name", "", 'required maxlength="30"')),
          "删除本地记录",
          (b) => {
            if (b.name !== c.name) throw Error("输入的姓名与当前联系人不匹配。");
            return commit(
              (t) => {
                t.contacts = t.contacts.filter((x) => x.id !== c.id);
              },
              "已移除本地联系人",
              () => {
                s.edits.delete(c.id);
                s.contact = s.w.contacts[0]?.id || "";
                s.chosen = s.chosen.filter((x) => x !== c.id);
                Object.assign(s, {
                  filter: "all",
                  search: "",
                  memorySearch: "",
                  memFilter: "all",
                  category: "",
                  tab: "overview",
                  detail: false,
                  page: "people",
                });
              },
            );
          },
        );
      case "clearMem":
        return prompt(
          "清空「" + c.name + "」的全部记忆？",
          "会移除该联系人的全部本地记忆、边界和草稿，保留聊天记录。话题建议将关闭。此操作不可撤销。",
          "清空记忆",
          () =>
            pick((t) => {
              t.memories = [];
              t.draft = null;
              t.mention = false;
              t.calendar = false;
            }, "记忆已清空"),
        );
      case "excludeMsg":
        return pick((t) => {
          const msg = t.messages.find((m) => m.id === id);
          if (!msg) throw Error("找不到对应消息。");
          msg.excluded = !msg.excluded;
          t.draft = null;
          for (const m of t.memories)
            if (m.source === id && !closed(m)) {
              m.allow = false;
              m.state = "pending";
              m.verified = null;
            }
        }, "已更新原话使用范围，既有模板不会自动改变。");
      case "deleteMsg":
        return prompt(
          "删除这条本地记录？",
          "本地原文将被移除。由它创建的记忆将退回待确认，已保存模板不会自动改变。",
          "确认删除",
          () =>
            pick((t) => {
              t.messages = t.messages.filter((x) => x.id !== id);
              t.draft = null;
              for (const m of t.memories)
                if (m.source === id && !closed(m)) {
                  m.state = "pending";
                  m.allow = false;
                  m.verified = null;
                }
            }, "已删除本地原文"),
        );
      case "mentioned":
        return prompt(
          "确认这件事已经提过？",
          "只记录你已经提过此事。24 小时内不会再推荐其他话题，不会发送消息。",
          "确认提过",
          async () => {
            await checkSeat();
            await pick((t, fresh) => markMention(fresh, t, id), "已记录提及时间");
          },
        );
      case "entry":
      case "import":
        return importMessages(key === "entry");
      case "adapt": {
        const style = styleOf(w),
          a = adapt(style, c);
        return modal(
          "交流调整 · " + c.name,
          `${callout(c.learning ? "样本来自近 90 天的本地记录，每个可调整指标最多变化 " + a.cap + " 点。锁定项不受自动调整影响。" : "按需学习已关闭。")}
        <dl class="facts">${Object.entries(axes)
          .map(
            ([k, v]) =>
              `<dt>${v}</dt><dd>${style.values[k]} → ${a.values[k]}　${style.locks.includes(k) ? "已锁定" : ""}</dd>`,
          )
          .join(
            "",
          )}</dl><p class="muted">表达长度、表情和提问频率依据可统计特征调整。温暖和幽默由本人设定。</p>`,
        );
      }
      case "feedback": {
        return modal(
          "调整语气 · " + c.name,
          field(
            "你希望怎样修改？",
            select("feedback", { short: "回复简短些", quiet: "少提问，不使用表情" }, "short"),
          ) +
            field(
              "应用范围",
              select(
                "scope",
                { once: "只改这一份草稿", person: "只对当前联系人生效", global: "修改当前助手的基础模板" },
                "once",
              ),
            ) +
            callout(
              "会重新生成这份草稿，未保存的手动修改会被替换。选择整个助手会保存新版本并让其他草稿失效，锁定项受保护。",
              "warn",
            ),
          "确认调整",
          async (b) => {
            await checkSeat();
            await pick(
              (t, fresh) => applyFeedback(fresh, t, id, b.feedback, b.scope),
              "已调整，未发送消息。",
              () => {
                s.edits.delete(c.id);
              },
            );
          },
        );
      }
      case "copyStyle": {
        await checkSeat();
        const available = s.account.seats.filter((v) => v.id !== s.seat.id && v.state === "可用");
        if (!available.length) throw Error("没有其他可用名额。");
        return modal(
          "复制基础性格",
          field("目标名额", select("to", Object.fromEntries(available.map((t) => [t.id, t.label])), "")) +
            callout(
              "仅复制当前已保存的六项性格参数，保留目标锁定项。不会复制联系人、原话、常用词、记忆及工作规则。目标会新增一个可恢复版本，之前的草稿会失效。",
            ),
          "确认复制",
          async (b) => {
            await checkSeat();
            const t = available.find((x) => x.id === b.to);
            if (
              !t ||
              !s.account.seats.some((x) => x.id === t.id && x.space === t.space && x.state === "可用")
            )
              throw Error("目标名额已变化，请重新选择。");
            const key = [s.account.customer.id, t.id, t.space].join(".");
            const target = await openSpace(
              key,
              s.account.customer.id === "sample" && t.fixture !== undefined,
              t.fixture,
            );
            const base = structuredClone(styleOf(target));
            for (const k of Object.keys(axes))
              if (!base.locks.includes(k)) base.values[k] = styleOf(w).values[k];
            base.name = "复制的性格";
            saveStyle(target, base, "同一客户复制参数");
            await writeSpace(key, target);
            toast("已复制到 " + t.label);
          },
        );
      }
      case "applyStudy": {
        const r = reportOf(s),
          proposed = propose(styleOf(w), r);
        return prompt(
          "保存为新的性格版本？",
          "参考 " +
            r.groups.length +
            " 位联系人的 " +
            r.n +
            " 条样本，仅应用报告中未锁定的参数。可从版本记录恢复。",
          "保存新版本",
          async () => {
            await checkSeat();
            await commit(
              (t) => saveStyle(t, proposed, "指定学习 · " + r.n + " 条样本"),
              "模板已生成",
              () => {
                s.page = "style";
                s.editStyle = null;
              },
            );
          },
        );
      }
      case "blind":
        await checkSeat();
        return blind();
      case "restore": {
        const v = w.versions.find((x) => x.id === id);
        return prompt(
          "恢复「" + v.style.name + "」？",
          "将原模板另存为最新版本，保留现有版本记录。",
          "恢复模板",
          async () => {
            await checkSeat();
            await commit(
              (t) => saveStyle(t, v.style, "从历史版本恢复"),
              "已恢复模板",
              () => {
                s.editStyle = null;
              },
            );
          },
        );
      }
      default:
        throw Error("操作已变化，请刷新页面后重试。");
    }
  };
}
