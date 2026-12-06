/* ==========================================================================
   日本発祥大百科 (Japan Origins Atlas) — Real-Time Visitor Counter
   - 全訪問者リアルタイム集計（累計来客数 + 本日の来客数 JST + あなたの訪問回数）
   - sessionStorage により同一セッション内のリロード重複加算を防止
   - localhost / file:// 環境では非加算 (get) として本番集計を保護
   - オフライン・APIタイムアウト時はキャッシュ／ローカル記録へ自動フォールバック
   ========================================================================== */

window.JO_VISITOR_COUNTER_CONFIG = {
  baseUrl: "https://abacus.jasoncameron.dev",
  namespace: "pg-darksan.github.io",
  totalKey: "japan-origins-total",
  dailyKeyPrefix: "japan-origins-day-",
  timeoutMs: 6500
};

(function () {
  "use strict";

  const CFG = window.JO_VISITOR_COUNTER_CONFIG;
  const SESSION_FLAG = "jo_atlas_session_counted_v1";
  const PERSONAL_KEY = "jo_atlas_personal_visits_v1";
  const CACHE_KEY = "jo_atlas_counter_cache_v1";

  function getJstDateKey() {
    const now = new Date();
    const jst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    const y = jst.getUTCFullYear();
    const m = String(jst.getUTCMonth() + 1).padStart(2, "0");
    const d = String(jst.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function safeGet(store, key) {
    try {
      return store.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSet(store, key, val) {
    try {
      store.setItem(key, val);
    } catch (_) {
      // Ignore storage quota or restricted mode errors
    }
  }

  function fetchJson(url, timeoutMs) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : 0;

    return window
      .fetch(url, {
        method: "GET",
        mode: "cors",
        cache: "no-store",
        credentials: "omit",
        signal: controller ? controller.signal : undefined
      })
      .then((res) => {
        if (!res.ok) {
          const err = new Error("HTTP " + res.status);
          err.status = res.status;
          throw err;
        }
        return res.json();
      })
      .finally(() => {
        if (timer) window.clearTimeout(timer);
      });
  }

  function queryCounterKey(key, shouldHit, isLocal) {
    const mode = shouldHit && !isLocal ? "hit" : "get";
    const url = `${CFG.baseUrl}/${mode}/${encodeURIComponent(CFG.namespace)}/${encodeURIComponent(key)}`;

    return fetchJson(url, CFG.timeoutMs)
      .then((data) => {
        const raw = data && (data.value !== undefined ? data.value : data.count);
        const n = Number(raw);
        return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
      })
      .catch((err) => {
        if (err && err.status === 404 && mode === "get") {
          if (!isLocal) {
            const hitUrl = `${CFG.baseUrl}/hit/${encodeURIComponent(CFG.namespace)}/${encodeURIComponent(key)}`;
            return fetchJson(hitUrl, CFG.timeoutMs)
              .then((data) => {
                const raw = data && (data.value !== undefined ? data.value : data.count);
                const n = Number(raw);
                return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 1;
              })
              .catch(() => null);
          }
          return 0;
        }
        return null;
      });
  }

  function initVisitorCounter() {
    const headerCountEl = document.getElementById("header-visitor-count");
    const footerTotalEl = document.getElementById("footer-visitor-count");
    const footerTodayEl = document.getElementById("footer-today-count");
    const personalEl = document.getElementById("personal-visit-count");
    const statusDotEl = document.getElementById("vc-status-dot");
    const statusNoteEl = document.getElementById("vc-status-note");
    const todayDateEl = document.getElementById("vc-today-date");

    const jstDay = getJstDateKey();
    if (todayDateEl) {
      todayDateEl.textContent = `${jstDay} (JST)`;
    }

    const alreadySessionCounted = safeGet(window.sessionStorage, SESSION_FLAG) === "1";
    let personalVisits = parseInt(safeGet(window.localStorage, PERSONAL_KEY) || "0", 10);
    if (!Number.isFinite(personalVisits) || personalVisits < 0) personalVisits = 0;

    if (!alreadySessionCounted) {
      personalVisits += 1;
      safeSet(window.localStorage, PERSONAL_KEY, String(personalVisits));
    } else if (personalVisits === 0) {
      personalVisits = 1;
      safeSet(window.localStorage, PERSONAL_KEY, "1");
    }

    if (personalEl) {
      personalEl.textContent = personalVisits.toLocaleString("ja-JP");
    }

    let cache = null;
    try {
      const rawCache = safeGet(window.localStorage, CACHE_KEY);
      if (rawCache) cache = JSON.parse(rawCache);
    } catch (_) {
      cache = null;
    }

    const isLocal =
      !/^https?:$/.test(window.location.protocol) ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1" ||
      window.location.hostname === "";

    function renderCounts(totalVal, todayVal, isLive, noteText) {
      const safeTotal = Math.max(1, Math.floor(totalVal));
      const safeToday = Math.max(0, Math.floor(todayVal));
      const formattedTotal = safeTotal.toLocaleString("ja-JP");
      const formattedToday = safeToday.toLocaleString("ja-JP");

      if (headerCountEl) headerCountEl.textContent = formattedTotal;
      if (footerTotalEl) footerTotalEl.textContent = formattedTotal;
      if (footerTodayEl) footerTodayEl.textContent = formattedToday;
      if (statusDotEl) statusDotEl.classList.toggle("is-fallback", !isLive);
      if (statusNoteEl) statusNoteEl.textContent = noteText;
    }

    function applyFallback() {
      const fallbackTotal =
        cache && Number.isFinite(cache.total)
          ? Math.max(cache.total, personalVisits)
          : personalVisits;
      const fallbackToday =
        cache && cache.day === jstDay && Number.isFinite(cache.today)
          ? Math.max(1, cache.today)
          : 1;

      renderCounts(
        fallbackTotal,
        fallbackToday,
        false,
        isLocal ? "ローカル環境（公開後に全体集計）" : "オフライン記録（ローカル表示）"
      );
    }

    if (typeof window.fetch !== "function" || !/^https?:$/.test(window.location.protocol)) {
      applyFallback();
      return;
    }

    const shouldHit = !alreadySessionCounted && !isLocal;
    const dailyKey = `${CFG.dailyKeyPrefix}${jstDay}`;

    Promise.all([
      queryCounterKey(CFG.totalKey, shouldHit, isLocal),
      queryCounterKey(dailyKey, shouldHit, isLocal)
    ])
      .then(([totalRes, todayRes]) => {
        if (totalRes === null && todayRes === null) {
          applyFallback();
          return;
        }

        const totalVal =
          totalRes !== null
            ? Math.max(isLocal ? 0 : 1, totalRes)
            : cache && Number.isFinite(cache.total)
              ? Math.max(cache.total, personalVisits)
              : personalVisits;
        const todayVal =
          todayRes !== null
            ? Math.max(isLocal ? 0 : 1, todayRes)
            : cache && cache.day === jstDay && Number.isFinite(cache.today)
              ? cache.today
              : 1;

        renderCounts(
          Math.max(1, totalVal),
          todayVal,
          true,
          isLocal ? "全体集計（ローカル閲覧は非加算）" : "全訪問者リアルタイム集計"
        );

        safeSet(
          window.localStorage,
          CACHE_KEY,
          JSON.stringify({ total: Math.max(1, totalVal), today: todayVal, day: jstDay })
        );

        if (shouldHit) {
          safeSet(window.sessionStorage, SESSION_FLAG, "1");
        }
      })
      .catch(() => {
        applyFallback();
      });
  }

  window.initJOVisitorCounter = initVisitorCounter;
})();
