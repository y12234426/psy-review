(function () {
  "use strict";

  const DATA = window.APP_DATA || {};
  const books = DATA.books || [];
  const plan = DATA.plan || { weeks: [], stages: [], routine: [] };
  const knowledge = DATA.knowledge || [];
  const questions = DATA.questions || [];

  const STORE_KEY = "psy52.v1";
  const booksById = new Map(books.map((b) => [b.id, b]));
  const QUESTION_MAP = new Map(questions.map((q) => [q.id, q]));
  const kById = new Map(knowledge.map((k) => [k.id, k]));
  const SHORT = { general: "普心", social: "社会", child: "儿童", stats: "统计", all: "综合" };
  const ERROR_TYPES = ["条件遗漏", "公式错误", "概念混淆", "解释过度"];

  function fmtExplain(text) {
    return esc(text || "").split("｜").join("<br>");
  }

  const $ = (sel) => document.querySelector(sel);

  const pad = (n) => String(n).padStart(2, "0");

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  const emptyState = () => ({ book: "all", levels: [], tags: [], done: [], wrong: [], attempts: [], routine: {}, generated: [], mastery: {} });

  let storageOK = true;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return emptyState();
      const s = JSON.parse(raw);
      return Object.assign(emptyState(), s, {
        levels: Array.isArray(s.levels) ? s.levels : [],
        tags: Array.isArray(s.tags) ? s.tags : [],
        done: Array.isArray(s.done) ? s.done : [],
        wrong: Array.isArray(s.wrong) ? s.wrong : [],
        attempts: Array.isArray(s.attempts) ? s.attempts : [],
        routine: s.routine && typeof s.routine === "object" ? s.routine : {},
        generated: Array.isArray(s.generated) ? s.generated : [],
        mastery: s.mastery && typeof s.mastery === "object" ? s.mastery : {}
      });
    } catch (err) {
      storageOK = false;
      return emptyState();
    }
  }

  let state = loadState();

  const SETTINGS_KEY = "psy52.settings.v1";
  const DEFAULT_SETTINGS = { key: "", endpoint: "https://api.deepseek.com/chat/completions", model: "deepseek-chat" };

  function loadSettings() {
    try {
      return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"));
    } catch (err) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  const settings = loadSettings();

  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (err) { /* ignore */ }
  }

  function aiReady() {
    return !!(settings.key.trim() && settings.endpoint.trim() && settings.model.trim());
  }

  function genMap() {
    return new Map((state.generated || []).map((g) => [g.id, g]));
  }

  function qOf(id) {
    const s = QUESTION_MAP.get(id);
    return s || genMap().get(id);
  }

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (err) {
      storageOK = false;
    }
  }

  function currentWeek() {
    const start = new Date(2026, 10, 30);
    const diff = Date.now() - start.getTime();
    const w = Math.floor(diff / 86400000 / 7) + 1;
    return Math.min(52, Math.max(1, w));
  }

  const WEEK_NOW = currentWeek();

  function bookName(id) {
    if (id === "all") return "全部";
    const b = booksById.get(id);
    return b ? b.name : id;
  }

  function bookMeta(b) {
    if (!b) return "4 本";
    if (b.chapters) return b.chapters + " 章";
    if (b.blocks) return b.blocks + " 块";
    return b.unit || "";
  }

  /* ---------- 顶栏书目切换 ---------- */
  function renderTabs() {
    const nav = $("#bookTabs");
    if (!nav) return;
    const items = [{ id: "all", name: "全部" }].concat(books);
    nav.innerHTML = items.map((b) => {
      const meta = b.id === "all" ? "4 本" : bookMeta(b);
      const sel = state.book === b.id;
      return '<button type="button" class="book-tab" role="tab" aria-selected="' + sel +
        '" data-book="' + esc(b.id) + '">' + esc(b.name) +
        "<small>" + esc(meta) + "</small></button>";
    }).join("");
    nav.querySelectorAll("[data-book]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.book = btn.dataset.book;
        save();
        renderTabs();
        renderKnowledge();
        renderQuestions();
      });
    });
  }

  /* ---------- 周计划 ---------- */
  function renderPlan() {
    const holder = $("#planList");
    if (!holder) return;
    const stages = plan.stages || [];
    holder.innerHTML = stages.map((st) => {
      const weeks = (plan.weeks || []).filter((w) => w.s === st.id);
      const done = weeks.filter((w) => state.done.indexOf(w.w) > -1).length;
      const open = st.id === 1 || weeks.some((w) => w.w === WEEK_NOW);
      return '<details class="stage"' + (open ? " open" : "") + ">" +
        "<summary>" +
          '<span class="stage-name">阶段' + st.id + " · " + esc(st.name) + "</span>" +
          '<span class="stage-range">' + esc(st.range) + "</span>" +
          '<span class="stage-progress" data-stage="' + st.id + '">' + done + "/" + weeks.length + "</span>" +
        "</summary>" +
        '<p class="stage-desc">' + esc(st.desc) + "</p>" +
        '<div class="weeks">' + weeks.map((w) => weekRow(w)).join("") + "</div>" +
      "</details>";
    }).join("");

    holder.querySelectorAll("input[data-week]").forEach((input) => {
      input.addEventListener("change", () => toggleWeek(Number(input.dataset.week), input));
    });
  }

  function weekRow(w) {
    const done = state.done.indexOf(w.w) > -1;
    const dim = state.book !== "all" && w.b !== "all" && w.b !== state.book;
    const cls = ["week", done ? "is-done" : "", dim ? "is-dim" : "", w.w === WEEK_NOW ? "is-current" : ""]
      .filter(Boolean).join(" ");
    return '<label class="' + cls + '">' +
      '<input type="checkbox" data-week="' + w.w + '" data-stage="' + w.s + '"' + (done ? " checked" : "") + " />" +
      '<span class="week-no">W' + pad(w.w) + "</span>" +
      '<span class="week-title">' + esc(w.t) + "</span>" +
      '<span class="week-book">' + esc(SHORT[w.b] || w.b) + "</span>" +
      "</label>";
  }

  function toggleWeek(week, input) {
    const idx = state.done.indexOf(week);
    if (idx > -1) state.done.splice(idx, 1);
    else state.done.push(week);
    save();
    input.closest(".week").classList.toggle("is-done", idx === -1);
    updateStageProgress();
    updateStats();
    toast(idx === -1 ? "已标记 W" + pad(week) + " 完成" : "已取消 W" + pad(week));
  }

  function updateStageProgress() {
    document.querySelectorAll(".stage-progress").forEach((el) => {
      const id = Number(el.dataset.stage);
      const weeks = (plan.weeks || []).filter((w) => w.s === id);
      const done = weeks.filter((w) => state.done.indexOf(w.w) > -1).length;
      el.textContent = done + "/" + weeks.length;
    });
  }

  /* ---------- 筛选 ---------- */
  function matches(node) {
    const levelOK = state.levels.length === 0 || state.levels.indexOf(node.level) > -1;
    const tagOK = state.tags.length === 0 || (node.tags || []).some((t) => state.tags.indexOf(t) > -1);
    const bookOK = state.book === "all" || node.book === state.book;
    return levelOK && tagOK && bookOK;
  }

  function syncChips() {
    document.querySelectorAll("#levelChips .chip").forEach((c) => {
      c.setAttribute("aria-pressed", String(state.levels.indexOf(c.dataset.level) > -1));
    });
    document.querySelectorAll("#tagChips .chip").forEach((c) => {
      c.setAttribute("aria-pressed", String(state.tags.indexOf(c.dataset.tag) > -1));
    });
  }

  function bindChips() {
    document.querySelectorAll("#levelChips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const v = chip.dataset.level;
        const i = state.levels.indexOf(v);
        if (i > -1) state.levels.splice(i, 1); else state.levels.push(v);
        save(); syncChips(); renderKnowledge(); renderQuestions();
      });
    });
    document.querySelectorAll("#tagChips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const v = chip.dataset.tag;
        const i = state.tags.indexOf(v);
        if (i > -1) state.tags.splice(i, 1); else state.tags.push(v);
        save(); syncChips(); renderKnowledge(); renderQuestions();
      });
    });
    $("#resetFilters").addEventListener("click", () => {
      state.levels = [];
      state.tags = [];
      save(); syncChips(); renderKnowledge(); renderQuestions();
      toast("已清除筛选");
    });
  }

  function chNum(s) {
    return parseInt(String(s).replace(/[^\d]/g, ""), 10) || 0;
  }

  function sortByBookChapter(list) {
    const order = { general: 0, social: 1, child: 2, stats: 3 };
    return list.slice().sort((a, b) =>
      (order[a.book] || 0) - (order[b.book] || 0) || chNum(a.chapter) - chNum(b.chapter));
  }

  /* ---------- 知识框架 ---------- */
  function renderKnowledge() {
    const holder = $("#knowledgeList");
    const empty = $("#kbEmpty");
    if (!holder) return;
    const items = sortByBookChapter(knowledge.filter(matches));
    holder.innerHTML = items.map((n) => {
      const pre = (n.prereq || []).map((id) => {
        const k = kById.get(id);
        return k ? k.title : id;
      });
      const card = n.card
        ? '<details class="answer cardbox"><summary>' + esc(n.card.kind) + "：" + esc(n.card.title) +
          "</summary><ul class=\"card-points\">" +
          (n.card.points || []).map((p) => "<li>" + esc(p) + "</li>").join("") +
          "</ul></details>"
        : "";
      return '<article class="card">' +
        '<div class="card-top"><h3>' + esc(n.title) + "</h3>" +
          '<span class="badge ' + esc(n.level.toLowerCase()) + '">' + esc(n.level) + "</span></div>" +
        '<div class="card-meta"><span>' + esc(bookName(n.book)) + " · " + esc(n.chapter) + "</span>" +
          (n.tags || []).map((t) => '<span class="tag">' + esc(t) + "</span>").join("") + "</div>" +
        (pre.length ? '<p class="prereq">先修：' + esc(pre.join("、")) + "</p>" : "") +
        "<p>" + esc(n.note) + "</p>" +
        card +
      "</article>";
    }).join("");
    $("#kbCount").textContent = items.length + " / " + knowledge.length;
    empty.hidden = items.length > 0;
  }

  /* ---------- 题库 ---------- */
  function renderQuestions() {
    const holder = $("#questionList");
    const empty = $("#qEmpty");
    if (!holder) return;
    const items = (state.generated || []).filter(matches).concat(sortByBookChapter(questions.filter(matches)));
    holder.innerHTML = items.map((q) => {
      const added = state.wrong.some((w) => w.id === q.id);
      const tries = state.attempts.filter((a) => a.id === q.id).length;
      return '<article class="card question' + (q.generated ? " is-gen" : "") + '">' +
        '<div class="card-meta">' +
          '<span class="badge ' + esc(q.level.toLowerCase()) + '">' + esc(q.level) + "</span>" +
          '<span class="badge type">' + esc(q.type) + "</span>" +
          (q.generated ? '<span class="badge gen">补充题</span>' : "") +
          "<span>" + esc(bookName(q.book)) + " · " + esc(q.chapter) + "</span>" +
          (state.mastery[q.id] === "ok" ? '<span class="mastery-ok">已掌握</span>' : "") +
        "</div>" +
        '<p class="stem">' + esc(q.stem) + "</p>" +
        (q.options ? '<ol class="options" type="A">' + q.options.map((o) => "<li>" + esc(o) + "</li>").join("") + "</ol>" : "") +
        '<details class="answer"><summary>查看答案</summary>' +
          "<p>" + esc(q.answer) + "</p>" +
          "<p>" + fmtExplain(q.explain) + "</p>" +
        "</details>" +
        '<div class="card-actions">' +
          '<button type="button" class="btn ok" data-ok="' + esc(q.id) + '">做对</button>' +
          '<button type="button" class="btn bad" data-bad="' + esc(q.id) + '">做错</button>' +
          '<button type="button" class="btn" data-mastery="' + esc(q.id) + '">' +
            (state.mastery[q.id] === "ok" ? "已掌握" : "标记掌握") + "</button>" +
          '<button type="button" class="btn" data-unmastery="' + esc(q.id) + '">不掌握</button>' +
          '<button type="button" class="btn" data-add="' + esc(q.id) + '"' +
          (added ? " disabled" : "") + ">" + (added ? "已在错题本" : "加入错题本") + "</button>" +
          (tries ? '<span class="attempt-count">已做 ' + tries + " 次</span>" : "") +
        "</div>" +
      "</article>";
    }).join("");
    $("#qCount").textContent = items.length + " / " + (questions.length + (state.generated || []).length);
    empty.hidden = items.length > 0;
    holder.querySelectorAll("[data-add]").forEach((btn) => {
      btn.addEventListener("click", () => addWrong(btn.dataset.add));
    });
    holder.querySelectorAll("[data-ok]").forEach((btn) => {
      btn.addEventListener("click", () => recordAttempt(btn.dataset.ok, true));
    });
    holder.querySelectorAll("[data-bad]").forEach((btn) => {
      btn.addEventListener("click", () => recordAttempt(btn.dataset.bad, false));
    });
    holder.querySelectorAll("[data-mastery]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mastery[btn.dataset.mastery] = "ok";
        save();
        renderQuestions();
        toast("已标记掌握");
      });
    });
    holder.querySelectorAll("[data-unmastery]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mastery[btn.dataset.unmastery] = "no";
        save();
        recordAttempt(btn.dataset.unmastery, false);
      });
    });
  }

  /* ---------- 一键生成新题 ---------- */
  function shuffleArr(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function refreshGenChapters() {
    const book = $("#genBook").value;
    const chapters = [];
    knowledge.forEach((k) => {
      if (book !== "all" && k.book !== book) return;
      if (chapters.indexOf(k.chapter) < 0) chapters.push(k.chapter);
    });
    chapters.sort((a, b) => chNum(a) - chNum(b));
    $("#genChapter").innerHTML = '<option value="all">全部章节</option>' +
      chapters.map((c) => '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
  }

  function collectGenOptions() {
    const levels = Array.from(document.querySelectorAll("#genLevels input:checked")).map((x) => x.value);
    const modeInput = document.querySelector("#genMode input:checked");
    return {
      book: $("#genBook").value,
      chapter: $("#genChapter").value,
      levels: levels,
      type: $("#genType").value,
      count: Math.min(10, Math.max(1, parseInt($("#genCount").value, 10) || 1)),
      mode: modeInput ? modeInput.value : "offline"
    };
  }

  function makeVariant(q) {
    const id = "gen-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
    const out = {
      id: id, generated: true, source: q.id, book: q.book, chapter: q.chapter,
      level: q.level, tags: (q.tags || []).slice(), type: q.type,
      errorType: q.errorType || "概念混淆", explain: q.explain, answer: q.answer,
      options: null, stem: ""
    };
    if (q.options && q.options.length === 4) {
      const correct = "ABCD".indexOf(String(q.answer || "A").charAt(0));
      const items = q.options.map((t, i) => ({ t: t, ok: i === correct }));
      const shuffled = shuffleArr(items);
      out.stem = "（变式）" + q.stem;
      out.options = shuffled.map((x) => x.t);
      out.answer = "ABCD"[shuffled.findIndex((x) => x.ok)];
    } else {
      out.stem = "（复述）" + q.stem;
    }
    return out;
  }

  function generateOffline(o) {
    const pool = questions.filter((q) => {
      if (o.book !== "all" && q.book !== o.book) return false;
      if (o.chapter !== "all" && q.chapter !== o.chapter) return false;
      if (o.levels.length && o.levels.indexOf(q.level) < 0) return false;
      if (o.type !== "all" && q.type !== o.type) return false;
      return true;
    });
    if (!pool.length) throw new Error("该筛选下没有可用原题");
    const shuffled = shuffleArr(pool);
    const list = [];
    for (let i = 0; i < o.count; i += 1) {
      list.push(makeVariant(shuffled[i % shuffled.length]));
    }
    return list;
  }

  async function generateAI(o) {
    if (!aiReady()) throw new Error("未配置 API");
    const nodes = knowledge.filter((k) =>
      (o.book === "all" || k.book === o.book) &&
      (o.chapter === "all" || k.chapter === o.chapter) &&
      (!o.levels.length || o.levels.indexOf(k.level) >= 0)
    );
    const material = nodes.slice(0, 40)
      .map((k) => k.chapter + " " + k.title + "：" + k.note).join("\n").slice(0, 7000);
    if (!material) throw new Error("该章节没有本地知识点");

    const sys = "你是出题助手。只能使用用户提供的资料，禁止引入资料没有的概念、数据或案例；资料不足时少出题而不是编造。只输出 JSON 数组，每个元素含 stem、options（4 个字符串或 null）、answer、explain、level（T0/T1/T2）、type（选择/简答）。统计题 explain 用“名称：…；使用条件：…；公式与 df：…；结果与效应：…”；理论题用“核心机制：…；适用条件：…；原书案例：…；理论边界：…”。";
    const user = "资料：\n" + material + "\n\n请生成 " + o.count + " 道" +
      (o.type === "all" ? "选择或简答" : o.type) + "题，层级 " + (o.levels.join("/") || "T0") + "。";

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30000);
    let res;
    try {
      res = await fetch(settings.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + settings.key },
        body: JSON.stringify({
          model: settings.model,
          temperature: 0.4,
          messages: [{ role: "system", content: sys }, { role: "user", content: user }]
        }),
        signal: ctrl.signal
      });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const text = data && data.choices && data.choices[0] && data.choices[0].message
      ? data.choices[0].message.content : "";
    const arr = JSON.parse(String(text).replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim());
    if (!Array.isArray(arr) || !arr.length) throw new Error("返回为空");

    const fallbackBook = nodes[0] ? nodes[0].book : (o.book === "all" ? "general" : o.book);
    const fallbackChapter = nodes[0] ? nodes[0].chapter : (o.chapter === "all" ? "" : o.chapter);
    return arr.slice(0, o.count).map((x, i) => {
      const id = "gen-" + Date.now().toString(36) + "-" + i + "-" + Math.random().toString(36).slice(2, 6);
      const opts = Array.isArray(x.options) && x.options.length >= 2 ? x.options : null;
      return {
        id: id, generated: true, book: o.book === "all" ? fallbackBook : o.book,
        chapter: o.chapter === "all" ? (x.chapter || fallbackChapter) : o.chapter,
        level: ["T0", "T1", "T2"].indexOf(x.level) > -1 ? x.level : "T1",
        tags: Array.isArray(x.tags) ? x.tags : [],
        type: opts ? "选择" : "简答",
        stem: String(x.stem || ""),
        options: opts,
        answer: String(x.answer || ""),
        explain: String(x.explain || ""),
        errorType: "概念混淆"
      };
    }).filter((q) => q.stem);
  }

  async function runGenerate() {
    const btn = $("#genRun");
    const opts = collectGenOptions();
    btn.disabled = true;
    btn.textContent = "生成中…";
    let list = null;
    let mode = "离线";
    try {
      if (opts.mode === "ai") {
        try {
          list = await generateAI(opts);
          mode = "AI";
        } catch (err) {
          toast("AI 出题不可用，已切换离线模式：" + (err.message || "网络异常"));
        }
      }
      if (!list) list = generateOffline(opts);
      state.generated = list.concat(state.generated || []).slice(0, 60);
      save();
      renderQuestions();
      $("#genDialog").close();
      toast("已生成 " + list.length + " 道补充题（" + mode + "）");
    } catch (err) {
      toast("生成失败：" + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "生成";
    }
  }

  function openGenDialog() {
    $("#genBook").innerHTML = '<option value="all">全部书籍</option>' +
      books.map((b) => '<option value="' + esc(b.id) + '">' + esc(b.name) + "</option>").join("");
    refreshGenChapters();
    const note = $("#genNote");
    const aiInput = document.querySelector('#genMode input[value="ai"]');
    if (aiInput) aiInput.disabled = !aiReady();
    $("#aiModeChip").style.opacity = aiReady() ? "1" : "0.5";
    note.textContent = aiReady()
      ? "AI 已配置；调用失败会自动降级为离线模式。"
      : "未配置 AI（点「AI 设置」填写），当前只能使用离线模式。";
    $("#genDialog").showModal();
  }

  function initGenEvents() {
    $("#openGen").addEventListener("click", openGenDialog);
    $("#genBook").addEventListener("change", refreshGenChapters);
    $("#genRun").addEventListener("click", runGenerate);
    $("#openSettings").addEventListener("click", () => {
      $("#setKey").value = settings.key;
      $("#setEndpoint").value = settings.endpoint;
      $("#setModel").value = settings.model;
      $("#settingsDialog").showModal();
    });
    $("#setSave").addEventListener("click", () => {
      settings.key = $("#setKey").value.trim();
      settings.endpoint = $("#setEndpoint").value.trim() || DEFAULT_SETTINGS.endpoint;
      settings.model = $("#setModel").value.trim() || DEFAULT_SETTINGS.model;
      saveSettings();
      toast(aiReady() ? "设置已保存，AI 模式可用" : "已保存；未填 Key 时仅离线模式");
      $("#settingsDialog").close();
    });
  }

  /* ---------- 错题本 ---------- */
  function addWrong(id) {
    if (state.wrong.some((w) => w.id === id)) return;
    const q = qOf(id);
    state.wrong.push({
      id: id,
      at: new Date().toISOString(),
      type: q && q.errorType ? q.errorType : "未分类"
    });
    save();
    renderQuestions();
    renderWrong();
    renderEngine();
    updateStats();
    toast("已加入错题本");
  }

  function removeWrong(id) {
    state.wrong = state.wrong.filter((w) => w.id !== id);
    save();
    renderQuestions();
    renderWrong();
    renderEngine();
    updateStats();
  }

  function renderWrong() {
    const holder = $("#wrongList");
    if (!holder) return;
    if (state.wrong.length === 0) {
      holder.innerHTML = '<p class="empty">还没有错题。在题库里点「加入错题本」即可收集，系统会按四类错因自动归类。</p>';
    } else {
      const order = ERROR_TYPES.concat(["未分类"]);
      holder.innerHTML = order.map((t) => {
        const items = state.wrong.filter((w) => (w.type || "未分类") === t);
        if (!items.length) return "";
        return '<h3 class="wrong-group">' + esc(t) +
          ' <span class="count">' + items.length + "</span></h3>" +
          items.map((w) => {
            const q = qOf(w.id);
            const at = (w.at || "").slice(0, 10);
            const tries = state.attempts.filter((a) => a.id === w.id).length;
            const cur = w.type || "未分类";
            const tags = '<div class="wrong-tags">' + ERROR_TYPES.map((t) =>
              '<button type="button" class="tag-btn' + (cur === t ? " on" : "") +
              '" data-wtype="' + esc(w.id) + '" data-type="' + esc(t) + '">' + esc(t) + "</button>"
            ).join("") + "</div>";
            return '<div class="wrong-item">' +
              '<div class="wrong-main">' +
                '<p class="wrong-stem">' + esc(q ? q.stem : "题目已移除（" + w.id + "）") + "</p>" +
                '<p class="wrong-meta">' + (q ? esc(bookName(q.book)) + " · " + esc(q.chapter) + " · " + esc(q.level) : "") +
                  (at ? " · " + esc(at) : "") + (tries ? " · 重做 " + tries + " 次" : "") + "</p>" +
                (q ? '<p class="wrong-answer">答案：' + esc(q.answer) + "</p>" : "") +
                tags +
              "</div>" +
              '<button type="button" class="btn ghost" data-remove="' + esc(w.id) + '">移除</button>' +
            "</div>";
          }).join("");
      }).join("");
    }
    $("#wrongCount").textContent = String(state.wrong.length);
    holder.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.addEventListener("click", () => removeWrong(btn.dataset.remove));
    });
    holder.querySelectorAll("[data-wtype]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const w = state.wrong.find((x) => x.id === btn.dataset.wtype);
        if (!w) return;
        w.type = btn.dataset.type;
        save();
        renderWrong();
        renderEngine();
        toast("错因已更新为「" + w.type + "」");
      });
    });
  }

  /* ---------- 统计 ---------- */
  function updateStats() {
    $("#statDone").textContent = state.done.length + "/52";
    $("#statWrong").textContent = String(state.wrong.length);
    $("#statWeek").textContent = "W" + pad(WEEK_NOW);
  }

  /* ---------- 动态调整 ---------- */
  const MILESTONES = [2, 7, 30];

  function routineOf(week) {
    const r = state.routine[String(week)];
    return Array.isArray(r) ? r : [];
  }

  function weekPct(week) {
    const total = (plan.routine || []).length || 5;
    return routineOf(week).filter(Boolean).length / total;
  }

  function recordAttempt(id, ok) {
    state.attempts.push({ id: id, ok: !!ok, at: new Date().toISOString() });
    save();
    if (!ok) addWrong(id);
    else { renderQuestions(); }
    renderEngine();
    toast(ok ? "已记录：做对" : "已记录：做错，并加入错题本");
  }

  function statsAccuracy() {
    const rows = state.attempts.filter((a) => {
      const q = qOf(a.id);
      return q && q.book === "stats";
    });
    const ok = rows.filter((a) => a.ok).length;
    return { total: rows.length, correct: ok, pct: rows.length ? Math.round((ok / rows.length) * 100) : null };
  }

  function lastAttemptAt(id) {
    const rows = state.attempts.filter((a) => a.id === id)
      .map((a) => new Date(a.at).getTime()).filter((t) => !isNaN(t));
    return rows.length ? Math.max.apply(null, rows) : null;
  }

  function dueQueue() {
    const ids = new Set(state.wrong.map((w) => w.id).concat(state.attempts.map((a) => a.id)));
    const now = Date.now();
    const out = [];
    ids.forEach((id) => {
      const q = qOf(id);
      if (!q) return;
      let base = lastAttemptAt(id);
      if (!base) {
        const w = state.wrong.find((x) => x.id === id);
        base = w && w.at ? new Date(w.at).getTime() : now;
      }
      const stage = MILESTONES.find((d) => now < base + d * 86400000);
      out.push({
        id: id, q: q, stage: stage || 30,
        due: stage ? new Date(base + stage * 86400000) : null
      });
    });
    return out.sort((a, b) => (a.due ? a.due.getTime() : Infinity) - (b.due ? b.due.getTime() : Infinity));
  }

  function topErrorType() {
    const counts = {};
    ERROR_TYPES.forEach((t) => { counts[t] = 0; });
    state.wrong.forEach((w) => {
      const t = w.type || "未分类";
      counts[t] = (counts[t] || 0) + 1;
    });
    let best = null;
    Object.keys(counts).forEach((t) => {
      if (t !== "未分类" && counts[t] > 0 && (!best || counts[t] > counts[best])) best = t;
    });
    return best ? { type: best, count: counts[best] } : null;
  }

  function renderEngine() {
    const box = $("#engine");
    if (!box) return;
    $("#engWeek").textContent = pad(WEEK_NOW);
    const total = (plan.routine || []).length || 5;
    const checks = routineOf(WEEK_NOW);
    const checkHtml = (plan.routine || []).map((item, i) =>
      '<label class="routine-item"><input type="checkbox" data-routine="' + i + '"' +
      (checks[i] ? " checked" : "") + " />" + esc(item) + "</label>"
    ).join("");
    $("#routineCheck").innerHTML = checkHtml;
    $("#routineCheck").querySelectorAll("[data-routine]").forEach((input) => {
      input.addEventListener("change", () => {
        const arr = routineOf(WEEK_NOW).slice();
        while (arr.length < total) arr.push(false);
        arr[Number(input.dataset.routine)] = input.checked;
        state.routine[String(WEEK_NOW)] = arr;
        save();
        renderEngine();
      });
    });

    const pct = Math.round(weekPct(WEEK_NOW) * 100);
    $("#weekBar").style.width = pct + "%";
    const prev = WEEK_NOW > 1 ? weekPct(WEEK_NOW - 1) : null;
    const prevHasData = WEEK_NOW > 1 && Array.isArray(state.routine[String(WEEK_NOW - 1)]);
    const notes = ["本周完成度 " + pct + "%"];
    if (pct < 75) notes.push("低于 75%：按弹性规则，先补「阅读 + 一页输出」，暂缓新增难题。");
    if (pct < 75 && prevHasData && prev < 0.75) notes.push("连续两周低于 75%：建议把 T2 节点移出本周计划，优先保 T0。");
    if (pct >= 75) notes.push("高于门槛，可按计划推进。");
    $("#weekNote").innerHTML = notes.map((n) => esc(n)).join("<br>");

    const acc = statsAccuracy();
    $("#accValue").textContent = acc.pct === null ? "—" : acc.pct + "%";
    let accNote = "基于已记录的统计题作答";
    if (acc.total === 0) accNote = "还没有统计题作答记录，点「做对/做错」开始积累。";
    else if (acc.total < 8) accNote = "样本较少（" + acc.total + " 次），仅供参考。";
    else if (acc.pct < 70) accNote = "低于 70%：建议每天增加 20 分钟公式空白复现（写名称—写条件—空白推导—代入—解释）。";
    else accNote = "达到 70%，保持每天 10 分钟复现即可。";
    $("#accNote").textContent = accNote;

    const queue = dueQueue();
    if (!queue.length) {
      $("#dueList").innerHTML = '<p class="engine-note">暂无复现任务，先做几道题。</p>';
    } else {
      $("#dueList").innerHTML = queue.slice(0, 5).map((it) => {
        let tail = "已完成 30 天复现";
        if (it.due) {
          const days = Math.ceil((it.due.getTime() - Date.now()) / 86400000);
          tail = days <= 0 ? "今天到期" : days + " 天后（第 " + it.stage + " 天）";
        }
        return '<div class="due-item"><span class="due-title">' + esc(bookName(it.q.book)) + " · " + esc(it.q.chapter) +
          "</span><span class=\"due-time\">" + esc(tail) + "</span></div>";
      }).join("");
    }

    const top = topErrorType();
    if (!top || !state.wrong.length) {
      $("#packBox").innerHTML = '<p class="engine-note">还没有错题。做错时会自动按错因归类。</p>';
    } else {
      const pack = state.wrong.filter((w) => (w.type || "未分类") === top.type).slice(0, 5);
      $("#packBox").innerHTML = '<p class="engine-note">高频错因：<strong>' + esc(top.type) + "</strong>（" + top.count +
        " 题），重做包 " + pack.length + " 题：</p><ul class=\"pack-list\">" +
        pack.map((w) => {
          const q = qOf(w.id);
          return "<li>" + esc(q ? q.stem : w.id) + "</li>";
        }).join("") + "</ul>";
    }
  }

  function exportPack() {
    const top = topErrorType();
    if (!top) { toast("还没有错题"); return; }
    const pack = state.wrong.filter((w) => (w.type || "未分类") === top.type);
    const lines = ["# 错题重做包 · " + top.type, "", "- 生成时间：" + new Date().toISOString().slice(0, 16).replace("T", " "), "- 题量：" + pack.length, ""];
    pack.forEach((w, i) => {
      const q = qOf(w.id);
      if (!q) return;
      lines.push("## " + (i + 1) + ". [" + bookName(q.book) + " · " + q.chapter + "] " + q.stem);
      lines.push("");
      lines.push("- 答案：" + q.answer);
      lines.push("- 解析：" + q.explain);
      lines.push("");
    });
    download("psy52-pack-" + stamp() + ".md", lines.join("\n"), "text/markdown");
    toast("已导出重做包");
  }

  /* ---------- 导出 ---------- */
  function stamp() {
    const d = new Date();
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes());
  }

  function download(name, text, mime) {
    const blob = new Blob([text], { type: mime + ";charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function exportJson() {
    const payload = {
      app: "psy52",
      version: 1,
      exportedAt: new Date().toISOString(),
      plan: { start: plan.start, end: plan.end },
      state: {
        book: state.book,
        levels: state.levels,
        tags: state.tags,
        done: state.done.slice().sort((a, b) => a - b),
        attempts: state.attempts,
        routine: state.routine
      },
      diagnosis: {
        week: WEEK_NOW,
        weekPct: Math.round(weekPct(WEEK_NOW) * 100),
        statsAccuracy: statsAccuracy(),
        dueCount: dueQueue().length,
        topError: topErrorType()
      },
      wrong: state.wrong.map((w) => ({
        id: w.id,
        at: w.at,
        type: w.type || "未分类",
        question: qOf(w.id) || null
      }))
    };
    download("psy52-" + stamp() + ".json", JSON.stringify(payload, null, 2), "application/json");
    toast("已导出 JSON");
  }

  function exportMarkdown() {
    const lines = [];
    const now = new Date();
    lines.push("# 心理学四书 · 学习数据导出", "");
    lines.push("- 导出时间：" + now.toISOString().slice(0, 16).replace("T", " "));
    lines.push("- 当前周：W" + pad(WEEK_NOW) + " / 52");
    lines.push("- 已完成周数：" + state.done.length + " / 52");
    lines.push("");
    lines.push("## 周计划");
    lines.push("");
    const doneSet = state.done.slice().sort((a, b) => a - b);
    if (doneSet.length) {
      doneSet.forEach((w) => {
        const item = (plan.weeks || []).find((x) => x.w === w);
        lines.push("- W" + pad(w) + (item ? " " + item.t : ""));
      });
    } else {
      lines.push("- 暂无");
    }
    lines.push("");
    lines.push("## 本周打卡（W" + pad(WEEK_NOW) + "）");
    lines.push("");
    lines.push("- 完成度：" + Math.round(weekPct(WEEK_NOW) * 100) + "%");
    (plan.routine || []).forEach((item, i) => {
      lines.push("- [" + (routineOf(WEEK_NOW)[i] ? "x" : " ") + "] " + item);
    });
    const acc = statsAccuracy();
    lines.push("");
    lines.push("## 统计正确率");
    lines.push("");
    lines.push(acc.total ? "- 作答 " + acc.total + " 次，正确 " + acc.correct + " 次，正确率 " + acc.pct + "%" : "- 暂无统计题作答记录");
    if (acc.pct !== null && acc.pct < 70) lines.push("- 建议：每天增加 20 分钟公式空白复现。");
    lines.push("");
    lines.push("## 错因分布");
    lines.push("");
    ERROR_TYPES.forEach((t) => {
      const n = state.wrong.filter((w) => (w.type || "未分类") === t).length;
      lines.push("- " + t + "：" + n + " 题");
    });
    lines.push("");
    lines.push("## 间隔复现队列（前 8 题）");
    lines.push("");
    const q = dueQueue();
    if (!q.length) {
      lines.push("暂无复现任务。");
    } else {
      q.slice(0, 8).forEach((it) => {
        let tail = "已完成 30 天复现";
        if (it.due) {
          const days = Math.ceil((it.due.getTime() - Date.now()) / 86400000);
          tail = days <= 0 ? "今天到期" : days + " 天后（第 " + it.stage + " 天）";
        }
        lines.push("- " + bookName(it.q.book) + " · " + it.q.chapter + " · " + tail);
      });
    }
    lines.push("");
    lines.push("## 错题本（" + state.wrong.length + " 题）");
    lines.push("");
    if (!state.wrong.length) {
      lines.push("暂无错题。");
    } else {
      let no = 0;
      ERROR_TYPES.concat(["未分类"]).forEach((t) => {
        const items = state.wrong.filter((w) => (w.type || "未分类") === t);
        if (!items.length) return;
        lines.push("### " + t + "（" + items.length + " 题）");
        lines.push("");
        items.forEach((w) => {
          const q = qOf(w.id);
          no += 1;
          lines.push("#### " + no + ". " + (q ? q.stem : w.id));
          lines.push("");
          if (q) {
            lines.push("- 出处：" + bookName(q.book) + " · " + q.chapter);
            lines.push("- 优先级：" + q.level + "；标记：" + (q.tags || []).join(" / "));
            lines.push("- 类型：" + q.type);
            lines.push("- 答案：" + q.answer);
            lines.push("- 解析：" + q.explain);
          }
          lines.push("- 加入时间：" + (w.at || "").slice(0, 16).replace("T", " "));
          lines.push("");
        });
      });
    }
    download("psy52-" + stamp() + ".md", lines.join("\n"), "text/markdown");
    toast("已导出 Markdown");
  }

  /* ---------- 提示 ---------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-on"), 2000);
  }

  /* ---------- 初始化 ---------- */
  function init() {
    const sub = $("#planSub");
    if (sub) {
      sub.textContent = "四个阶段、52 周（" + plan.start + " 起），点击勾选记录完成。";
    }
    const routine = $("#routineList");
    if (routine) {
      routine.innerHTML = (plan.routine || []).map((t) => "<li>" + esc(t) + "</li>").join("");
    }

    renderTabs();
    renderPlan();
    renderKnowledge();
    renderQuestions();
    renderWrong();
    renderEngine();
    syncChips();
    bindChips();
    updateStats();
    initGenEvents();

    $("#exportJson").addEventListener("click", exportJson);
    $("#exportMd").addEventListener("click", exportMarkdown);
    const packBtn = $("#exportPack");
    if (packBtn) packBtn.addEventListener("click", exportPack);
    $("#clearWrong").addEventListener("click", () => {
      if (!state.wrong.length) return;
      if (window.confirm("确定清空错题本？此操作不可撤销。")) {
        state.wrong = [];
        save();
        renderQuestions();
        renderWrong();
        updateStats();
        toast("错题本已清空");
      }
    });

    if (!storageOK) {
      toast("浏览器未允许本地存储，本次修改不会保存");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
