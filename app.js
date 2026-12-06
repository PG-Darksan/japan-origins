/* ==========================================================================
   日本発祥大百科 (Japan Origins Atlas) — Main Interactive Controller
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.JO_DATA;
  if (!DATA) return;

  const { CATEGORIES, ERAS, PREFECTURES, ORIGINS, FACT_CHECKS, QUIZ_QUESTIONS } = DATA;

  const BOOKMARK_STORAGE_KEY = "jo_atlas_bookmarks_v1";
  const THEME_STORAGE_KEY = "jo_atlas_theme_v1";

  const CAT_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
  const ERA_MAP = Object.fromEntries(ERAS.map((e) => [e.id, e]));
  const ORIGIN_MAP = Object.fromEntries(ORIGINS.map((o) => [o.id, o]));

  const state = {
    query: "",
    category: "all",
    era: "all",
    sort: "impact",
    onlySurprise: false,
    onlyBookmarked: false,
    bookmarks: loadBookmarks(),
    spotlightId: null,
    timelineEra: "showa",
    selectedPref: "大阪府",
    selectedRegion: null,
    factRevealed: new Set(),
    quizCat: "all",
    quizList: [],
    quizIndex: 0,
    quizScore: 0,
    quizAnswered: false,
    activeModalOriginId: null
  };

  /* -------------------- Utilities -------------------- */
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function loadBookmarks() {
    try {
      const raw = window.localStorage.getItem(BOOKMARK_STORAGE_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? new Set(parsed) : new Set();
    } catch (_) {
      return new Set();
    }
  }

  function saveBookmarks() {
    try {
      window.localStorage.setItem(BOOKMARK_STORAGE_KEY, JSON.stringify(Array.from(state.bookmarks)));
    } catch (_) {
      // Ignore storage failures
    }
  }

  let toastTimer = 0;
  function showToast(message) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      el.classList.remove("is-visible");
    }, 2400);
  }

  function surpriseLabel(level) {
    if (level >= 3) return "★★★ 意外な日本発祥";
    if (level === 2) return "★★ 世界が驚いた発祥";
    return "★ 日本の誇る定番";
  }

  function impactStars(n) {
    return "★".repeat(n) + "☆".repeat(Math.max(0, 5 - n));
  }

  /* -------------------- Theme -------------------- */
  function initTheme() {
    const btn = document.getElementById("theme-toggle");
    const label = document.getElementById("theme-label");
    let saved = null;
    try {
      saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    } catch (_) {
      saved = null;
    }

    const prefersDark =
      window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const initial = saved || (prefersDark ? "dark" : "light");

    function applyTheme(theme) {
      document.documentElement.setAttribute("data-theme", theme);
      if (btn) btn.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
      if (label) label.textContent = theme === "dark" ? "ライト" : "ダーク";
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      } catch (_) {}
    }

    applyTheme(initial);

    if (btn) {
      btn.addEventListener("click", () => {
        const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
        applyTheme(cur === "dark" ? "light" : "dark");
      });
    }
  }

  /* -------------------- Dynamic KPIs & Hero Spotlight -------------------- */
  function initHeroKPIs() {
    const totalEl = document.getElementById("kpi-total-origins");
    const prefEl = document.getElementById("kpi-pref-count");
    const catEl = document.getElementById("kpi-cat-count");
    const surpriseEl = document.getElementById("kpi-surprise-count");

    const uniquePrefs = new Set(ORIGINS.map((o) => o.prefecture));
    const surpriseCount = ORIGINS.filter((o) => o.surpriseLevel >= 3).length;

    if (totalEl) totalEl.textContent = `${ORIGINS.length}選`;
    if (prefEl) prefEl.textContent = `${uniquePrefs.size}都道府県`;
    if (catEl) catEl.textContent = `${CATEGORIES.length}分野`;
    if (surpriseEl) surpriseEl.textContent = `${surpriseCount}選`;
  }

  function renderSpotlight(pickRandom) {
    const pool = ORIGINS.filter((o) => o.surpriseLevel >= 2);
    let chosen = null;

    if (!pickRandom && state.spotlightId && ORIGIN_MAP[state.spotlightId]) {
      chosen = ORIGIN_MAP[state.spotlightId];
    } else {
      const candidates = pool.filter((o) => o.id !== state.spotlightId);
      chosen = candidates[Math.floor(Math.random() * candidates.length)] || ORIGINS[0];
      state.spotlightId = chosen.id;
    }

    const cat = CAT_MAP[chosen.category];
    const nameEl = document.getElementById("spotlight-name");
    const metaEl = document.getElementById("spotlight-meta");
    const descEl = document.getElementById("spotlight-desc");
    const catEl = document.getElementById("spotlight-cat");

    if (nameEl) nameEl.textContent = chosen.name;
    if (metaEl) metaEl.textContent = `${chosen.yearDisplay} · ${chosen.prefecture}`;
    if (descEl) descEl.textContent = chosen.summary;
    if (catEl && cat) {
      catEl.className = `cat-badge ${cat.badgeClass}`;
      catEl.textContent = cat.short;
    }
  }

  function initSpotlight() {
    // Pick a compelling high-surprise default first (e.g., QR code, Candlestick, or random)
    const featuredIds = ["qr-code", "candlestick-chart", "tactile-paving", "snap-off-cutter", "kanikama", "selfie-stick"];
    state.spotlightId = featuredIds[Math.floor(Math.random() * featuredIds.length)];
    renderSpotlight(false);

    const shuffleBtn = document.getElementById("spotlight-shuffle-btn");
    const openBtn = document.getElementById("spotlight-open-btn");

    if (shuffleBtn) {
      shuffleBtn.addEventListener("click", () => renderSpotlight(true));
    }
    if (openBtn) {
      openBtn.addEventListener("click", () => {
        if (state.spotlightId) openDetailModal(state.spotlightId);
      });
    }
  }

  /* -------------------- Section 01: Interactive Catalog -------------------- */
  function renderCategoryChips() {
    const bar = document.getElementById("catalog-cat-bar");
    if (!bar) return;

    const counts = {};
    ORIGINS.forEach((o) => {
      counts[o.category] = (counts[o.category] || 0) + 1;
    });

    const buttons = [
      `<button type="button" class="chip-btn ${state.category === "all" ? "is-active" : ""}" data-cat="all">すべて <span class="chip-count">${ORIGINS.length}</span></button>`
    ];

    CATEGORIES.forEach((c) => {
      buttons.push(
        `<button type="button" class="chip-btn ${state.category === c.id ? "is-active" : ""}" data-cat="${c.id}">${escapeHtml(c.label)} <span class="chip-count">${counts[c.id] || 0}</span></button>`
      );
    });

    bar.innerHTML = buttons.join("");
  }

  function getFilteredOrigins() {
    const q = state.query.trim().toLowerCase();

    const filtered = ORIGINS.filter((o) => {
      if (state.category !== "all" && o.category !== state.category) return false;
      if (state.era !== "all" && o.era !== state.era) return false;
      if (state.onlySurprise && o.surpriseLevel < 3) return false;
      if (state.onlyBookmarked && !state.bookmarks.has(o.id)) return false;

      if (q) {
        const hay = [
          o.name,
          o.reading,
          o.english,
          o.prefecture,
          o.city,
          o.creator,
          o.summary,
          o.story,
          o.trivia,
          o.tags.join(" ")
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      switch (state.sort) {
        case "year-asc":
          return a.year - b.year;
        case "year-desc":
          return b.year - a.year;
        case "surprise":
          return b.surpriseLevel - a.surpriseLevel || b.globalImpact - a.globalImpact || a.year - b.year;
        case "name":
          return a.reading.localeCompare(b.reading, "ja");
        case "impact":
        default:
          return b.globalImpact - a.globalImpact || b.surpriseLevel - a.surpriseLevel || a.year - b.year;
      }
    });

    return filtered;
  }

  function updateBookmarkChip() {
    const btn = document.getElementById("filter-bookmark-btn");
    if (!btn) return;
    btn.classList.toggle("is-active", state.onlyBookmarked);
    btn.setAttribute("aria-pressed", state.onlyBookmarked ? "true" : "false");
    btn.textContent = `★ お気に入り (${state.bookmarks.size})`;
  }

  function renderCatalog() {
    const grid = document.getElementById("origin-grid");
    const countNote = document.getElementById("catalog-count-note");
    if (!grid) return;

    const list = getFilteredOrigins();
    updateBookmarkChip();

    if (countNote) {
      countNote.innerHTML = `<span class="catalog-count-strong">${list.length}</span> 件を表示中（全 ${ORIGINS.length} 選）`;
    }

    if (list.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <p style="font-weight:700; margin-bottom:8px;">条件に一致する項目が見つかりませんでした。</p>
          <p style="font-size:0.86rem; color:var(--ink-muted); margin-bottom:16px;">検索キーワードや絞り込み条件をリセットしてみてください。</p>
          <button type="button" class="btn btn-secondary btn-sm" id="catalog-reset-btn">条件をすべてリセット</button>
        </div>
      `;
      const resetBtn = document.getElementById("catalog-reset-btn");
      if (resetBtn) {
        resetBtn.addEventListener("click", resetCatalogFilters);
      }
      return;
    }

    grid.innerHTML = list
      .map((o) => {
        const cat = CAT_MAP[o.category];
        const saved = state.bookmarks.has(o.id);
        return `
          <article class="origin-card" data-origin-id="${o.id}" tabindex="0" role="button" aria-label="${escapeHtml(o.name)}の詳細を開く">
            <div class="origin-card-top">
              <span class="cat-badge ${cat.badgeClass}">${escapeHtml(cat.short)}</span>
              <span class="origin-year-pill">${escapeHtml(o.yearDisplay)}</span>
            </div>
            <h3 class="origin-name">${escapeHtml(o.name)}</h3>
            <p class="origin-english">${escapeHtml(o.english)}</p>
            <p class="origin-summary">${escapeHtml(o.summary)}</p>
            <div class="origin-card-meta">
              <span>発祥: ${escapeHtml(o.prefecture)}</span>
              <span>考案: ${escapeHtml(o.creator)}</span>
            </div>
            <div class="origin-card-footer">
              <span class="surprise-badge surprise-${o.surpriseLevel}">${surpriseLabel(o.surpriseLevel)}</span>
              <span class="card-action-row">
                <button
                  type="button"
                  class="bookmark-btn ${saved ? "is-saved" : ""}"
                  data-bookmark-id="${o.id}"
                  aria-label="${escapeHtml(o.name)}をお気に入り${saved ? "解除" : "追加"}"
                  title="お気に入り保存"
                >${saved ? "★" : "☆"}</button>
                <span class="detail-trigger">詳細 →</span>
              </span>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function resetCatalogFilters() {
    state.query = "";
    state.category = "all";
    state.era = "all";
    state.onlySurprise = false;
    state.onlyBookmarked = false;

    const searchInput = document.getElementById("catalog-search");
    const eraSelect = document.getElementById("catalog-era-select");
    const surpriseBtn = document.getElementById("filter-surprise-btn");
    if (searchInput) searchInput.value = "";
    if (eraSelect) eraSelect.value = "all";
    if (surpriseBtn) {
      surpriseBtn.classList.remove("is-active");
      surpriseBtn.setAttribute("aria-pressed", "false");
    }

    renderCategoryChips();
    renderCatalog();
  }

  function toggleBookmark(id) {
    if (!ORIGIN_MAP[id]) return;
    if (state.bookmarks.has(id)) {
      state.bookmarks.delete(id);
      showToast(`「${ORIGIN_MAP[id].name}」をお気に入りから解除しました`);
    } else {
      state.bookmarks.add(id);
      showToast(`「${ORIGIN_MAP[id].name}」をお気に入りに保存しました`);
    }
    saveBookmarks();
    renderCatalog();
    if (state.activeModalOriginId === id) {
      openDetailModal(id);
    }
  }

  function initCatalog() {
    renderCategoryChips();
    renderCatalog();

    const searchInput = document.getElementById("catalog-search");
    const eraSelect = document.getElementById("catalog-era-select");
    const sortSelect = document.getElementById("catalog-sort-select");
    const surpriseBtn = document.getElementById("filter-surprise-btn");
    const bookmarkBtn = document.getElementById("filter-bookmark-btn");
    const catBar = document.getElementById("catalog-cat-bar");
    const grid = document.getElementById("origin-grid");

    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        state.query = e.target.value;
        renderCatalog();
      });
    }

    if (eraSelect) {
      eraSelect.addEventListener("change", (e) => {
        state.era = e.target.value;
        renderCatalog();
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener("change", (e) => {
        state.sort = e.target.value;
        renderCatalog();
      });
    }

    if (surpriseBtn) {
      surpriseBtn.addEventListener("click", () => {
        state.onlySurprise = !state.onlySurprise;
        surpriseBtn.classList.toggle("is-active", state.onlySurprise);
        surpriseBtn.setAttribute("aria-pressed", state.onlySurprise ? "true" : "false");
        renderCatalog();
      });
    }

    if (bookmarkBtn) {
      bookmarkBtn.addEventListener("click", () => {
        state.onlyBookmarked = !state.onlyBookmarked;
        renderCatalog();
      });
    }

    if (catBar) {
      catBar.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cat]");
        if (!btn) return;
        state.category = btn.getAttribute("data-cat");
        renderCategoryChips();
        renderCatalog();
      });
    }

    if (grid) {
      grid.addEventListener("click", (e) => {
        const bmBtn = e.target.closest("[data-bookmark-id]");
        if (bmBtn) {
          e.stopPropagation();
          toggleBookmark(bmBtn.getAttribute("data-bookmark-id"));
          return;
        }
        const card = e.target.closest("[data-origin-id]");
        if (card) {
          openDetailModal(card.getAttribute("data-origin-id"));
        }
      });

      grid.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          const card = e.target.closest("[data-origin-id]");
          if (card && !e.target.closest("button")) {
            e.preventDefault();
            openDetailModal(card.getAttribute("data-origin-id"));
          }
        }
      });
    }
  }

  /* -------------------- Detail Modal -------------------- */
  function openDetailModal(id) {
    const item = ORIGIN_MAP[id];
    const backdrop = document.getElementById("detail-backdrop");
    const content = document.getElementById("detail-modal-content");
    if (!item || !backdrop || !content) return;

    state.activeModalOriginId = id;
    const cat = CAT_MAP[item.category];
    const era = ERA_MAP[item.era];
    const saved = state.bookmarks.has(item.id);

    const related = ORIGINS.filter(
      (o) => o.id !== item.id && (o.category === item.category || o.prefecture === item.prefecture)
    ).slice(0, 4);

    content.innerHTML = `
      <div class="modal-top-bar">
        <div>
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
            <span class="cat-badge ${cat.badgeClass}">${escapeHtml(cat.label)}</span>
            <span class="surprise-badge surprise-${item.surpriseLevel}">${surpriseLabel(item.surpriseLevel)}</span>
          </div>
          <h3 class="modal-title">${escapeHtml(item.name)}</h3>
          <p class="modal-subtitle">${escapeHtml(item.english)} · ${escapeHtml(item.reading)}</p>
        </div>
        <button type="button" class="btn btn-secondary btn-xs" id="detail-close-btn" aria-label="閉じる">✕ 閉じる</button>
      </div>

      <div class="modal-facts-grid">
        <div class="modal-fact-box">
          <div class="modal-fact-label">誕生時期・時代</div>
          <div class="modal-fact-val">${escapeHtml(item.yearDisplay)}（${escapeHtml(era ? era.label : "")}）</div>
        </div>
        <div class="modal-fact-box">
          <div class="modal-fact-label">主な発祥地</div>
          <div class="modal-fact-val">${escapeHtml(item.city)}</div>
        </div>
        <div class="modal-fact-box">
          <div class="modal-fact-label">考案・中心人物／組織</div>
          <div class="modal-fact-val">${escapeHtml(item.creator)}</div>
        </div>
      </div>

      <div class="modal-story-block">
        <h4>誕生のストーリー</h4>
        <p>${escapeHtml(item.story)}</p>
      </div>

      <div class="modal-story-block">
        <h4>世界への広がり（影響度 ${impactStars(item.globalImpact)}）</h4>
        <p>${escapeHtml(item.worldSpread)}</p>
      </div>

      <div class="modal-trivia-box">
        <strong>豆知識・裏話：</strong>${escapeHtml(item.trivia)}
      </div>

      <div class="modal-tags">
        ${item.tags.map((t) => `<span class="tag-pill">#${escapeHtml(t)}</span>`).join("")}
      </div>

      ${
        related.length > 0
          ? `
        <div>
          <span style="font-size:0.78rem; font-weight:700; color:var(--ink-muted);">関連する日本発祥：</span>
          <div class="modal-related-list">
            ${related
              .map(
                (r) =>
                  `<button type="button" class="chip-btn" data-jump-origin="${r.id}">${escapeHtml(r.name)} (${escapeHtml(r.prefecture)})</button>`
              )
              .join("")}
          </div>
        </div>
      `
          : ""
      }

      <div class="modal-footer-actions">
        <div style="display:flex; flex-wrap:wrap; gap:8px;">
          <button type="button" class="btn ${saved ? "btn-primary" : "btn-secondary"} btn-sm" id="modal-bookmark-btn">
            ${saved ? "★ お気に入り保存済み" : "☆ お気に入りに保存"}
          </button>
          <button type="button" class="btn btn-ghost btn-sm" id="modal-copy-btn">豆知識をコピー</button>
        </div>
        <button type="button" class="btn btn-secondary btn-sm" id="modal-pref-jump-btn">${escapeHtml(item.prefecture)}の発祥を地図で見る →</button>
      </div>
    `;

    backdrop.hidden = false;
    document.body.style.overflow = "hidden";

    const closeBtn = document.getElementById("detail-close-btn");
    if (closeBtn) closeBtn.addEventListener("click", closeDetailModal);

    const bmBtn = document.getElementById("modal-bookmark-btn");
    if (bmBtn) bmBtn.addEventListener("click", () => toggleBookmark(item.id));

    const copyBtn = document.getElementById("modal-copy-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        const text = `【日本発祥】${item.name}（${item.yearDisplay}・${item.prefecture}）\n${item.summary}\n豆知識：${item.trivia}\n#日本発祥大百科`;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard
            .writeText(text)
            .then(() => showToast("豆知識をクリップボードにコピーしました"))
            .catch(() => showToast("コピーに失敗しました"));
        } else {
          showToast("この環境では自動コピーに対応していません");
        }
      });
    }

    const prefBtn = document.getElementById("modal-pref-jump-btn");
    if (prefBtn) {
      prefBtn.addEventListener("click", () => {
        closeDetailModal();
        selectPrefecture(item.prefecture);
        const mapSec = document.getElementById("prefectures");
        if (mapSec) mapSec.scrollIntoView({ behavior: "smooth" });
      });
    }

    content.querySelectorAll("[data-jump-origin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        openDetailModal(btn.getAttribute("data-jump-origin"));
      });
    });
  }

  function closeDetailModal() {
    const backdrop = document.getElementById("detail-backdrop");
    if (backdrop) backdrop.hidden = true;
    state.activeModalOriginId = null;
    document.body.style.overflow = "";
  }

  /* -------------------- Section 02: Era Timeline -------------------- */
  function renderEraTabs() {
    const wrap = document.getElementById("era-tabs");
    if (!wrap) return;

    const eraCounts = {};
    ORIGINS.forEach((o) => {
      eraCounts[o.era] = (eraCounts[o.era] || 0) + 1;
    });

    wrap.innerHTML = ERAS.map((era) => {
      const isActive = state.timelineEra === era.id;
      return `
        <button type="button" class="era-tab-card ${isActive ? "is-active" : ""}" data-era-tab="${era.id}">
          <div class="era-tab-period">${escapeHtml(era.period)}</div>
          <div class="era-tab-title">${escapeHtml(era.label)}</div>
          <div class="era-tab-count">${eraCounts[era.id] || 0} 件収録</div>
        </button>
      `;
    }).join("");
  }

  function renderTimelineList() {
    const listEl = document.getElementById("timeline-list");
    const descEl = document.getElementById("era-active-desc");
    const allBtn = document.getElementById("timeline-show-all-btn");
    if (!listEl) return;

    const isAll = state.timelineEra === "all";
    if (allBtn) {
      allBtn.classList.toggle("is-active", isAll);
    }

    if (descEl) {
      if (isAll) {
        descEl.textContent = `平安時代の和紙・折り紙から令和の現代標準まで、全 ${ORIGINS.length} 選を年代順に俯瞰できます。`;
      } else {
        const eraObj = ERA_MAP[state.timelineEra];
        descEl.textContent = eraObj ? `${eraObj.label}（${eraObj.period}）— ${eraObj.desc}` : "";
      }
    }

    const items = ORIGINS.filter((o) => isAll || o.era === state.timelineEra).sort((a, b) => a.year - b.year);

    listEl.innerHTML = items
      .map((o) => {
        const cat = CAT_MAP[o.category];
        return `
          <div class="timeline-row" data-origin-id="${o.id}" tabindex="0" role="button" aria-label="${escapeHtml(o.name)}の詳細を見る">
            <div class="timeline-year">${escapeHtml(o.yearDisplay)}</div>
            <div class="timeline-main">
              <h3>${escapeHtml(o.name)}</h3>
              <p>${escapeHtml(o.summary)}</p>
            </div>
            <div class="timeline-meta">
              <span class="cat-badge ${cat.badgeClass}">${escapeHtml(cat.short)}</span>
              <span>${escapeHtml(o.prefecture)}</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function initTimeline() {
    renderEraTabs();
    renderTimelineList();

    const tabs = document.getElementById("era-tabs");
    const allBtn = document.getElementById("timeline-show-all-btn");
    const listEl = document.getElementById("timeline-list");

    if (tabs) {
      tabs.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-era-tab]");
        if (!btn) return;
        state.timelineEra = btn.getAttribute("data-era-tab");
        renderEraTabs();
        renderTimelineList();
      });
    }

    if (allBtn) {
      allBtn.addEventListener("click", () => {
        state.timelineEra = state.timelineEra === "all" ? "showa" : "all";
        renderEraTabs();
        renderTimelineList();
      });
    }

    if (listEl) {
      listEl.addEventListener("click", (e) => {
        const row = e.target.closest("[data-origin-id]");
        if (row) openDetailModal(row.getAttribute("data-origin-id"));
      });
      listEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          const row = e.target.closest("[data-origin-id]");
          if (row) {
            e.preventDefault();
            openDetailModal(row.getAttribute("data-origin-id"));
          }
        }
      });
    }
  }

  /* -------------------- Section 03: Stylized 47-Prefecture Map -------------------- */
  function getPrefCountMap() {
    const map = {};
    ORIGINS.forEach((o) => {
      map[o.prefecture] = (map[o.prefecture] || 0) + 1;
    });
    return map;
  }

  function renderJapanTileMap() {
    const grid = document.getElementById("jp-tile-map");
    if (!grid) return;

    const counts = getPrefCountMap();

    grid.innerHTML = PREFECTURES.map((p) => {
      const c = counts[p.name] || 0;
      let tier = "";
      if (c >= 5) tier = "has-high";
      else if (c >= 3) tier = "has-3";
      else if (c === 2) tier = "has-2";
      else if (c === 1) tier = "has-1";

      const selected = !state.selectedRegion && state.selectedPref === p.name;
      const inSelectedRegion = state.selectedRegion && p.region === state.selectedRegion;

      return `
        <button
          type="button"
          class="pref-tile ${tier} ${selected || inSelectedRegion ? "is-selected" : ""}"
          data-pref="${escapeHtml(p.name)}"
          style="grid-column:${p.col} / span ${p.colSpan}; grid-row:${p.row} / span ${p.rowSpan};"
          title="${escapeHtml(p.name)}（${c}件）"
        >
          <span>${escapeHtml(p.short)}</span>
          ${c > 0 ? `<span class="pref-tile-count">${c}</span>` : ""}
        </button>
      `;
    }).join("");
  }

  function renderMapDetailPanel() {
    const titleEl = document.getElementById("map-detail-title");
    const subEl = document.getElementById("map-detail-sub");
    const listEl = document.getElementById("map-origin-list");
    if (!titleEl || !listEl) return;

    let items = [];
    if (state.selectedRegion) {
      titleEl.textContent = `${state.selectedRegion}エリアの発祥`;
      items = ORIGINS.filter((o) => o.region === state.selectedRegion).sort((a, b) => a.year - b.year);
      if (subEl) subEl.textContent = `${items.length} 件収録`;
    } else {
      titleEl.textContent = `${state.selectedPref}発祥のもの`;
      items = ORIGINS.filter((o) => o.prefecture === state.selectedPref).sort((a, b) => a.year - b.year);
      if (subEl) subEl.textContent = `${items.length} 件収録`;
    }

    if (items.length === 0) {
      const prefObj = PREFECTURES.find((p) => p.name === state.selectedPref);
      const regionName = prefObj ? prefObj.region : "近畿";
      const regionCount = ORIGINS.filter((o) => o.region === regionName).length;
      listEl.innerHTML = `
        <div style="padding:18px 14px; border-radius:10px; background:var(--bg); border:1px dashed var(--border-strong);">
          <p style="font-weight:700; margin-bottom:6px;">${escapeHtml(state.selectedPref)}は今回の主要${ORIGINS.length}選には直接収録されていません。</p>
          <p style="font-size:0.84rem; color:var(--ink-secondary); margin-bottom:14px;">
            日本各地には郷土食や伝統工芸など数多くの発祥文化が根付いています。周辺の「${escapeHtml(regionName)}エリア（${regionCount}件）」もぜひご覧ください。
          </p>
          <button type="button" class="btn btn-secondary btn-sm" id="map-jump-region-btn">${escapeHtml(regionName)}エリアの${regionCount}件を表示</button>
        </div>
      `;
      const jumpBtn = document.getElementById("map-jump-region-btn");
      if (jumpBtn) {
        jumpBtn.addEventListener("click", () => selectRegion(regionName));
      }
      return;
    }

    listEl.innerHTML = items
      .map((o) => {
        const cat = CAT_MAP[o.category];
        return `
          <button type="button" class="map-origin-item" data-origin-id="${o.id}">
            <div class="map-origin-item-top">
              <span class="map-origin-item-name">${escapeHtml(o.name)}</span>
              <span class="origin-year-pill">${escapeHtml(o.yearDisplay)}</span>
            </div>
            <div style="display:flex; gap:8px; align-items:center; margin-bottom:5px;">
              <span class="cat-badge ${cat.badgeClass}">${escapeHtml(cat.short)}</span>
              <span style="font-size:0.74rem; color:var(--ink-muted);">${escapeHtml(o.city)}</span>
            </div>
            <p class="map-origin-item-desc">${escapeHtml(o.summary)}</p>
          </button>
        `;
      })
      .join("");
  }

  function selectPrefecture(prefName) {
    state.selectedRegion = null;
    state.selectedPref = prefName;
    updateRegionChips();
    renderJapanTileMap();
    renderMapDetailPanel();
  }

  function selectRegion(regionName) {
    state.selectedRegion = regionName;
    updateRegionChips();
    renderJapanTileMap();
    renderMapDetailPanel();
  }

  function updateRegionChips() {
    document.querySelectorAll("[data-region-btn]").forEach((btn) => {
      const r = btn.getAttribute("data-region-btn");
      btn.classList.toggle("is-active", state.selectedRegion === r);
    });
  }

  function initMap() {
    renderJapanTileMap();
    renderMapDetailPanel();

    const grid = document.getElementById("jp-tile-map");
    const listEl = document.getElementById("map-origin-list");
    const regionBar = document.getElementById("map-region-bar");

    if (grid) {
      grid.addEventListener("click", (e) => {
        const tile = e.target.closest("[data-pref]");
        if (!tile) return;
        selectPrefecture(tile.getAttribute("data-pref"));
      });
    }

    if (regionBar) {
      regionBar.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-region-btn]");
        if (!btn) return;
        const r = btn.getAttribute("data-region-btn");
        if (state.selectedRegion === r) {
          selectPrefecture("東京都");
        } else {
          selectRegion(r);
        }
      });
    }

    if (listEl) {
      listEl.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-origin-id]");
        if (btn) openDetailModal(btn.getAttribute("data-origin-id"));
      });
    }
  }

  /* -------------------- Section 04: Fact-Check -------------------- */
  function syncFactToggleAllButton() {
    const toggleAllBtn = document.getElementById("factcheck-toggle-all");
    if (!toggleAllBtn) return;
    const allOpen = state.factRevealed.size === FACT_CHECKS.length;
    toggleAllBtn.textContent = allOpen ? "すべて閉じる" : "すべて判定を見る";
  }

  function renderFactChecks() {
    const grid = document.getElementById("factcheck-grid");
    if (!grid) return;

    syncFactToggleAllButton();

    grid.innerHTML = FACT_CHECKS.map((fc) => {
      const open = state.factRevealed.has(fc.id);
      const verdictClass =
        fc.verdictType === "jp"
          ? "verdict-jp"
          : fc.verdictType === "evolved"
            ? "verdict-evolved"
            : "verdict-abroad";

      return `
        <article class="fact-card" id="${fc.id}">
          <div class="fact-card-head">
            <div>
              <h3 class="fact-question">${escapeHtml(fc.question)}</h3>
              <p class="fact-myth">${escapeHtml(fc.myth)}</p>
            </div>
          </div>
          <div>
            <button
              type="button"
              class="btn ${open ? "btn-ghost" : "btn-secondary"} btn-sm"
              data-fact-toggle="${fc.id}"
              aria-expanded="${open ? "true" : "false"}"
            >
              ${open ? "解説を閉じる ▲" : "判定と歴史的ファクトを見る ▼"}
            </button>
          </div>
          <div class="fact-answer-box" ${open ? "" : "hidden"}>
            <span class="fact-verdict ${verdictClass}">${escapeHtml(fc.verdictLabel)}</span>
            <p>${escapeHtml(fc.detail)}</p>
          </div>
        </article>
      `;
    }).join("");
  }

  function initFactChecks() {
    renderFactChecks();
    const grid = document.getElementById("factcheck-grid");
    const toggleAllBtn = document.getElementById("factcheck-toggle-all");

    if (grid) {
      grid.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-fact-toggle]");
        if (!btn) return;
        const id = btn.getAttribute("data-fact-toggle");
        if (state.factRevealed.has(id)) state.factRevealed.delete(id);
        else state.factRevealed.add(id);
        renderFactChecks();
      });
    }

    if (toggleAllBtn) {
      toggleAllBtn.addEventListener("click", () => {
        if (state.factRevealed.size === FACT_CHECKS.length) {
          state.factRevealed.clear();
        } else {
          FACT_CHECKS.forEach((f) => state.factRevealed.add(f.id));
        }
        renderFactChecks();
      });
    }
  }

  /* -------------------- Section 05: Quiz -------------------- */
  function startQuiz(cat) {
    state.quizCat = cat;
    state.quizList = cat === "all" ? QUIZ_QUESTIONS.slice() : QUIZ_QUESTIONS.filter((q) => q.cat === cat);
    state.quizIndex = 0;
    state.quizScore = 0;
    state.quizAnswered = false;

    document.querySelectorAll("[data-quiz-cat]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.getAttribute("data-quiz-cat") === cat);
    });

    renderQuiz();
  }

  function renderQuiz() {
    const body = document.getElementById("quiz-body");
    const counterEl = document.getElementById("quiz-counter");
    const scoreEl = document.getElementById("quiz-score");
    const fillEl = document.getElementById("quiz-progress-fill");
    if (!body) return;

    const total = state.quizList.length;
    if (scoreEl) scoreEl.textContent = `正解 ${state.quizScore} 問`;

    if (state.quizIndex >= total) {
      if (counterEl) counterEl.textContent = `完了 (${total} / ${total})`;
      if (fillEl) fillEl.style.width = "100%";

      const ratio = total > 0 ? state.quizScore / total : 0;
      let rank = "発祥ビギナー";
      let msg = "図鑑やファクトチェックを巡ると、明日誰かに話したくなる雑学がどんどん増えます！";
      if (ratio >= 0.9) {
        rank = "日本発祥マスター・皆伝";
        msg = "圧巻の知識量です！世界を変えた日本の技術・食・文化のルーツを隅々まで熟知しています。";
      } else if (ratio >= 0.7) {
        rank = "日本発祥博士";
        msg = "素晴らしい成績です！意外な日本発祥や歴史の裏話まで高い精度で理解されています。";
      } else if (ratio >= 0.5) {
        rank = "博識の探究者";
        msg = "なかなかの実力です！間違えた問題の解説から新たな発見を楽しんでみてください。";
      }

      body.innerHTML = `
        <div class="quiz-result-box">
          <div class="quiz-rank-stamp">${rank}</div>
          <p class="mono" style="font-size:1.35rem; font-weight:700; margin-bottom:10px;">
            ${state.quizScore} / ${total} 問正解（正答率 ${Math.round(ratio * 100)}%）
          </p>
          <p style="max-width:52ch; margin:0 auto 22px; color:var(--ink-secondary);">${msg}</p>
          <div style="display:flex; justify-content:center; flex-wrap:wrap; gap:10px;">
            <button type="button" class="btn btn-primary" id="quiz-retry-btn">もう一度挑戦する</button>
            <button type="button" class="btn btn-secondary" id="quiz-all-btn">全16問に挑戦</button>
          </div>
        </div>
      `;

      const retryBtn = document.getElementById("quiz-retry-btn");
      const allBtn = document.getElementById("quiz-all-btn");
      if (retryBtn) retryBtn.addEventListener("click", () => startQuiz(state.quizCat));
      if (allBtn) allBtn.addEventListener("click", () => startQuiz("all"));
      return;
    }

    const q = state.quizList[state.quizIndex];
    if (counterEl) counterEl.textContent = `問題 ${state.quizIndex + 1} / ${total}`;
    if (fillEl) fillEl.style.width = `${Math.round((state.quizIndex / total) * 100)}%`;

    const keys = ["A", "B", "C", "D"];
    body.innerHTML = `
      <div class="quiz-question-meta">Q${state.quizIndex + 1} · ${escapeHtml(q.catLabel)}</div>
      <h3 class="quiz-question-text">${escapeHtml(q.question)}</h3>
      <div class="quiz-options" id="quiz-options">
        ${q.options
          .map(
            (opt, idx) => `
          <button type="button" class="quiz-opt-btn" data-opt-idx="${idx}">
            <span class="quiz-opt-key">${keys[idx]}</span>
            <span>${escapeHtml(opt)}</span>
          </button>
        `
          )
          .join("")}
      </div>
      <div id="quiz-feedback-area"></div>
    `;

    const optsEl = document.getElementById("quiz-options");
    if (optsEl) {
      optsEl.addEventListener("click", (e) => {
        if (state.quizAnswered) return;
        const btn = e.target.closest("[data-opt-idx]");
        if (!btn) return;
        handleQuizAnswer(parseInt(btn.getAttribute("data-opt-idx"), 10));
      });
    }
  }

  function handleQuizAnswer(selectedIdx) {
    state.quizAnswered = true;
    const q = state.quizList[state.quizIndex];
    const isCorrect = selectedIdx === q.answer;
    if (isCorrect) state.quizScore += 1;

    const scoreEl = document.getElementById("quiz-score");
    if (scoreEl) scoreEl.textContent = `正解 ${state.quizScore} 問`;

    document.querySelectorAll("[data-opt-idx]").forEach((btn) => {
      const idx = parseInt(btn.getAttribute("data-opt-idx"), 10);
      btn.disabled = true;
      if (idx === q.answer) btn.classList.add("is-correct");
      else if (idx === selectedIdx) btn.classList.add("is-wrong");
    });

    const fbArea = document.getElementById("quiz-feedback-area");
    if (fbArea) {
      const isLast = state.quizIndex + 1 >= state.quizList.length;
      fbArea.innerHTML = `
        <div class="quiz-feedback">
          <p style="font-weight:800; color:${isCorrect ? "var(--jade)" : "var(--accent)"}; margin-bottom:6px;">
            ${isCorrect ? "◎ 正解！" : "✕ 不正解…"} 正解は「${escapeHtml(q.options[q.answer])}」
          </p>
          <p>${escapeHtml(q.explanation)}</p>
        </div>
        <button type="button" class="btn btn-primary" id="quiz-next-btn">
          ${isLast ? "結果を見る →" : "次の問題へ →"}
        </button>
      `;
      const nextBtn = document.getElementById("quiz-next-btn");
      if (nextBtn) {
        nextBtn.addEventListener("click", () => {
          state.quizIndex += 1;
          state.quizAnswered = false;
          renderQuiz();
        });
      }
    }
  }

  function initQuiz() {
    startQuiz("all");
    document.querySelectorAll("[data-quiz-cat]").forEach((btn) => {
      btn.addEventListener("click", () => startQuiz(btn.getAttribute("data-quiz-cat")));
    });
  }

  /* -------------------- Global Search Modal (Cmd+K / Ctrl+K) -------------------- */
  function openSearchModal() {
    const backdrop = document.getElementById("search-backdrop");
    const input = document.getElementById("global-search-input");
    if (!backdrop) return;
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    renderGlobalSearchResults(input ? input.value : "");
    if (input) {
      window.setTimeout(() => {
        input.focus();
        input.select();
      }, 20);
    }
  }

  function closeSearchModal() {
    const backdrop = document.getElementById("search-backdrop");
    if (backdrop) backdrop.hidden = true;
    document.body.style.overflow = "";
  }

  function renderGlobalSearchResults(rawQuery) {
    const container = document.getElementById("global-search-results");
    if (!container) return;

    const q = rawQuery.trim().toLowerCase();
    const matches = ORIGINS.filter((o) => {
      if (!q) return o.surpriseLevel >= 3;
      const hay = `${o.name} ${o.reading} ${o.english} ${o.prefecture} ${o.creator} ${o.summary} ${o.tags.join(" ")}`.toLowerCase();
      return hay.includes(q);
    }).slice(0, 14);

    if (matches.length === 0) {
      container.innerHTML = `<p style="padding:18px; text-align:center; color:var(--ink-muted); font-size:0.88rem;">該当する項目がありません。</p>`;
      return;
    }

    const headerNote = !q
      ? `<p style="padding:4px 10px 6px; font-size:0.74rem; color:var(--ink-muted); font-weight:700;">注目の意外な日本発祥（キーワード入力で全${ORIGINS.length}選を横断検索）</p>`
      : "";

    container.innerHTML =
      headerNote +
      matches
        .map((o) => {
          const cat = CAT_MAP[o.category];
          return `
            <button type="button" class="search-result-item" data-search-open="${o.id}">
              <div>
                <div style="font-family:var(--font-serif); font-weight:700; font-size:0.98rem;">${escapeHtml(o.name)}</div>
                <div style="font-size:0.76rem; color:var(--ink-muted);">${escapeHtml(o.yearDisplay)} · ${escapeHtml(o.prefecture)} · ${escapeHtml(o.creator)}</div>
              </div>
              <span class="cat-badge ${cat.badgeClass}">${escapeHtml(cat.short)}</span>
            </button>
          `;
        })
        .join("");
  }

  function initModalsAndNavigation() {
    const detailBackdrop = document.getElementById("detail-backdrop");
    const searchBackdrop = document.getElementById("search-backdrop");
    const searchOpenBtn = document.getElementById("search-open-btn");
    const mobileSearchBtn = document.getElementById("mobile-search-btn");
    const searchCloseBtn = document.getElementById("search-close-btn");
    const searchInput = document.getElementById("global-search-input");
    const searchResults = document.getElementById("global-search-results");
    const mobileBtn = document.getElementById("mobile-menu-btn");
    const mobileDrawer = document.getElementById("mobile-drawer");

    if (detailBackdrop) {
      detailBackdrop.addEventListener("click", (e) => {
        if (e.target === detailBackdrop) closeDetailModal();
      });
    }

    if (searchBackdrop) {
      searchBackdrop.addEventListener("click", (e) => {
        if (e.target === searchBackdrop) closeSearchModal();
      });
    }

    if (searchOpenBtn) searchOpenBtn.addEventListener("click", openSearchModal);
    if (mobileSearchBtn) {
      mobileSearchBtn.addEventListener("click", () => {
        if (mobileDrawer) mobileDrawer.classList.remove("is-open");
        if (mobileBtn) mobileBtn.setAttribute("aria-expanded", "false");
        openSearchModal();
      });
    }
    if (searchCloseBtn) searchCloseBtn.addEventListener("click", closeSearchModal);

    if (searchInput) {
      searchInput.addEventListener("input", (e) => renderGlobalSearchResults(e.target.value));
    }

    if (searchResults) {
      searchResults.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-search-open]");
        if (!btn) return;
        const id = btn.getAttribute("data-search-open");
        closeSearchModal();
        openDetailModal(id);
      });
    }

    if (mobileBtn && mobileDrawer) {
      mobileBtn.addEventListener("click", () => {
        const open = mobileDrawer.classList.toggle("is-open");
        mobileBtn.setAttribute("aria-expanded", open ? "true" : "false");
      });
      mobileDrawer.addEventListener("click", (e) => {
        if (e.target.closest("a")) {
          mobileDrawer.classList.remove("is-open");
          mobileBtn.setAttribute("aria-expanded", "false");
        }
      });
    }

    document.addEventListener("keydown", (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openSearchModal();
      } else if (e.key === "Escape") {
        closeDetailModal();
        closeSearchModal();
      }
    });
  }

  /* -------------------- Bootstrap -------------------- */
  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initHeroKPIs();
    initSpotlight();
    initCatalog();
    initTimeline();
    initMap();
    initFactChecks();
    initQuiz();
    initModalsAndNavigation();

    if (typeof window.initJOVisitorCounter === "function") {
      window.initJOVisitorCounter();
    }
  });
})();
