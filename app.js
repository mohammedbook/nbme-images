(() => {
  const STORAGE_KEY = "nbme_images_state_v1";

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const blockLabel = $("blockLabel");
  const counterText = $("counterText");
  const labBtn = $("labBtn");
  const reviewBtn = $("reviewBtn");
  const contentEl = $("content");
  const cardWrap = $("cardWrap");
  const cardMeta = $("cardMeta");
  const repeatFrontBadge = $("repeatFrontBadge");
  const cardImgWrap = $("cardImgWrap");
  const cardImg = $("cardImg");
  const revealWrap = $("revealWrap");
  const revealBtn = $("revealBtn");
  const answerSection = $("answerSection");
  const answerLabel = $("answerLabel");
  const hideAnsBtn = $("hideAnsBtn");
  const headlineZone = $("headlineZone");
  const repeatInfo = $("repeatInfo");
  const notesZone = $("notesZone");

  const prevBtn = $("prevBtn");
  const nextBtn = $("nextBtn");
  const starBtn = $("starBtn");
  const starIcon = $("starIcon");
  const missedBtn = $("missedBtn");
  const doneBtn = $("doneBtn");
  const doneLabel = $("doneLabel");

  const hlBar = $("hlBar");
  const hlSwatches = hlBar ? Array.from(hlBar.querySelectorAll(".hl-swatch")) : [];
  const hlRemoveBtn = $("hlRemoveBtn");
  const hlCancelBtn = $("hlCancelBtn");

  const drawerBackdrop = $("drawerBackdrop");
  const drawer = $("drawer");
  const drawerClose = $("drawerClose");
  const backupToggleBtn = $("backupToggleBtn");
  const backupDrawerBar = $("backupDrawerBar");
  const drawerProgress = $("drawerProgress");
  const drawerFilters = $("drawerFilters");
  const repeatCountEl = $("repeatCount");
  const starCountEl = $("starCount");
  const missedCountEl = $("missedCount");
  const viewTabs = $("viewTabs");
  const pickerToggleBtn = $("pickerToggleBtn");
  const pickerToggleTitle = $("pickerToggleTitle");
  const pickerToggleMeta = $("pickerToggleMeta");
  const pickerPanel = $("pickerPanel");
  const blockTabs = $("blockTabs");
  const sysToolbar = $("sysToolbar");
  const systemModeBar = $("systemModeBar");
  const systemEraBar = $("systemEraBar");
  const itemGrid = $("itemGrid");
  const revealModeToggle = $("revealModeToggle");
  const shuffleModeToggle = $("shuffleModeToggle");
  const reshuffleBtn = $("reshuffleBtn");
  const exportBtn = $("exportBtn");
  const importBtn = $("importBtn");
  const importFile = $("importFile");

  const labBackdrop = $("labBackdrop");
  const labModal = $("labModal");
  const labClose = $("labClose");
  const labSearch = $("labSearch");
  const labTabs = $("labTabs");
  const labColTitle = $("labColTitle");
  const labBody = $("labBody");

  const lightbox = $("lightbox");
  const lightboxImg = $("lightboxImg");
  const lightboxClose = $("lightboxClose");
  const toastEl = $("toast");

  let blocks = [];
  let systems = [];
  let cards = [];
  let shuffledCards = [];
  let newCount = 155;
  let classicCount = 196;
  let repeatTotalCount = 0;
  let repeatGroupCount = 0;
  let labsData = [];
  let activeLabTab = "serum";

  let drawerView = "form";        // "form" | "system"
  let drawerPickerOpen = false;
  let drawerBackupOpen = false;
  let drawerBlock = 1;
  let drawerSystem = "renal";
  let drawerSystemMode = "split"; // "split" | "mixed" | "repeats"
  let drawerSystemEra = "all";    // "all" | "new" | "classic"
  let drawerFilter = "all";       // "all" | "repeats" | "starred" | "missed" | "system"
  let currentRevealedId = null;

  let pendingSelection = null;   // { zone, start, end }
  let activeMarkToRemove = null; // { zone, index }
  let selTimer = null;
  let scrollTimer = null;
  let toastTimer = null;

  // Bounded image preload cache so GC doesn't cancel inflight preloads
  const preloadCache = new Map();
  const MAX_PRELOAD_CACHE = 16;

  // Persistent state (isolated localStorage key)
  let state = {
    qnum: 1,
    scrollY: 0,
    revealMode: true,
    shuffle: false,
    shuffleSeed: 0,
    activeFilter: "all",
    activeSystem: "renal",
    systemMode: "split", // "split" | "mixed" | "repeats"
    systemEra: "all",    // "all" | "new" | "classic"
    reviewed: {},   // { [cid]: true }
    starred: {},    // { [cid]: true }
    missed: {},     // { [cid]: true }
    highlights: {}, // { [cid]: { headline: [[s,e,c],...], notes: [[s,e,c],...] } }
  };

  const VALID_COLORS = new Set(["y", "g", "b", "p"]);
  const VALID_FILTERS = new Set(["all", "repeats", "starred", "missed", "system"]);
  const VALID_SYSTEM_MODES = new Set(["split", "mixed", "repeats"]);
  const VALID_SYSTEM_ERAS = new Set(["all", "new", "classic"]);
  const VALID_SYSTEM_IDS = new Set([
    "neuro", "renal", "micro", "gi", "derm", "pulm",
    "cardio", "heme", "msk", "repro", "endo", "genpath",
  ]);
  const CID_RE = /^i([1-9]|[1-9][0-9]|[12][0-9]{2}|3[0-4][0-9]|35[01])$/;
  const IMG_PATH_RE = /^assets\/img\/[a-zA-Z0-9_.-]+\.(?:webp|png|jpe?g)$/;
  const MAX_BACKUP_BYTES = 512 * 1024;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function generateSeed() {
    return Math.floor(Math.random() * 0x7ffffffe) + 1;
  }

  // Deterministic PRNG (Mulberry32) for reproducible seeded shuffle
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rebuildShuffledOrder() {
    if (!cards.length) {
      shuffledCards = [];
      return;
    }
    if (!state.shuffleSeed) {
      state.shuffleSeed = generateSeed();
    }
    const copy = cards.slice();
    const rng = mulberry32(state.shuffleSeed);
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    shuffledCards = copy;
  }

  function sanitizeFlagMap(obj) {
    const out = {};
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return out;
    for (const [k, v] of Object.entries(obj)) {
      if (CID_RE.test(k) && v === true) out[k] = true;
    }
    return out;
  }

  function sanitizeState(raw) {
    const clean = {
      qnum: 1,
      scrollY: 0,
      revealMode: true,
      shuffle: false,
      shuffleSeed: 0,
      activeFilter: "all",
      activeSystem: "renal",
      systemMode: "split",
      systemEra: "all",
      reviewed: {},
      starred: {},
      missed: {},
      highlights: {},
    };
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return clean;

    const q = Number(raw.qnum);
    if (Number.isInteger(q) && q >= 1 && q <= 351) clean.qnum = q;
    const sy = Number(raw.scrollY);
    if (Number.isFinite(sy) && sy >= 0 && sy < 100000) clean.scrollY = Math.round(sy);
    if (typeof raw.revealMode === "boolean") clean.revealMode = raw.revealMode;
    if (typeof raw.shuffle === "boolean") clean.shuffle = raw.shuffle;
    const seed = Number(raw.shuffleSeed);
    if (Number.isInteger(seed) && seed >= 1 && seed <= 0x7fffffff) clean.shuffleSeed = seed;
    if (typeof raw.activeFilter === "string" && VALID_FILTERS.has(raw.activeFilter)) {
      clean.activeFilter = raw.activeFilter;
    }
    if (typeof raw.activeSystem === "string" && VALID_SYSTEM_IDS.has(raw.activeSystem)) {
      clean.activeSystem = raw.activeSystem;
    }
    if (typeof raw.systemMode === "string" && VALID_SYSTEM_MODES.has(raw.systemMode)) {
      clean.systemMode = raw.systemMode;
    }
    if (typeof raw.systemEra === "string" && VALID_SYSTEM_ERAS.has(raw.systemEra)) {
      clean.systemEra = raw.systemEra;
    }

    clean.reviewed = sanitizeFlagMap(raw.reviewed);
    clean.starred = sanitizeFlagMap(raw.starred);
    clean.missed = sanitizeFlagMap(raw.missed);

    if (raw.highlights && typeof raw.highlights === "object" && !Array.isArray(raw.highlights)) {
      for (const [k, v] of Object.entries(raw.highlights)) {
        if (!CID_RE.test(k) || !v || typeof v !== "object" || Array.isArray(v)) continue;
        const headline = normalizeRanges(Array.isArray(v.headline) ? v.headline.slice(0, 200) : []);
        const notes = normalizeRanges(Array.isArray(v.notes) ? v.notes.slice(0, 200) : []);
        if (headline.length || notes.length) {
          clean.highlights[k] = { headline, notes };
        }
      }
    }
    return clean;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      state = sanitizeState(JSON.parse(raw));
    } catch (_) {}
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      showToast("Storage full — export backup");
    }
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 2000);
  }

  function getBlock(blockId) {
    return blocks.find((b) => b.id === blockId) || blocks[0];
  }

  function getSystem(sysId) {
    return systems.find((s) => s.id === sysId) || systems[0];
  }

  function getCurrentCard() {
    return cards.find((c) => c.qnum === state.qnum) || cards[0];
  }

  function getOrderedBase() {
    if (state.shuffle) {
      if (shuffledCards.length !== cards.length) rebuildShuffledOrder();
      return shuffledCards;
    }
    return cards;
  }

  function isRepeatCard(card) {
    return Boolean(card && Number(card.repeatCount) > 1);
  }

  function getSortedRepeats(list) {
    return list
      .filter(isRepeatCard)
      .slice()
      .sort((a, b) => {
        if ((b.repeatCount || 0) !== (a.repeatCount || 0)) {
          return (b.repeatCount || 0) - (a.repeatCount || 0);
        }
        const ga = String(a.repeatGroup || "");
        const gb = String(b.repeatGroup || "");
        if (ga !== gb) return ga.localeCompare(gb);
        if (a.era !== b.era) return a.era === "new" ? -1 : 1;
        return a.qnum - b.qnum;
      });
  }

  function getSystemCards(baseList, sysId, mode, era = "all") {
    let sysCards = baseList.filter((c) => c.system === sysId);
    if (era === "new" || era === "classic") {
      sysCards = sysCards.filter((c) => c.era === era);
    }
    if (mode === "repeats") {
      return state.shuffle ? sysCards.filter(isRepeatCard) : getSortedRepeats(sysCards);
    }
    if (mode === "split" && !state.shuffle) {
      const reps = getSortedRepeats(sysCards);
      const nonReps = sysCards.filter((c) => !isRepeatCard(c));
      const newOthers = nonReps.filter((c) => c.era === "new");
      const oldOthers = nonReps.filter((c) => c.era === "classic");
      return reps.concat(newOthers, oldOthers);
    }
    return sysCards;
  }

  function getActiveQueue() {
    const base = getOrderedBase();
    if (state.activeFilter === "system") {
      return getSystemCards(base, state.activeSystem, state.systemMode, state.systemEra);
    }
    if (state.activeFilter === "repeats") {
      return state.shuffle ? base.filter(isRepeatCard) : getSortedRepeats(base);
    }
    if (state.activeFilter === "starred") {
      return base.filter((item) => Boolean(state.starred[item.id]));
    }
    if (state.activeFilter === "missed") {
      return base.filter((item) => Boolean(state.missed[item.id]));
    }
    return base;
  }

  function getAdjacentTargets(card) {
    const base = getOrderedBase();
    const queue = getActiveQueue();
    const pos = queue.findIndex((item) => item.id === card.id);
    if (pos >= 0) {
      return {
        prev: pos > 0 ? queue[pos - 1] : null,
        next: pos < queue.length - 1 ? queue[pos + 1] : null,
        queue,
        pos,
      };
    }

    // Current card was just removed from active filter (e.g. unstarred while in Starred view)
    const curBaseIdx = base.findIndex((item) => item.id === card.id);
    let prev = null;
    let next = null;
    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      const idx = base.findIndex((x) => x.id === item.id);
      if (idx < curBaseIdx) {
        prev = item;
      } else if (idx > curBaseIdx && !next) {
        next = item;
      }
    }
    return { prev, next, queue, pos: -1 };
  }

  function preloadUpcomingImages(queue, pos) {
    if (!queue || !queue.length || pos < 0) return;
    const targets = [queue[pos + 1], queue[pos + 2]];
    for (const item of targets) {
      if (!item || !item.image || !IMG_PATH_RE.test(item.image)) continue;
      if (preloadCache.has(item.image)) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = item.image;
      preloadCache.set(item.image, img);
      if (preloadCache.size > MAX_PRELOAD_CACHE) {
        const oldestKey = preloadCache.keys().next().value;
        preloadCache.delete(oldestKey);
      }
    }
  }

  // ---------- Highlighting Engine (Text-Offset Anchored, 4 Colors) ----------
  function getZoneElement(zoneName) {
    return zoneName === "headline" ? headlineZone : notesZone;
  }

  function normalizeRanges(ranges) {
    if (!Array.isArray(ranges) || !ranges.length) return [];
    const cleaned = [];
    for (const r of ranges) {
      if (!Array.isArray(r) || r.length < 2) continue;
      const s = Math.max(0, Number(r[0]));
      const e = Number(r[1]);
      if (!(e > s)) continue;
      const c = VALID_COLORS.has(r[2]) ? r[2] : "y";
      cleaned.push([s, e, c]);
    }
    cleaned.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = [];
    for (const [s, e, c] of cleaned) {
      if (out.length && out[out.length - 1][2] === c && s <= out[out.length - 1][1]) {
        out[out.length - 1][1] = Math.max(out[out.length - 1][1], e);
      } else {
        out.push([s, e, c]);
      }
    }
    return out;
  }

  function addColoredRange(existing, ns, ne, nc) {
    const base = normalizeRanges(existing);
    const trimmed = [];
    for (const [s, e, c] of base) {
      if (e <= ns || s >= ne) {
        trimmed.push([s, e, c]);
      } else {
        if (s < ns) trimmed.push([s, ns, c]);
        if (e > ne) trimmed.push([ne, e, c]);
      }
    }
    trimmed.push([ns, ne, nc]);
    return normalizeRanges(trimmed);
  }

  function getTextOffsetInContainer(container, targetNode, targetOffset) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    let offset = 0;
    let node;
    while ((node = walker.nextNode())) {
      if (node === targetNode) {
        return offset + targetOffset;
      }
      offset += node.nodeValue.length;
    }
    if (container.contains(targetNode)) {
      const range = document.createRange();
      range.setStart(container, 0);
      range.setEnd(targetNode, targetOffset);
      return range.toString().length;
    }
    return -1;
  }

  function applyHighlightsToZone(zoneName, ranges) {
    const container = getZoneElement(zoneName);
    const merged = normalizeRanges(ranges || []);
    if (!merged.length || !container) return;

    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let pos = 0;
    let n;
    while ((n = walker.nextNode())) {
      const len = n.nodeValue.length;
      if (len > 0) {
        textNodes.push({ node: n, start: pos, end: pos + len });
        pos += len;
      }
    }

    for (let i = textNodes.length - 1; i >= 0; i--) {
      const tn = textNodes[i];
      const overlaps = [];
      for (let rIdx = 0; rIdx < merged.length; rIdx++) {
        const [rs, re, rc] = merged[rIdx];
        const s = Math.max(rs, tn.start);
        const e = Math.min(re, tn.end);
        if (e > s) {
          overlaps.push({
            localStart: s - tn.start,
            localEnd: e - tn.start,
            rangeIdx: rIdx,
            color: rc,
          });
        }
      }
      if (!overlaps.length) continue;

      const frag = document.createDocumentFragment();
      const text = tn.node.nodeValue;
      let cursor = 0;
      for (const ov of overlaps) {
        if (ov.localStart > cursor) {
          frag.appendChild(document.createTextNode(text.slice(cursor, ov.localStart)));
        }
        const mark = document.createElement("mark");
        mark.className = `hl hl-${ov.color}`;
        mark.dataset.zone = zoneName;
        mark.dataset.hlIdx = String(ov.rangeIdx);
        mark.dataset.hlColor = ov.color;
        mark.textContent = text.slice(ov.localStart, ov.localEnd);
        frag.appendChild(mark);
        cursor = ov.localEnd;
      }
      if (cursor < text.length) {
        frag.appendChild(document.createTextNode(text.slice(cursor)));
      }
      tn.node.parentNode.replaceChild(frag, tn.node);
    }
  }

  function hideHlBar() {
    hlBar.classList.add("hidden");
    hlRemoveBtn.classList.add("hidden");
    hlSwatches.forEach((b) => b.classList.remove("active"));
    pendingSelection = null;
    activeMarkToRemove = null;
    document.querySelectorAll("mark.hl.hl-focus").forEach((m) => m.classList.remove("hl-focus"));
  }

  function checkSelection() {
    if (answerSection.classList.contains("hidden")) {
      if (!activeMarkToRemove) hideHlBar();
      return;
    }
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      if (!activeMarkToRemove) hideHlBar();
      return;
    }
    const text = sel.toString();
    if (!text || !text.trim()) {
      if (!activeMarkToRemove) hideHlBar();
      return;
    }

    const range = sel.getRangeAt(0);
    let zoneEl = null;
    for (const candidate of [headlineZone, notesZone]) {
      if (!candidate.classList.contains("hidden") && candidate.contains(range.startContainer) && candidate.contains(range.endContainer)) {
        zoneEl = candidate;
        break;
      }
    }
    if (!zoneEl) {
      if (!activeMarkToRemove) hideHlBar();
      return;
    }

    const start = getTextOffsetInContainer(zoneEl, range.startContainer, range.startOffset);
    const end = getTextOffsetInContainer(zoneEl, range.endContainer, range.endOffset);
    if (start < 0 || end <= start) return;

    activeMarkToRemove = null;
    document.querySelectorAll("mark.hl.hl-focus").forEach((m) => m.classList.remove("hl-focus"));
    pendingSelection = { zone: zoneEl.dataset.hlZone, start, end };
    hlSwatches.forEach((b) => b.classList.remove("active"));
    hlRemoveBtn.classList.add("hidden");
    hlBar.classList.remove("hidden");
  }

  function applyHighlightColor(color) {
    const card = getCurrentCard();
    if (!card) return;

    if (activeMarkToRemove) {
      const { zone, index } = activeMarkToRemove;
      const chl = state.highlights[card.id];
      if (chl && Array.isArray(chl[zone])) {
        const list = normalizeRanges(chl[zone]);
        if (list[index]) {
          list[index][2] = color;
          chl[zone] = normalizeRanges(list);
          saveState();
        }
      }
      hideHlBar();
      renderAnswerZonesOnly(card);
      return;
    }

    if (!pendingSelection) return;
    const { zone, start, end } = pendingSelection;
    if (!state.highlights[card.id]) {
      state.highlights[card.id] = { headline: [], notes: [] };
    }
    state.highlights[card.id][zone] = addColoredRange(state.highlights[card.id][zone] || [], start, end, color);
    saveState();

    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();
    hideHlBar();
    renderAnswerZonesOnly(card);
  }

  function removeActiveHighlight() {
    const card = getCurrentCard();
    if (!card || !activeMarkToRemove) return;
    const { zone, index } = activeMarkToRemove;
    const chl = state.highlights[card.id];
    if (chl && Array.isArray(chl[zone])) {
      const list = normalizeRanges(chl[zone]);
      list.splice(index, 1);
      chl[zone] = list;
      if (!chl.headline?.length && !chl.notes?.length) {
        delete state.highlights[card.id];
      }
      saveState();
    }
    hideHlBar();
    renderAnswerZonesOnly(card);
  }

  // ---------- Safe Notes Formatting ----------
  function formatNoteLine(rawLine) {
    const line = String(rawLine || "");
    const leadMatch = line.match(/^((?:Ans|Answer|Dx|Clue|Other options|Note|Pearl|Pearls|MOA|Mechanism|Q|A)\s*(?::|[\-–](?=\s)))(\s*)(.*)$/i);
    if (leadMatch) {
      return `<strong class="note-lead">${escapeHtml(leadMatch[1])}</strong>${escapeHtml(leadMatch[2])}${escapeHtml(leadMatch[3])}`;
    }
    return escapeHtml(line);
  }

  function buildNotesHtml(notes) {
    if (!Array.isArray(notes) || !notes.length) return "";
    const parts = [];
    let bullets = [];

    const flushBullets = () => {
      if (!bullets.length) return;
      parts.push(`<ul class="notes-list">${bullets.map((b) => `<li>${formatNoteLine(b)}</li>`).join("")}</ul>`);
      bullets = [];
    };

    for (const raw of notes) {
      const text = String(raw || "").trim();
      if (!text) continue;

      const nbmeMatch = text.match(/^NBME\s+Explanation\s*:\s*(.*)$/i);
      if (nbmeMatch && nbmeMatch[1].trim()) {
        flushBullets();
        parts.push(
          `<div class="nbme-callout"><div class="nbme-callout-head">NBME Explanation</div><p class="nbme-callout-body">${escapeHtml(nbmeMatch[1].trim())}</p></div>`
        );
        continue;
      }

      if (/^[-•*]\s+/.test(text)) {
        bullets.push(text.replace(/^[-•*]\s+/, "").trim());
        continue;
      }

      flushBullets();
      parts.push(`<p class="note-para">${formatNoteLine(text)}</p>`);
    }

    flushBullets();
    return parts.join("");
  }

  function renderAnswerZonesOnly(card) {
    const prevScroll = contentEl.scrollTop;
    headlineZone.innerHTML = `<p class="headline-text">${escapeHtml(card.headline || "")}</p>`;

    const notesHtml = buildNotesHtml(card.notes);
    if (notesHtml) {
      notesZone.innerHTML = notesHtml;
      notesZone.classList.remove("hidden");
    } else {
      notesZone.innerHTML = "";
      notesZone.classList.add("hidden");
    }

    const chl = state.highlights[card.id];
    if (chl) {
      if (chl.headline && chl.headline.length) applyHighlightsToZone("headline", chl.headline);
      if (notesHtml && chl.notes && chl.notes.length) applyHighlightsToZone("notes", chl.notes);
    }

    contentEl.scrollTop = prevScroll;
  }

  function isRevealed(card) {
    return !state.revealMode || currentRevealedId === card.id;
  }

  function revealCurrentAnswer() {
    const card = getCurrentCard();
    if (!card) return;
    currentRevealedId = card.id;
    state.scrollY = Math.round(contentEl.scrollTop);
    renderCard(true);
  }

  function hideCurrentAnswer() {
    const card = getCurrentCard();
    if (!card) return;
    currentRevealedId = null;
    state.scrollY = 0;
    renderCard(false);
  }

  function renderRepeatInfo(card) {
    if (!repeatInfo) return;
    if (!isRepeatCard(card) || !Array.isArray(card.repeatAlsoIn) || !card.repeatAlsoIn.length) {
      repeatInfo.innerHTML = "";
      repeatInfo.classList.add("hidden");
      return;
    }
    const othersHtml = card.repeatAlsoIn
      .map(
        (o) =>
          `<button class="repeat-chip" type="button" data-jump-qnum="${Number(o.qnum)}">NBME ${escapeHtml(o.nbme)} #${escapeHtml(o.blockQnum)}</button>`
      )
      .join("");
    repeatInfo.innerHTML =
      `<div class="repeat-info-head">&#8635; Repeated image &middot; Seen ${Number(card.repeatCount)}&times; across NBMEs</div>` +
      `<div class="repeat-chips">${othersHtml}</div>`;
    repeatInfo.classList.remove("hidden");
    repeatInfo.querySelectorAll(".repeat-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        const targetQ = Number(chip.dataset.jumpQnum);
        if (targetQ >= 1 && targetQ <= cards.length) {
          navigateTo(targetQ, false);
        }
      });
    });
  }

  function formatCardMeta(card, blk, nav, blindShuffle) {
    if (blindShuffle) {
      const idxText = nav.pos >= 0 ? `${nav.pos + 1} of ${nav.queue.length}` : `of ${nav.queue.length}`;
      if (state.activeFilter === "system") {
        return `SHUFFLED · SYSTEM · Card ${idxText} · Hidden until reveal`;
      }
      if (state.activeFilter === "repeats") {
        return `SHUFFLED · \u21bb REPEATS · Card ${idxText}`;
      }
      if (state.activeFilter === "starred") {
        return `SHUFFLED · ★ STARRED · Card ${idxText}`;
      }
      if (state.activeFilter === "missed") {
        return `SHUFFLED · MISSED · Card ${idxText}`;
      }
      return `SHUFFLED DECK · Card ${idxText} · Form hidden until reveal`;
    }
    if (state.activeFilter === "system") {
      const sys = getSystem(state.activeSystem);
      const eraLbl =
        state.systemEra === "new"
          ? "NEW 25\u201330"
          : state.systemEra === "classic"
          ? "OLD 1\u201324"
          : "";
      const modeLbl =
        state.systemMode === "repeats"
          ? "REPEATS ONLY"
          : state.systemMode === "split"
          ? "REPEATS FIRST"
          : "MIXED";
      const formShort = blk ? blk.short : `NBME ${card.nbme}`;
      return `${(sys ? sys.short : "SYSTEM").toUpperCase()}${eraLbl ? ` · ${eraLbl}` : ""} · ${modeLbl} · ${formShort} #${card.blockQnum}`;
    }
    if (state.activeFilter === "repeats") {
      const eraText = card.era === "new" ? "NEW" : "CLASSIC";
      const formShort = blk ? blk.short : `NBME ${card.nbme}`;
      return `MOST-REPEATED FIRST · ${eraText} ${formShort} #${card.blockQnum}`;
    }
    const eraText = card.era === "new" ? "NEW NBME 25\u201330" : "CLASSIC NBME 1\u201324";
    const formShort = blk ? blk.short : `NBME ${card.nbme}`;
    const formCount = blk ? blk.count : 0;
    return `${eraText} · ${formShort} · Image ${card.blockQnum} of ${formCount} (#${card.qnum} / ${cards.length})`;
  }

  function renderCard(restoreScroll = false) {
    const card = getCurrentCard();
    if (!card) return;

    hideHlBar();

    const blk = getBlock(card.block);
    let nav = getAdjacentTargets(card);
    if (state.activeFilter !== "all" && nav.queue.length === 0) {
      state.activeFilter = "all";
      saveState();
      nav = getAdjacentTargets(card);
    }

    const revealed = isRevealed(card);
    const blindShuffle = Boolean(state.shuffle && !revealed);

    // Top bar
    if (state.activeFilter === "all") {
      if (state.shuffle) {
        blockLabel.textContent = "Shuffled";
        counterText.textContent = nav.pos >= 0 ? `${nav.pos + 1} of ${nav.queue.length}` : `${card.qnum} of ${cards.length}`;
      } else {
        blockLabel.textContent = blk ? blk.short : `NBME ${card.nbme}`;
        counterText.textContent = `${card.blockQnum} of ${blk ? blk.count : cards.length}`;
      }
    } else if (state.activeFilter === "system") {
      const sys = getSystem(state.activeSystem);
      const sysLabel = blindShuffle
        ? "Shuffled"
        : `${sys ? sys.short : "System"}${state.systemMode === "repeats" ? " \u21bb" : ""}`;
      blockLabel.textContent = sysLabel;
      counterText.textContent = nav.pos >= 0 ? `${nav.pos + 1}/${nav.queue.length}` : `0/${nav.queue.length}`;
    } else {
      const prefix =
        state.activeFilter === "repeats"
          ? "\u21bb"
          : state.activeFilter === "missed"
          ? "Missed"
          : "\u2605 Starred";
      blockLabel.textContent = nav.pos >= 0 ? `${prefix} ${nav.pos + 1}/${nav.queue.length}` : prefix;
      counterText.textContent = blindShuffle ? "Shuffled" : `N${card.nbme} #${card.blockQnum}`;
    }

    // Spoiler-free meta line & corner repeat badge on image frame
    cardMeta.textContent = formatCardMeta(card, blk, nav, blindShuffle);
    if (repeatFrontBadge) {
      if (isRepeatCard(card)) {
        repeatFrontBadge.textContent = `\u21bb ${card.repeatCount}\u00d7`;
        repeatFrontBadge.classList.remove("hidden");
      } else {
        repeatFrontBadge.classList.add("hidden");
      }
    }
    cardMeta.textContent = formatCardMeta(card, blk, nav, blindShuffle);

    // Clinical image
    if (card.image && IMG_PATH_RE.test(card.image)) {
      if (cardImg.getAttribute("src") !== card.image) {
        cardImg.src = card.image;
      }
    }
    cardImg.alt = revealed
      ? `NBME ${card.nbme} image ${card.blockQnum}: ${card.headline}`
      : `NBME clinical image ${card.qnum}`;

    // Preload next 2 images in queue
    preloadUpcomingImages(nav.queue, nav.pos);

    // Tap-to-Reveal & Answer Back
    if (revealed) {
      revealWrap.classList.add("hidden");
      answerSection.classList.remove("hidden");
      answerLabel.textContent = state.shuffle && blk ? `Answer · ${blk.short} #${card.blockQnum}` : "Answer";
      hideAnsBtn.classList.toggle("hidden", !state.revealMode);
      renderAnswerZonesOnly(card);
      renderRepeatInfo(card);
    } else {
      revealWrap.classList.remove("hidden");
      answerSection.classList.add("hidden");
      headlineZone.innerHTML = "";
      notesZone.innerHTML = "";
      notesZone.classList.add("hidden");
      if (repeatInfo) {
        repeatInfo.innerHTML = "";
        repeatInfo.classList.add("hidden");
      }
    }

    // Bottom navigation & Star / Missed / Done toggles
    prevBtn.disabled = !nav.prev;
    nextBtn.disabled = !nav.next;
    if (state.activeFilter === "all" && !state.shuffle) {
      nextBtn.textContent = nav.next && nav.next.block !== card.block ? "Form \u2192" : "Next";
      prevBtn.textContent = nav.prev && nav.prev.block !== card.block ? "\u2190 Form" : "Prev";
    } else {
      nextBtn.textContent = "Next";
      prevBtn.textContent = "Prev";
    }

    const isStarred = Boolean(state.starred[card.id]);
    starBtn.classList.toggle("is-starred", isStarred);
    starBtn.setAttribute("aria-pressed", String(isStarred));
    starIcon.textContent = isStarred ? "\u2605" : "\u2606";

    const isMissed = Boolean(state.missed[card.id]);
    missedBtn.classList.toggle("is-missed", isMissed);
    missedBtn.setAttribute("aria-pressed", String(isMissed));

    const isDone = Boolean(state.reviewed[card.id]);
    doneBtn.classList.toggle("is-done", isDone);
    doneBtn.setAttribute("aria-pressed", String(isDone));
    doneLabel.textContent = "Done";

    if (restoreScroll) {
      requestAnimationFrame(() => {
        contentEl.scrollTop = state.scrollY || 0;
      });
    } else {
      contentEl.scrollTop = 0;
      state.scrollY = 0;
      saveState();
    }
  }

  function navigateTo(qnum, autoMarkCurrent = false) {
    if (autoMarkCurrent) {
      const cur = getCurrentCard();
      if (cur) state.reviewed[cur.id] = true;
    }
    state.qnum = qnum;
    state.scrollY = 0;
    currentRevealedId = null;
    saveState();
    renderCard(false);
  }

  function stepCard(delta) {
    const cur = getCurrentCard();
    if (!cur) return;
    const nav = getAdjacentTargets(cur);
    const target = delta > 0 ? nav.next : nav.prev;
    if (!target) return;
    if (delta > 0) {
      state.reviewed[cur.id] = true;
    }
    state.qnum = target.qnum;
    state.scrollY = 0;
    currentRevealedId = null;
    saveState();
    renderCard(false);
  }

  function toggleRepeatsFilter() {
    if (!repeatTotalCount) return;
    if (state.activeFilter === "repeats") {
      state.activeFilter = "all";
      state.scrollY = Math.round(contentEl.scrollTop);
      saveState();
      renderCard(true);
      showToast("Showing all 351 images");
    } else {
      state.activeFilter = "repeats";
      const queue = getActiveQueue();
      const cur = getCurrentCard();
      if (queue.length && (!cur || !isRepeatCard(cur))) {
        state.qnum = queue[0].qnum;
      }
      currentRevealedId = null;
      state.scrollY = 0;
      saveState();
      renderCard(false);
      showToast(`Repeats ON \u00b7 ${queue.length} cards`);
    }
  }

  function toggleStar() {
    const card = getCurrentCard();
    if (!card) return;
    const prevY = contentEl.scrollTop;
    if (state.starred[card.id]) {
      delete state.starred[card.id];
    } else {
      state.starred[card.id] = true;
    }
    state.scrollY = Math.round(prevY);
    saveState();
    renderCard(true);
  }

  function toggleMissed() {
    const card = getCurrentCard();
    if (!card) return;
    const prevY = contentEl.scrollTop;
    if (state.missed[card.id]) {
      delete state.missed[card.id];
    } else {
      state.missed[card.id] = true;
    }
    state.scrollY = Math.round(prevY);
    saveState();
    renderCard(true);
  }

  function toggleDone() {
    const card = getCurrentCard();
    if (!card) return;
    const prevY = contentEl.scrollTop;
    if (state.reviewed[card.id]) {
      delete state.reviewed[card.id];
    } else {
      state.reviewed[card.id] = true;
    }
    state.scrollY = Math.round(prevY);
    saveState();
    renderCard(true);
  }

  // ---------- Drawer (Item Review & Collapsible Form / System Picker) ----------
  function openDrawer() {
    const cur = getCurrentCard();
    drawerPickerOpen = false;
    drawerBackupOpen = false;
    if (state.activeFilter === "system") {
      drawerView = "system";
      drawerSystem = state.activeSystem || (cur && cur.system) || "renal";
      drawerSystemMode = state.systemMode || "split";
      drawerSystemEra = state.systemEra || "all";
      drawerFilter = "all";
    } else {
      drawerView = "form";
      if (cur) {
        drawerBlock = cur.block || 1;
        drawerSystem = cur.system || state.activeSystem || "renal";
      }
      drawerSystemMode = state.systemMode || "split";
      drawerSystemEra = state.systemEra || "all";
      drawerFilter = state.activeFilter || "all";
    }
    revealModeToggle.checked = state.revealMode;
    shuffleModeToggle.checked = state.shuffle;
    reshuffleBtn.classList.toggle("hidden", !state.shuffle);
    renderDrawer();
    drawerBackdrop.classList.remove("hidden");
    drawer.classList.remove("hidden");
  }

  function closeDrawer() {
    drawerBackdrop.classList.add("hidden");
    drawer.classList.add("hidden");
  }

  function renderGridCell(c, showFormLabel, hideRepPip) {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "grid-item";
    if (state.missed[c.id]) {
      cell.classList.add("is-wrong-ans");
    } else if (state.reviewed[c.id]) {
      cell.classList.add("is-done");
    }
    if (c.qnum === state.qnum) cell.classList.add("is-current");

    const chl = state.highlights[c.id];
    const hasHl = chl && ((chl.headline && chl.headline.length) || (chl.notes && chl.notes.length));
    const isStarred = Boolean(state.starred[c.id]);
    const isRep = isRepeatCard(c);
    const label = showFormLabel ? `N${c.nbme} #${c.blockQnum}` : String(c.blockQnum);
    const repPip =
      isRep && !hideRepPip
        ? `<span class="rep-pip" aria-label="Repeated ${c.repeatCount} times">\u21bb</span>` +
          (c.repeatCount >= 3 ? `<span class="rep-cnt-pip">${c.repeatCount}\u00d7</span>` : "")
        : "";
    cell.innerHTML =
      `${isStarred ? '<span class="star-pip" aria-hidden="true">&#9733;</span>' : ""}` +
      `${escapeHtml(label)}` +
      `${hasHl ? '<span class="hl-pip" aria-hidden="true"></span>' : ""}` +
      repPip;
    return cell;
  }

  function renderDrawer() {
    const totalDone = Object.values(state.reviewed).filter(Boolean).length;
    const totalStarred = Object.values(state.starred).filter(Boolean).length;
    const totalMissed = Object.values(state.missed).filter(Boolean).length;
    drawerProgress.textContent = `${totalDone}/${cards.length} done · ${totalStarred} \u2605 · ${totalMissed} missed`;
    if (repeatCountEl) repeatCountEl.textContent = String(repeatTotalCount);
    starCountEl.textContent = String(totalStarred);
    missedCountEl.textContent = String(totalMissed);

    if (backupDrawerBar && backupToggleBtn) {
      backupDrawerBar.classList.toggle("hidden", !drawerBackupOpen);
      backupToggleBtn.classList.toggle("active", drawerBackupOpen);
      backupToggleBtn.setAttribute("aria-expanded", String(drawerBackupOpen));
    }

    drawerFilters.querySelectorAll(".filter-pill").forEach((pill) => {
      pill.classList.toggle("active", pill.dataset.filter === drawerFilter);
    });

    const showTopFiltered = drawerFilter !== "all";
    const showSystemView = !showTopFiltered && drawerView === "system";

    viewTabs?.classList.toggle("hidden", showTopFiltered);
    pickerToggleBtn?.classList.toggle("hidden", showTopFiltered);
    pickerPanel?.classList.toggle("hidden", showTopFiltered || !drawerPickerOpen);
    sysToolbar?.classList.toggle("hidden", !showSystemView);
    itemGrid.classList.toggle("is-filtered", showTopFiltered || showSystemView);

    if (!showTopFiltered) {
      viewTabs?.querySelectorAll(".view-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.view === drawerView);
      });
      pickerToggleBtn?.classList.toggle("is-open", drawerPickerOpen);
      pickerToggleBtn?.setAttribute("aria-expanded", String(drawerPickerOpen));

      if (showSystemView) {
        if (!systems.some((s) => s.id === drawerSystem) && systems.length) {
          drawerSystem = systems[0].id;
        }
        const activeSys = getSystem(drawerSystem);
        if (activeSys) {
          let sCards = cards.filter((c) => c.system === activeSys.id);
          if (drawerSystemEra === "new" || drawerSystemEra === "classic") {
            sCards = sCards.filter((c) => c.era === drawerSystemEra);
          }
          const sDone = sCards.filter((c) => state.reviewed[c.id]).length;
          const sReps = sCards.filter(isRepeatCard).length;
          pickerToggleTitle.textContent = activeSys.name;
          pickerToggleMeta.innerHTML = `${sDone}/${sCards.length}${sReps > 0 ? ` · <span class="bt-rep">\u21bb${sReps}</span>` : ""}`;
        }

        if (drawerPickerOpen) {
          blockTabs.innerHTML = "";
          for (const sys of systems) {
            let sCards = cards.filter((c) => c.system === sys.id);
            if (drawerSystemEra === "new" || drawerSystemEra === "classic") {
              sCards = sCards.filter((c) => c.era === drawerSystemEra);
            }
            const sDone = sCards.filter((c) => state.reviewed[c.id]).length;
            const sRepCount = sCards.filter(isRepeatCard).length;
            const isComplete = sCards.length > 0 && sDone === sCards.length;
            const tab = document.createElement("button");
            tab.type = "button";
            tab.className = `block-tab${sys.id === drawerSystem ? " active" : ""}${isComplete ? " is-complete" : ""}`;
            const repMeta = sRepCount > 0 ? ` · <span class="bt-rep">\u21bb${sRepCount}</span>` : "";
            tab.innerHTML = `<span class="bt-name">${escapeHtml(sys.short)}</span><span class="bt-meta">${sDone}/${sCards.length}${repMeta}</span>`;
            tab.addEventListener("click", () => {
              drawerSystem = sys.id;
              drawerPickerOpen = false;
              renderDrawer();
            });
            blockTabs.appendChild(tab);
          }
        }

        systemModeBar?.querySelectorAll(".seg-btn").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.sysMode === drawerSystemMode);
        });
        systemEraBar?.querySelectorAll(".seg-btn").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.sysEra === drawerSystemEra);
        });
      } else {
        if (!blocks.some((b) => b.id === drawerBlock) && blocks.length) {
          drawerBlock = blocks[0].id;
        }
        const activeBlk = getBlock(drawerBlock);
        if (activeBlk) {
          const activeDone = cards.filter((c) => c.block === activeBlk.id && state.reviewed[c.id]).length;
          pickerToggleTitle.textContent = activeBlk.name;
          pickerToggleMeta.textContent = `${activeDone}/${activeBlk.count}`;
        }

        if (drawerPickerOpen) {
          blockTabs.innerHTML = "";
          const groups = [
            { label: `New NBME 25\u201330 (${newCount})`, items: blocks.filter((b) => b.era === "new") },
            { label: `Old NBME 1\u201324 (${classicCount})`, items: blocks.filter((b) => b.era === "classic") },
          ];
          for (const grp of groups) {
            const h = document.createElement("div");
            h.className = "picker-subhead";
            h.textContent = grp.label;
            blockTabs.appendChild(h);
            for (const blk of grp.items) {
              const bCards = cards.filter((c) => c.block === blk.id);
              const bDone = bCards.filter((c) => state.reviewed[c.id]).length;
              const isComplete = bCards.length > 0 && bDone === bCards.length;
              const tab = document.createElement("button");
              tab.type = "button";
              tab.className = `block-tab${blk.id === drawerBlock ? " active" : ""}${isComplete ? " is-complete" : ""}`;
              tab.innerHTML = `<span class="bt-name">${escapeHtml(blk.short)}</span><span class="bt-meta">${bDone}/${bCards.length}</span>`;
              tab.addEventListener("click", () => {
                drawerBlock = blk.id;
                drawerPickerOpen = false;
                renderDrawer();
              });
              blockTabs.appendChild(tab);
            }
          }
        }
      }
    }

    itemGrid.innerHTML = "";

    // By System view (Split / Mixed / Repeats Only + All / New 25-30 / Old 1-24)
    if (showSystemView) {
      let sysAll = cards.filter((c) => c.system === drawerSystem);
      if (drawerSystemEra === "new" || drawerSystemEra === "classic") {
        sysAll = sysAll.filter((c) => c.era === drawerSystemEra);
      }
      const sysReps = getSortedRepeats(sysAll);
      const sysNonReps = sysAll.filter((c) => !isRepeatCard(c));
      const sysNewOthers = sysNonReps.filter((c) => c.era === "new");
      const sysOldOthers = sysNonReps.filter((c) => c.era === "classic");

      const bindSystemCell = (cell, cardObj) => {
        cell.addEventListener("click", () => {
          state.activeFilter = "system";
          state.activeSystem = drawerSystem;
          state.systemMode = drawerSystemMode;
          state.systemEra = drawerSystemEra;
          navigateTo(cardObj.qnum, false);
          closeDrawer();
        });
        itemGrid.appendChild(cell);
      };

      if (drawerSystemMode === "repeats") {
        if (!sysReps.length) {
          itemGrid.innerHTML = `<div class="grid-empty">No repeated images in this view. Try All Eras or Split/Mixed.</div>`;
          return;
        }
        for (const c of sysReps) {
          bindSystemCell(renderGridCell(c, true, false), c);
        }
        return;
      }

      if (drawerSystemMode === "split") {
        if (!sysAll.length) {
          itemGrid.innerHTML = `<div class="grid-empty">No images in this system for the selected NBME era.</div>`;
          return;
        }
        if (sysReps.length) {
          const repHead = document.createElement("div");
          repHead.className = "grid-group-head";
          repHead.innerHTML = `<span class="ggh-name">\u21bb Repeated</span><span class="ggh-cnt">${sysReps.length}</span>`;
          itemGrid.appendChild(repHead);
          for (const c of sysReps) {
            bindSystemCell(renderGridCell(c, true, false), c);
          }
        }
        if (sysNewOthers.length) {
          const newHead = document.createElement("div");
          newHead.className = "grid-group-head is-new";
          newHead.innerHTML = `<span class="ggh-name">New NBME 25\u201330</span><span class="ggh-cnt">${sysNewOthers.length}</span>`;
          itemGrid.appendChild(newHead);
          for (const c of sysNewOthers) {
            bindSystemCell(renderGridCell(c, true, false), c);
          }
        }
        if (sysOldOthers.length) {
          const oldHead = document.createElement("div");
          oldHead.className = "grid-group-head is-old";
          oldHead.innerHTML = `<span class="ggh-name">Old NBME 1\u201324</span><span class="ggh-cnt">${sysOldOthers.length}</span>`;
          itemGrid.appendChild(oldHead);
          for (const c of sysOldOthers) {
            bindSystemCell(renderGridCell(c, true, false), c);
          }
        }
        return;
      }

      // Mixed mode (all matching cards together, repeats still show amber ↻ dot)
      if (!sysAll.length) {
        itemGrid.innerHTML = `<div class="grid-empty">No images in this system for the selected NBME era.</div>`;
        return;
      }
      for (const c of sysAll) {
        bindSystemCell(renderGridCell(c, true, false), c);
      }
      return;
    }

    const list =
      drawerFilter === "repeats"
        ? getSortedRepeats(cards)
        : showTopFiltered
        ? cards.filter((c) => (drawerFilter === "starred" ? state.starred[c.id] : state.missed[c.id]))
        : cards.filter((c) => c.block === drawerBlock);

    if (!list.length) {
      itemGrid.innerHTML = `<div class="grid-empty">${
        drawerFilter === "repeats"
          ? "No repeated images found."
          : drawerFilter === "starred"
          ? "No starred images yet."
          : "No missed images marked yet."
      }</div>`;
      return;
    }

    let lastGroup = null;
    let groupIdx = 0;
    for (const c of list) {
      if (drawerFilter === "repeats" && c.repeatGroup !== lastGroup) {
        lastGroup = c.repeatGroup;
        groupIdx += 1;
        const gHead = document.createElement("div");
        gHead.className = "grid-group-head";
        const gTitle = state.revealMode ? `Repeat #${groupIdx}` : c.repeatLabel || `Repeat #${groupIdx}`;
        gHead.innerHTML = `<span class="ggh-name">\u21bb ${escapeHtml(gTitle)}</span><span class="ggh-cnt">${Number(c.repeatCount)}\u00d7</span>`;
        itemGrid.appendChild(gHead);
      }

      const cell = renderGridCell(c, showTopFiltered, drawerFilter === "repeats");
      cell.addEventListener("click", () => {
        state.activeFilter = drawerFilter;
        navigateTo(c.qnum, false);
        closeDrawer();
      });
      itemGrid.appendChild(cell);
    }
  }

  // ---------- USMLE Lab Values Modal ----------
  async function ensureLabsLoaded() {
    if (labsData.length) return;
    try {
      const resp = await fetch("./data/labs.json");
      if (resp.ok) labsData = await resp.json();
    } catch (_) {}
  }

  async function openLabs() {
    closeDrawer();
    labBackdrop.classList.remove("hidden");
    labModal.classList.remove("hidden");
    await ensureLabsLoaded();
    renderLabTabs();
    renderLabs();
  }

  function closeLabs() {
    labBackdrop.classList.add("hidden");
    labModal.classList.add("hidden");
  }

  function renderLabTabs() {
    labTabs.innerHTML = "";
    for (const sec of labsData) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `lab-tab${sec.id === activeLabTab ? " active" : ""}`;
      btn.textContent = sec.tab;
      btn.addEventListener("click", () => {
        activeLabTab = sec.id;
        labSearch.value = "";
        renderLabTabs();
        renderLabs();
        labBody.scrollTop = 0;
      });
      labTabs.appendChild(btn);
    }
  }

  function renderLabEntryRow(item) {
    const refHtml = (item.ref || []).map((line) => `<span>${line}</span>`).join("");
    const siHtml = (item.si || []).map((line) => `<span>${line}</span>`).join("");
    const cls = `lab-entry${item.indent ? " no-sep" : ""}`;
    const nameCls = `lab-name${item.indent ? " indented" : ""}`;
    return `<div class="${cls}"><div class="${nameCls}">${item.name}</div><div class="lab-vals">${refHtml}</div><div class="lab-vals">${siHtml}</div></div>`;
  }

  function renderLabs() {
    if (!labsData.length) {
      labBody.innerHTML = `<div class="lab-empty">Loading lab values...</div>`;
      return;
    }

    const q = (labSearch.value || "").trim().toLowerCase();
    if (q) {
      labColTitle.textContent = "RESULTS";
      let html = "";
      let totalHits = 0;
      for (const sec of labsData) {
        let secHtml = "";
        for (const grp of sec.groups) {
          const matches = grp.items.filter((it) => {
            if (it.sub) return false;
            const hay = `${it.name} ${it.search || ""} ${grp.title} ${sec.tab}`.toLowerCase();
            return hay.includes(q);
          });
          if (matches.length) {
            totalHits += matches.length;
            secHtml += `<div class="lab-group-title">${sec.tab} &middot; ${grp.title}</div>`;
            secHtml += matches.map((it) => renderLabEntryRow({ ...it, indent: false })).join("");
          }
        }
        html += secHtml;
      }
      labBody.innerHTML = totalHits
        ? html
        : `<div class="lab-empty">No lab values matching "${escapeHtml(labSearch.value.trim())}"</div>`;
      return;
    }

    const sec = labsData.find((s) => s.id === activeLabTab) || labsData[0];
    if (!sec) return;
    labColTitle.textContent = sec.heading;
    let html = "";
    for (const grp of sec.groups) {
      html += `<div class="lab-group-title">${grp.title}</div>`;
      for (const it of grp.items) {
        if (it.sub) {
          html += `<div class="lab-sub">${it.sub}</div>`;
        } else {
          html += renderLabEntryRow(it);
        }
      }
    }
    labBody.innerHTML = html;
  }

  // ---------- Lightbox ----------
  function openLightbox(src, alt) {
    if (!src) return;
    lightboxImg.src = src;
    lightboxImg.alt = alt || "Zoomed clinical image";
    lightbox.classList.remove("hidden");
  }

  function closeLightbox() {
    lightbox.classList.add("hidden");
    lightboxImg.removeAttribute("src");
  }

  // ---------- Backup Export / Import ----------
  function exportBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nbme-images-progress-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Backup exported");
  }

  function importBackupFile(file) {
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      showToast("Backup file too large");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          throw new Error("Invalid");
        }
        state = sanitizeState(parsed);
        if (state.shuffle) rebuildShuffledOrder();
        currentRevealedId = null;
        saveState();
        revealModeToggle.checked = state.revealMode;
        shuffleModeToggle.checked = state.shuffle;
        reshuffleBtn.classList.toggle("hidden", !state.shuffle);
        renderCard(true);
        renderDrawer();
        showToast("Backup restored");
      } catch (_) {
        showToast("Invalid backup file");
      }
    };
    reader.readAsText(file);
  }

  // ---------- Event Wiring ----------
  labBtn?.addEventListener("click", openLabs);
  labClose?.addEventListener("click", closeLabs);
  labBackdrop?.addEventListener("click", closeLabs);
  labSearch?.addEventListener("input", renderLabs);

  reviewBtn?.addEventListener("click", openDrawer);
  drawerClose?.addEventListener("click", closeDrawer);
  drawerBackdrop?.addEventListener("click", closeDrawer);

  backupToggleBtn?.addEventListener("click", () => {
    drawerBackupOpen = !drawerBackupOpen;
    renderDrawer();
  });

  drawerFilters?.querySelectorAll(".filter-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      drawerFilter = pill.dataset.filter || "all";
      drawerPickerOpen = false;
      renderDrawer();
    });
  });

  viewTabs?.querySelectorAll(".view-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const v = tab.dataset.view === "system" ? "system" : "form";
      if (drawerView === v) return;
      drawerView = v;
      const cur = getCurrentCard();
      if (v === "system") {
        drawerSystem = state.activeSystem || (cur && cur.system) || "renal";
        drawerPickerOpen = true;
      } else {
        if (cur) drawerBlock = cur.block;
        drawerPickerOpen = false;
      }
      renderDrawer();
    });
  });

  pickerToggleBtn?.addEventListener("click", () => {
    drawerPickerOpen = !drawerPickerOpen;
    renderDrawer();
  });

  systemModeBar?.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.sysMode;
      if (!VALID_SYSTEM_MODES.has(mode)) return;
      drawerSystemMode = mode;
      if (state.activeFilter === "system" && state.activeSystem === drawerSystem) {
        state.systemMode = mode;
        const queue = getActiveQueue();
        const cur = getCurrentCard();
        if (queue.length && (!cur || !queue.some((c) => c.id === cur.id))) {
          state.qnum = queue[0].qnum;
          currentRevealedId = null;
        }
        saveState();
        renderCard(false);
      }
      renderDrawer();
    });
  });

  systemEraBar?.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const era = btn.dataset.sysEra;
      if (!VALID_SYSTEM_ERAS.has(era)) return;
      drawerSystemEra = era;
      if (state.activeFilter === "system" && state.activeSystem === drawerSystem) {
        state.systemEra = era;
        const queue = getActiveQueue();
        const cur = getCurrentCard();
        if (queue.length && (!cur || !queue.some((c) => c.id === cur.id))) {
          state.qnum = queue[0].qnum;
          currentRevealedId = null;
        }
        saveState();
        renderCard(false);
      }
      renderDrawer();
    });
  });

  cardImg?.addEventListener("click", () => {
    const src = cardImg.getAttribute("src");
    if (src) openLightbox(src, cardImg.alt);
  });

  revealBtn?.addEventListener("click", revealCurrentAnswer);
  hideAnsBtn?.addEventListener("click", hideCurrentAnswer);

  prevBtn?.addEventListener("click", () => stepCard(-1));
  nextBtn?.addEventListener("click", () => stepCard(1));
  starBtn?.addEventListener("click", toggleStar);
  missedBtn?.addEventListener("click", toggleMissed);
  doneBtn?.addEventListener("click", toggleDone);

  lightboxClose?.addEventListener("click", closeLightbox);
  lightbox?.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  // Highlight selection listeners
  document.addEventListener("selectionchange", () => {
    clearTimeout(selTimer);
    selTimer = setTimeout(checkSelection, 120);
  });
  document.addEventListener("pointerup", (e) => {
    if (e.target && e.target.closest && e.target.closest("#hlBar")) return;
    clearTimeout(selTimer);
    selTimer = setTimeout(checkSelection, 80);
  });

  contentEl.addEventListener("click", (e) => {
    const mark = e.target.closest("mark.hl");
    if (!mark) {
      if (activeMarkToRemove) hideHlBar();
      return;
    }
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;

    const zone = mark.dataset.zone;
    const idx = Number(mark.dataset.hlIdx);
    const curColor = mark.dataset.hlColor || "y";
    document.querySelectorAll("mark.hl.hl-focus").forEach((m) => m.classList.remove("hl-focus"));
    document.querySelectorAll(`mark.hl[data-zone="${zone}"][data-hl-idx="${idx}"]`).forEach((m) =>
      m.classList.add("hl-focus")
    );
    pendingSelection = null;
    activeMarkToRemove = { zone, index: idx };
    hlSwatches.forEach((b) => b.classList.toggle("active", b.dataset.color === curColor));
    hlRemoveBtn.classList.remove("hidden");
    hlBar.classList.remove("hidden");
  });

  hlBar.addEventListener("pointerdown", (e) => e.preventDefault());
  hlSwatches.forEach((btn) => {
    btn.addEventListener("click", () => applyHighlightColor(btn.dataset.color));
  });
  hlRemoveBtn.addEventListener("click", removeActiveHighlight);
  hlCancelBtn.addEventListener("click", () => {
    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();
    hideHlBar();
  });

  contentEl.addEventListener("scroll", () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      state.scrollY = Math.round(contentEl.scrollTop);
      saveState();
    }, 250);
  }, { passive: true });

  revealModeToggle.addEventListener("change", () => {
    state.revealMode = revealModeToggle.checked;
    currentRevealedId = null;
    state.scrollY = Math.round(contentEl.scrollTop);
    saveState();
    renderCard(true);
  });

  shuffleModeToggle.addEventListener("change", () => {
    state.shuffle = shuffleModeToggle.checked;
    reshuffleBtn.classList.toggle("hidden", !state.shuffle);
    if (state.shuffle) {
      state.shuffleSeed = generateSeed();
      rebuildShuffledOrder();
      const queue = getActiveQueue();
      if (queue.length) {
        state.qnum = queue[0].qnum;
      }
      currentRevealedId = null;
      state.scrollY = 0;
      saveState();
      renderCard(false);
      renderDrawer();
      showToast("Shuffle ON — forms hidden until reveal");
    } else {
      state.scrollY = Math.round(contentEl.scrollTop);
      saveState();
      renderCard(true);
      renderDrawer();
      showToast("Shuffle OFF");
    }
  });

  reshuffleBtn.addEventListener("click", () => {
    state.shuffle = true;
    state.shuffleSeed = generateSeed();
    rebuildShuffledOrder();
    const queue = getActiveQueue();
    if (queue.length) {
      state.qnum = queue[0].qnum;
    }
    currentRevealedId = null;
    state.scrollY = 0;
    saveState();
    renderCard(false);
    renderDrawer();
    showToast("Deck reshuffled");
  });

  exportBtn.addEventListener("click", exportBackup);
  importBtn.addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", () => {
    if (importFile.files && importFile.files[0]) {
      importBackupFile(importFile.files[0]);
      importFile.value = "";
    }
  });

  // Keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return;

    if (e.key === "Escape") {
      closeLightbox();
      closeLabs();
      closeDrawer();
      hideHlBar();
      return;
    }

    const modalsClosed =
      drawer.classList.contains("hidden") &&
      labModal.classList.contains("hidden") &&
      lightbox.classList.contains("hidden");
    if (!modalsClosed || e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepCard(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepCard(1);
    } else if (e.key === " " || e.key === "Enter") {
      const card = getCurrentCard();
      const activeTag = document.activeElement && document.activeElement.tagName;
      const isOtherBtn = activeTag === "BUTTON" && document.activeElement !== revealBtn;
      if (card && !isRevealed(card) && !isOtherBtn) {
        e.preventDefault();
        revealCurrentAnswer();
      }
    } else if (e.key === "s" || e.key === "S") {
      e.preventDefault();
      toggleStar();
    } else if (e.key === "m" || e.key === "M") {
      e.preventDefault();
      toggleMissed();
    } else if (e.key === "d" || e.key === "D") {
      e.preventDefault();
      toggleDone();
    } else if (e.key === "r" || e.key === "R") {
      e.preventDefault();
      toggleRepeatsFilter();
    }
  });

  // Service worker registration
  if ("serviceWorker" in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let swRefreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || swRefreshing) return;
      swRefreshing = true;
      location.reload();
    });
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Boot
  async function init() {
    loadState();
    try {
      const resp = await fetch("./data/cards.json");
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = await resp.json();
      blocks = payload.blocks || [];
      systems = payload.systems || [];
      cards = payload.cards || [];
      newCount = Number.isInteger(payload.newCount)
        ? payload.newCount
        : cards.filter((c) => c.era === "new").length;
      classicCount = Number.isInteger(payload.classicCount)
        ? payload.classicCount
        : cards.filter((c) => c.era === "classic").length;
      repeatTotalCount = Number.isInteger(payload.repeatCount)
        ? payload.repeatCount
        : cards.filter(isRepeatCard).length;
      repeatGroupCount = Number.isInteger(payload.repeatGroupCount)
        ? payload.repeatGroupCount
        : new Set(cards.filter(isRepeatCard).map((c) => c.repeatGroup)).size;
      if (state.shuffle) {
        rebuildShuffledOrder();
      }
      renderCard(true);
      window.__APP_READY = true;
      if (location.search.includes("r=")) {
        history.replaceState(null, "", location.pathname);
      }
    } catch (_) {
      cardImgWrap.classList.add("hidden");
      revealWrap.classList.add("hidden");
      answerSection.classList.add("hidden");
      cardMeta.textContent = "LOAD ERROR";
      const errP = document.createElement("p");
      errP.className = "load-error";
      errP.textContent = "Could not load NBME images data. Open via a web server (or deployed link) rather than directly as a file:// URL.";
      cardWrap.appendChild(errP);
    }
  }

  init();
})();
