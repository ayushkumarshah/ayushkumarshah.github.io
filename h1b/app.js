/*
 * Encrypted H-1B interview companion.
 * The server only holds ciphertext. The passphrase derives an AES-256-GCM key
 * (PBKDF2-SHA256) in the browser; content and documents are decrypted in memory.
 * The derived key is kept in sessionStorage for this tab only, or in
 * localStorage when "Remember on this device" is ticked (the passphrase itself
 * is never stored). Pressing Lock forgets it everywhere. To-do ticks and practice ratings are stored in
 * localStorage as opaque ids and booleans.
 */
(function () {
  "use strict";

  var MAGIC = "H1BV1";
  var SESSION_KEY = "h1b-session-key";
  var REMEMBER_KEY = "h1b-remember-key";
  var TODO_KEY = "h1b-todo-v1";
  var QA_KEY = "h1b-qa-v1";
  var $ = function (id) { return document.getElementById(id); };
  var state = { key: null, bundle: null, cards: [], index: 0, urls: [], ticks: {}, rated: {} };

  /* ---------- storage helpers ---------- */

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) { return {}; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage blocked */ }
  }
  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function toast(message) {
    var t = $("toast");
    t.textContent = message; t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.hidden = true; }, 1600);
  }

  /* ---------- crypto ---------- */

  function b64ToBytes(value) {
    return Uint8Array.from(atob(value), function (c) { return c.charCodeAt(0); });
  }
  function bytesToB64(bytes) {
    var out = "";
    bytes.forEach(function (b) { out += String.fromCharCode(b); });
    return btoa(out);
  }
  function fetchOk(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r;
    });
  }
  function deriveKey(password, meta) {
    return crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"])
      .then(function (material) {
        return crypto.subtle.deriveKey(
          { name: "PBKDF2", salt: b64ToBytes(meta.salt), iterations: meta.iterations, hash: "SHA-256" },
          material, { name: "AES-GCM", length: 256 }, true, ["decrypt"]);
      });
  }
  function importRawKey(b64) {
    return crypto.subtle.importKey("raw", b64ToBytes(b64), { name: "AES-GCM" }, true, ["decrypt"]);
  }
  function decryptUrl(url, key) {
    return fetchOk(url).then(function (r) { return r.arrayBuffer(); }).then(function (buf) {
      var bytes = new Uint8Array(buf);
      if (new TextDecoder().decode(bytes.slice(0, 5)) !== MAGIC || bytes.length < 34) throw new Error("bad-file");
      return crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(5, 17) }, key, bytes.slice(17));
    });
  }
  function loadBundle(key) {
    return fetchOk("vault/meta.json").then(function (r) { return r.json(); }).then(function (meta) {
      return decryptUrl(meta.content, key);
    }).then(function (plain) { return JSON.parse(new TextDecoder().decode(plain)); });
  }
  function forgetKey() {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
    try { localStorage.removeItem(REMEMBER_KEY); } catch (e) { /* ignore */ }
  }
  function unlockWithPassword(password, remember) {
    return fetchOk("vault/meta.json").then(function (r) { return r.json(); }).then(function (meta) {
      return deriveKey(password, meta);
    }).then(function (key) {
      return loadBundle(key).then(function (bundle) {
        return crypto.subtle.exportKey("raw", key).then(function (raw) {
          var b64 = bytesToB64(new Uint8Array(raw));
          try { sessionStorage.setItem(SESSION_KEY, b64); } catch (e) { /* blocked */ }
          try {
            if (remember) localStorage.setItem(REMEMBER_KEY, b64);
            else localStorage.removeItem(REMEMBER_KEY);
          } catch (e) { /* blocked */ }
          return { key: key, bundle: bundle };
        });
      });
    });
  }

  /* ---------- navigation ---------- */

  function showTab(name, target) {
    document.querySelectorAll("#tabs button").forEach(function (x) { x.classList.toggle("active", x.dataset.tab === name); });
    document.querySelectorAll(".tab").forEach(function (p) { p.classList.toggle("active", p.dataset.panel === name); });
    if (target) {
      var details = target.closest("details");
      if (details) details.open = true;
      setTimeout(function () {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        target.classList.add("flashlight");
        setTimeout(function () { target.classList.remove("flashlight"); }, 1800);
      }, 30);
    } else {
      window.scrollTo(0, 0);
    }
  }

  /* ---------- overview ---------- */

  function fmt(date, tz) {
    var zone = tz === "Kathmandu" ? "Asia/Kathmandu" : "America/Los_Angeles";
    return date.toLocaleString("en-US", {
      timeZone: zone, weekday: "short", day: "numeric", month: "short", year: "numeric",
      hour: "numeric", minute: "2-digit"
    }) + " (" + tz + ")";
  }
  function relative(ms) {
    var abs = Math.abs(ms), d = Math.floor(abs / 864e5), h = Math.floor(abs % 864e5 / 36e5);
    var txt = d > 0 ? d + "d " + h + "h" : h > 0 ? h + "h " + Math.floor(abs % 36e5 / 6e4) + "m" : Math.floor(abs / 6e4) + "m";
    return ms >= 0 ? "in " + txt : txt + " ago";
  }

  function renderHome(bundle) {
    var main = bundle.milestones.filter(function (m) { return m.main; })[0];
    var target = new Date(main.iso);
    $("heroWhen").textContent = fmt(target, main.tz);
    var venue = $("heroVenue");
    venue.textContent = bundle.venue.name + ", " + bundle.venue.address + " · ";
    var map = el("a", "", "Map");
    map.href = bundle.venue.map; map.target = "_blank"; map.rel = "noopener noreferrer";
    venue.appendChild(map);
    $("overview").innerHTML = bundle.overview;
    renderFacts(bundle.facts);

    function tick() {
      var now = Date.now(), diff = target - now, box = $("countdown");
      if (diff <= 0) {
        box.innerHTML = '<span class="done">Interview time has passed. Good luck!</span>';
      } else {
        box.innerHTML = [[Math.floor(diff / 864e5), "days"], [Math.floor(diff % 864e5 / 36e5), "hours"],
          [Math.floor(diff % 36e5 / 6e4), "min"], [Math.floor(diff % 6e4 / 1e3), "sec"]].map(function (p) {
          return '<div class="unit"><b>' + String(p[0]).padStart(2, "0") + "</b><small>" + p[1] + "</small></div>";
        }).join("");
      }
      var list = $("milestones"), nextMarked = false;
      list.innerHTML = "";
      bundle.milestones.forEach(function (m) {
        var when = new Date(m.iso), li = el("li", "", m.label), delta = when - now;
        if (delta < 0) li.className = "past";
        else if (!nextMarked) { li.className = "next"; nextMarked = true; }
        if (m.main) li.className += " main";
        li.appendChild(el("span", "ms-rel", relative(delta)));
        li.appendChild(el("span", "ms-when", fmt(when, m.tz)));
        list.appendChild(li);
      });
    }
    tick();
    setInterval(tick, 1000);
  }

  function renderFacts(facts) {
    var box = $("facts"), groups = {};
    facts.forEach(function (f) { (groups[f.group] = groups[f.group] || []).push(f); });
    Object.keys(groups).forEach(function (g) {
      box.appendChild(el("h3", "fact-group", g));
      var grid = el("div", "facts");
      groups[g].forEach(function (f) {
        var card = el("button", "fact");
        card.type = "button";
        card.id = "fact-" + f.label.replace(/\W+/g, "-");
        card.appendChild(el("span", "fact-label", f.label));
        card.appendChild(el("span", "fact-value", f.value));
        if (f.note) card.appendChild(el("span", "fact-note", f.note));
        card.addEventListener("click", function () {
          if (navigator.clipboard) navigator.clipboard.writeText(f.value).then(function () { toast("Copied: " + f.value); });
        });
        grid.appendChild(card);
      });
      box.appendChild(grid);
    });
  }

  /* ---------- to-do ---------- */

  function isDone(id, fallback) {
    return Object.prototype.hasOwnProperty.call(state.ticks, id) ? state.ticks[id] : fallback;
  }
  function allTasks() {
    var out = [];
    state.bundle.todos.forEach(function (t) {
      out.push({ id: t.id, done: isDone(t.id, t.done), item: t });
      t.subtasks.forEach(function (s) { out.push({ id: s.id, done: isDone(s.id, false), item: t, sub: s }); });
    });
    return out;
  }
  function sectionShort(section) {
    return section.replace(/\s*\(.*\)$/, "");
  }

  function renderTodos() {
    var box = $("todoList"), openOnly = $("openOnly").checked, sections = {};
    box.innerHTML = "";
    state.bundle.todos.forEach(function (t) { (sections[t.section] = sections[t.section] || []).push(t); });
    Object.keys(sections).forEach(function (name, idx) {
      var items = sections[name], total = 0, done = 0;
      items.forEach(function (t) {
        total += 1 + t.subtasks.length;
        done += (isDone(t.id, t.done) ? 1 : 0) + t.subtasks.filter(function (s) { return isDone(s.id, false); }).length;
      });
      var wrap = el("div", "todo-section");
      wrap.id = "todo-sec-" + idx;
      var head = el("div", "todo-head");
      head.appendChild(el("h3", "", sectionShort(name)));
      head.appendChild(el("span", "count", done + "/" + total));
      wrap.appendChild(head);
      var bar = el("div", "bar"), fill = el("span");
      fill.style.width = (total ? Math.round(done / total * 100) : 0) + "%";
      bar.appendChild(fill); wrap.appendChild(bar);

      items.forEach(function (t) {
        var mainDone = isDone(t.id, t.done);
        var subsOpen = t.subtasks.some(function (s) { return !isDone(s.id, false); });
        if (openOnly && mainDone && !subsOpen) return;
        var row = el("div", "todo" + (mainDone ? " is-done" : ""));
        row.id = "todo-" + t.id;
        row.appendChild(checkbox(t.id, mainDone));
        var body = el("div", "todo-body");
        var text = el("div", "todo-text");
        if (t.cat) text.appendChild(el("span", "cat cat-" + t.cat, t.cat));
        var span = el("span"); span.innerHTML = t.html; text.appendChild(span);
        body.appendChild(text);
        if (t.note) { var n = el("div", "todo-note"); n.innerHTML = t.note; body.appendChild(n); }
        t.subtasks.forEach(function (s) {
          var sd = isDone(s.id, false);
          if (openOnly && sd) return;
          var sub = el("div", "subtask" + (sd ? " is-done" : ""));
          sub.appendChild(checkbox(s.id, sd));
          var st = el("span"); st.innerHTML = s.html; sub.appendChild(st);
          body.appendChild(sub);
        });
        row.appendChild(body);
        wrap.appendChild(row);
      });
      box.appendChild(wrap);
    });
    updateProgress();
  }

  function checkbox(id, checked) {
    var c = el("input", "tickbox");
    c.type = "checkbox"; c.checked = checked;
    c.addEventListener("change", function () {
      state.ticks[id] = c.checked;
      save(TODO_KEY, state.ticks);
      renderTodos();
    });
    return c;
  }

  function updateProgress() {
    var tasks = allTasks(), open = tasks.filter(function (t) { return !t.done; });
    $("todoBadge").textContent = open.length;
    var box = $("progress");
    box.innerHTML = "";
    var pct = Math.round((tasks.length - open.length) / tasks.length * 100);
    var big = el("div", "progress-big");
    big.appendChild(el("b", "", pct + "%"));
    big.appendChild(el("span", "", (tasks.length - open.length) + " of " + tasks.length + " items done · " + open.length + " open"));
    box.appendChild(big);
    var bySection = {};
    tasks.forEach(function (t) {
      var s = sectionShort(t.item.section);
      bySection[s] = bySection[s] || [0, 0];
      bySection[s][1]++; if (t.done) bySection[s][0]++;
    });
    Object.keys(bySection).forEach(function (s, idx) {
      var row = el("button", "prog-row"); row.type = "button";
      row.appendChild(el("span", "prog-name", s));
      var bar = el("span", "bar"), fill = el("span");
      fill.style.width = Math.round(bySection[s][0] / bySection[s][1] * 100) + "%";
      bar.appendChild(fill); row.appendChild(bar);
      row.appendChild(el("span", "count", bySection[s][0] + "/" + bySection[s][1]));
      row.addEventListener("click", function () { showTab("todo", $("todo-sec-" + idx)); });
      box.appendChild(row);
    });

    var next = $("nextUp");
    next.innerHTML = "";
    var isUrgent = function (t) { return /^TOP PRIORITY|^D\./.test(t.item.section); };
    var priority = open.filter(isUrgent).concat(open.filter(function (t) { return !isUrgent(t); }))
      .filter(function (t) { return !/^TOP PRIORITY:/.test(plain(t.item.html)); });  // D's recap of the top items
    priority.slice(0, 8).forEach(function (t) {
      var li = el("li");
      var link = el("a", "next-link", t.sub ? summary(plain(t.sub.html)) + " · " + summary(plain(t.item.html), 40) : summary(plain(t.item.html)));
      link.href = "#";
      link.addEventListener("click", function (e) { e.preventDefault(); showTab("todo", $("todo-" + t.item.id)); });
      li.appendChild(link); next.appendChild(li);
    });
    if (!priority.length) next.appendChild(el("li", "", "Everything is ticked. 🎉"));
  }

  /* First clause of an item, for compact lists. */
  function summary(text, max) {
    max = max || 95;
    text = text.replace(/\s*\([^)]*:[^)]*\)/g, "");  // drop asides like "(biweekly: ...)"
    var cut = text.split(/(?<=[a-z0-9)])[.:](?=\s)|;\s/)[0].trim();
    return cut.length > max ? cut.slice(0, max - 1).trim() + "…" : cut;
  }

  function plain(html) {
    var d = document.createElement("div"); d.innerHTML = html; return d.textContent || "";
  }

  /* ---------- guide ---------- */

  function renderGuide(bundle) {
    $("guide").innerHTML = bundle.guide;
    $("duties").innerHTML = bundle.duties;
    document.querySelectorAll(".prose a[href^='http']").forEach(function (a) {
      a.target = "_blank"; a.rel = "noopener noreferrer";
    });
    var toc = $("toc");
    $("guide").querySelectorAll("h2[id]").forEach(function (h) {
      var a = el("a", "", h.textContent.replace(/^(\d+)\.\s*/, "$1 · "));
      a.href = "#" + h.id;
      a.addEventListener("click", function (e) { e.preventDefault(); h.scrollIntoView({ behavior: "smooth", block: "start" }); });
      toc.appendChild(a);
    });
  }

  /* ---------- practice ---------- */

  function setupPractice(bundle) {
    var cats = ["All questions", "Needs practice"].concat(bundle.questions.map(function (q) { return q.category; })
      .filter(function (c, i, a) { return a.indexOf(c) === i; }));
    var select = $("catFilter");
    cats.forEach(function (c) { select.appendChild(el("option", "", c)); });

    function pick() {
      var c = select.value;
      state.cards = bundle.questions.filter(function (q) {
        if (c === "All questions") return true;
        if (c === "Needs practice") return state.rated[q.id] !== "got";
        return q.category === c;
      });
      state.index = 0;
      show(); renderList();
    }
    function stats() {
      var got = bundle.questions.filter(function (q) { return state.rated[q.id] === "got"; }).length;
      return got + " of " + bundle.questions.length + " marked 'got it'";
    }
    function show() {
      var q = state.cards[state.index];
      if (!q) {
        $("cardCount").textContent = stats();
        $("flashCat").textContent = ""; $("flashQ").textContent = "Nothing left in this set. Nice work!";
        $("flashA").hidden = true;
        return;
      }
      $("cardCount").textContent = "Question " + (state.index + 1) + " of " + state.cards.length + " · " + stats();
      $("flashCat").textContent = q.category + (state.rated[q.id] === "got" ? " · ✓ got it" : state.rated[q.id] === "work" ? " · needs work" : "");
      $("flashQ").textContent = q.question;
      $("flashA").textContent = q.answer;
      $("flashA").hidden = true;
      $("revealBtn").textContent = "Show answer";
    }
    function renderList() {
      var box = $("qaList"), last = "";
      box.innerHTML = "";
      state.cards.forEach(function (q) {
        if (q.category !== last) { box.appendChild(el("h3", "qa-cat", q.category)); last = q.category; }
        var d = el("details", "qa"); d.id = "qa-" + q.id;
        d.appendChild(el("summary", "", (state.rated[q.id] === "got" ? "✓ " : "") + q.question));
        d.appendChild(el("p", "", q.answer));
        box.appendChild(d);
      });
    }
    function rate(value) {
      var q = state.cards[state.index];
      if (!q) return;
      state.rated[q.id] = value; save(QA_KEY, state.rated);
      state.index = (state.index + 1) % Math.max(1, state.cards.length);
      show(); renderList();
    }
    select.addEventListener("change", pick);
    $("revealBtn").addEventListener("click", function () {
      var a = $("flashA"); a.hidden = !a.hidden;
      $("revealBtn").textContent = a.hidden ? "Show answer" : "Hide answer";
    });
    $("nextBtn").addEventListener("click", function () { state.index = (state.index + 1) % Math.max(1, state.cards.length); show(); });
    $("prevBtn").addEventListener("click", function () { state.index = (state.index - 1 + state.cards.length) % Math.max(1, state.cards.length); show(); });
    $("gotBtn").addEventListener("click", function () { rate("got"); });
    $("workBtn").addEventListener("click", function () { rate("work"); });
    $("shuffleBtn").addEventListener("click", function () {
      for (var i = state.cards.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1)), t = state.cards[i]; state.cards[i] = state.cards[j]; state.cards[j] = t;
      }
      state.index = 0; show(); renderList();
    });
    $("listBtn").addEventListener("click", function () {
      var showList = $("qaList").hidden;
      $("qaList").hidden = !showList; $("cardWrap").hidden = showList;
      $("listBtn").textContent = showList ? "Flashcards" : "Show all";
    });
    pick();
  }

  /* ---------- documents ---------- */

  function renderDocs(bundle) {
    var box = $("docs"), groups = {};
    bundle.documents.forEach(function (d) { (groups[d.group] = groups[d.group] || []).push(d); });
    Object.keys(groups).forEach(function (g) {
      var wrap = el("div", "doc-group");
      wrap.appendChild(el("h3", "", g));
      groups[g].forEach(function (d) {
        var b = el("button", "doc"); b.type = "button"; b.id = "doc-" + d.blob.replace(/\W/g, "");
        b.dataset.search = (d.title + " " + d.name + " " + g).toLowerCase();
        var isImg = d.type.indexOf("image/") === 0;
        b.appendChild(el("span", "doc-ico" + (isImg ? " img" : ""), isImg ? "IMG" : "PDF"));
        b.appendChild(el("span", "doc-name", d.title));
        b.appendChild(el("span", "doc-size", Math.max(1, Math.round(d.size / 1024)) + " KB"));
        b.addEventListener("click", function () { openDoc(d, b); });
        wrap.appendChild(b);
      });
      box.appendChild(wrap);
    });
    $("docFilter").addEventListener("input", function () {
      var q = this.value.trim().toLowerCase();
      document.querySelectorAll("#docs .doc").forEach(function (b) { b.hidden = q && b.dataset.search.indexOf(q) < 0; });
      document.querySelectorAll("#docs .doc-group").forEach(function (g) {
        g.hidden = !g.querySelector(".doc:not([hidden])");
      });
    });
  }

  function renderMissing() {
    var open = state.bundle.todos.filter(function (t) {
      return /^(TOP PRIORITY|A\.|B\.|C\.)/.test(t.section) && t.cat !== "" && !isDone(t.id, t.done);
    });
    var box = $("missing");
    box.innerHTML = "";
    if (!open.length) { box.hidden = true; return; }
    box.hidden = false;
    box.appendChild(el("h3", "", "Still missing (" + open.length + ")"));
    open.forEach(function (t) {
      var b = el("button", "miss"); b.type = "button";
      b.appendChild(el("span", "cat cat-" + t.cat, t.cat));
      var s = el("span"); s.innerHTML = t.html; b.appendChild(s);
      b.addEventListener("click", function () { showTab("todo", $("todo-" + t.id)); });
      box.appendChild(b);
    });
  }

  function openDoc(doc, button) {
    button.classList.add("loading");
    decryptUrl(doc.blob, state.key).then(function (plainBuf) {
      var url = URL.createObjectURL(new Blob([plainBuf], { type: doc.type }));
      state.urls.push(url);
      $("viewerTitle").textContent = doc.title;
      $("viewerOpen").href = url;
      $("viewerSave").href = url;
      $("viewerSave").download = doc.name;
      var body = $("viewerBody");
      body.innerHTML = "";
      var frame = el(doc.type.indexOf("image/") === 0 ? "img" : "iframe");
      frame.src = url; frame.title = doc.title;
      body.appendChild(frame);
      $("viewer").hidden = false;
    }).catch(function () {
      toast("Could not open this document.");
    }).then(function () { button.classList.remove("loading"); });
  }
  function closeViewer() {
    $("viewer").hidden = true;
    $("viewerBody").innerHTML = "";
    state.urls.forEach(URL.revokeObjectURL);
    state.urls = [];
  }

  /* ---------- search ---------- */

  function buildIndex() {
    var index = [];
    // Guide: one entry per heading with the text until the next heading.
    var current = null;
    Array.prototype.forEach.call($("guide").children, function (node) {
      if (/^H[23]$/.test(node.tagName)) {
        current = { kind: "Guide", title: node.textContent, text: "", target: node, tab: "guide" };
        index.push(current);
      } else if (current) {
        current.text += " " + node.textContent;
      }
    });
    state.bundle.questions.forEach(function (q) {
      index.push({ kind: "Question", title: q.question, text: q.answer + " " + q.category, tab: "practice", qa: q.id });
    });
    state.bundle.todos.forEach(function (t) {
      index.push({ kind: "To-do", title: plain(t.html), text: plain(t.note) + " " + t.subtasks.map(function (s) { return plain(s.html); }).join(" ") + " " + t.section, tab: "todo", todo: t.id });
    });
    state.bundle.documents.forEach(function (d) {
      index.push({ kind: "Document", title: d.title, text: d.name + " " + d.group, tab: "docs", doc: d });
    });
    state.bundle.facts.forEach(function (f) {
      index.push({ kind: "Key number", title: f.label + ": " + f.value, text: f.note + " " + f.group, tab: "home", fact: "fact-" + f.label.replace(/\W+/g, "-") });
    });
    return index;
  }

  function setupSearch() {
    var index = null;
    $("searchBox").addEventListener("input", function () {
      index = index || buildIndex();
      var terms = this.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      var box = $("results");
      box.innerHTML = "";
      if (!terms.length) return;
      var hits = index.filter(function (e) {
        var hay = (e.title + " " + e.text).toLowerCase();
        return terms.every(function (t) { return hay.indexOf(t) >= 0; });
      });
      box.appendChild(el("p", "note", hits.length + " result" + (hits.length === 1 ? "" : "s")));
      hits.slice(0, 60).forEach(function (h) {
        var b = el("button", "result"); b.type = "button";
        b.appendChild(el("span", "result-kind", h.kind));
        b.appendChild(el("span", "result-title", h.title));
        var text = (h.text || "").replace(/\s+/g, " ").trim();
        var pos = text.toLowerCase().indexOf(terms[0]);
        if (text) b.appendChild(el("span", "result-snip", (pos > 60 ? "…" : "") + text.slice(Math.max(0, pos - 60), pos + 140) + "…"));
        b.addEventListener("click", function () {
          if (h.doc) { showTab("docs"); openDoc(h.doc, b); return; }
          if (h.qa) {
            if ($("qaList").hidden) $("listBtn").click();
            showTab("practice", $("qa-" + h.qa));
            return;
          }
          showTab(h.tab, h.target || (h.todo && $("todo-" + h.todo)) || (h.fact && $(h.fact)));
        });
        box.appendChild(b);
      });
    });
  }

  /* ---------- shell ---------- */

  function start(result) {
    state.key = result.key;
    state.bundle = result.bundle;
    state.ticks = load(TODO_KEY);
    state.rated = load(QA_KEY);
    $("gate").hidden = true;
    $("app").hidden = false;
    renderHome(result.bundle);
    renderGuide(result.bundle);
    renderTodos();
    renderMissing();
    setupPractice(result.bundle);
    renderDocs(result.bundle);
    setupSearch();
    $("footer").textContent = "Content updated " + new Date(result.bundle.generated).toLocaleString();
  }

  function lock() {
    forgetKey();
    window.location.reload();
  }

  document.querySelectorAll("#tabs button").forEach(function (b) {
    b.addEventListener("click", function () { showTab(b.dataset.tab); });
  });
  document.querySelectorAll("[data-goto]").forEach(function (b) {
    b.addEventListener("click", function () { showTab(b.dataset.goto); });
  });
  $("openOnly").addEventListener("change", renderTodos);
  $("resetTicks").addEventListener("click", function () {
    if (!confirm("Clear the ticks saved on this device and go back to the checklist file's state?")) return;
    state.ticks = {}; save(TODO_KEY, state.ticks); renderTodos(); renderMissing();
  });
  document.addEventListener("change", function (e) {
    if (e.target.classList && e.target.classList.contains("tickbox")) renderMissing();
  });
  $("lockBtn").addEventListener("click", lock);
  $("viewerClose").addEventListener("click", closeViewer);
  $("toTop").addEventListener("click", function () { window.scrollTo({ top: 0, behavior: "smooth" }); });
  window.addEventListener("scroll", function () { $("toTop").classList.toggle("show", window.scrollY > 600); });

  $("loginForm").addEventListener("submit", function (e) {
    e.preventDefault();
    var input = $("password"), button = e.target.querySelector("button");
    button.disabled = true;
    $("gateMessage").textContent = "Unlocking…";
    unlockWithPassword(input.value.trim(), $("remember").checked).then(function (result) {
      input.value = "";
      $("gateMessage").textContent = "";
      start(result);
    }).catch(function () {
      $("gateMessage").textContent = "That passphrase didn't work.";
      button.disabled = false;
    });
  });

  var saved = null;
  try { saved = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(REMEMBER_KEY); } catch (e) { /* ignore */ }
  if (saved) {
    importRawKey(saved).then(function (key) {
      return loadBundle(key).then(function (bundle) { start({ key: key, bundle: bundle }); });
    }).catch(forgetKey);
  }
})();
