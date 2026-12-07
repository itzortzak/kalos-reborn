const LEXICON_STATE = {
  entries: null,
  loading: null,
  sourceUrl: "",
};

function greekQuery(input) {
  return /[\u0370-\u03ff\u1f00-\u1fff]/u.test(input);
}

function normalizeGreek(input, ignoreMode, caseSensitive = false) {
  let value = (input || "").trim().normalize("NFC");
  if (!caseSensitive) value = value.toLowerCase().replace(/ς/g, "σ");
  if (ignoreMode === "longshort") {
    return value.normalize("NFD").replace(/[\u0304\u0306]/gu, "").normalize("NFC");
  }
  if (ignoreMode === "all") {
    return value.normalize("NFD").replace(/[\u0300-\u036f\u1dc0-\u1dff]/gu, "").normalize("NFC");
  }
  return value;
}

function normalizeBeta(input, ignoreMode) {
  const value = (input || "").trim().toUpperCase();
  if (ignoreMode === "longshort") return value.replace(/_/g, "");
  if (ignoreMode === "all") return value.replace(/[^A-Z]/g, "");
  return value;
}

function fieldFor(entry, scriptMode, ignoreMode, caseSensitive) {
  // Use the preserved spelling as the source, not a rewritten lexicon.
  if (scriptMode === "greek") return normalizeGreek(entry.u, ignoreMode, caseSensitive);
  return normalizeBeta(entry.b, ignoreMode);
}

function matchLocation(haystack, needle, mode) {
  if (!needle || !haystack) return false;
  if (mode === "exact") return haystack === needle;
  if (mode === "end") return haystack.endsWith(needle);
  if (mode === "middle") return haystack.includes(needle);
  return haystack.startsWith(needle);
}

async function loadLexicon(url, requestId) {
  if (LEXICON_STATE.entries && LEXICON_STATE.sourceUrl === url) {
    return LEXICON_STATE.entries;
  }

  if (!LEXICON_STATE.loading || LEXICON_STATE.sourceUrl !== url) {
    LEXICON_STATE.sourceUrl = url;
    self.postMessage({ type: "status", requestId, status: "loading" });
    LEXICON_STATE.loading = fetch(url, { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload) => {
        if (!payload || !Array.isArray(payload.entries)) {
          throw new Error("Μη έγκυρη μορφή λεξικογραφικού index.");
        }
        LEXICON_STATE.entries = payload.entries;
        return LEXICON_STATE.entries;
      })
      .catch((error) => {
        LEXICON_STATE.loading = null;
        LEXICON_STATE.entries = null;
        throw error;
      });
  }

  return LEXICON_STATE.loading;
}

self.addEventListener("message", async (event) => {
  const message = event.data || {};
  if (message.type !== "search" && message.type !== "suggest") return;
  const suggesting = message.type === "suggest";

  const {
    requestId,
    lexiconUrl,
    queryRaw,
    ignoreMode,
    locationMode,
    selectedTypes = [],
    maxResults = 120,
    offset = 0,
    caseSensitive = false,
  } = message;

  try {
    const entries = await loadLexicon(lexiconUrl, requestId);
    const scriptMode = greekQuery(queryRaw) ? "greek" : "beta";
    const needle = scriptMode === "greek"
      ? normalizeGreek(queryRaw, ignoreMode, caseSensitive)
      : normalizeBeta(queryRaw, ignoreMode);
    const typeFilter = new Set(selectedTypes);
    const matches = [];
    const seen = new Set();
    const limit = suggesting ? 8 : Math.max(1, Math.min(120, Number(maxResults) || 120));
    const start = suggesting ? 0 : Math.max(0, Math.floor(Number(offset) || 0));
    let total = 0;

    for (const entry of entries) {
      if (!typeFilter.has(entry.t)) continue;
      const field = fieldFor(entry, scriptMode, ignoreMode, caseSensitive);
      if (!matchLocation(field, needle, suggesting ? "beginning" : locationMode)) continue;
      if (suggesting) {
        const label = scriptMode === "greek" ? entry.u : entry.b;
        if (!label || seen.has(label)) continue;
        seen.add(label);
        matches.push({ label, greek: entry.u || "", beta: entry.b || "" });
        if (matches.length >= limit) break;
      } else {
        if (total >= start && matches.length < limit) matches.push(entry);
        total++;
      }
    }

    self.postMessage({
      type: suggesting ? "suggestions" : "result",
      requestId,
      matches,
      total,
      offset: start,
      overflow: total > start + matches.length,
      scriptMode,
    });
  } catch (error) {
    self.postMessage({
      type: suggesting ? "suggestion-error" : "error",
      requestId,
      message: String(error && error.message ? error.message : error),
    });
  }
});
