const LEXICON_STATE = {
  entries: null,
  loading: null,
  sourceUrl: "",
};

function greekQuery(input) {
  return /[\u0370-\u03ff\u1f00-\u1fff]/u.test(input);
}

function normalizeGreek(input, ignoreMode) {
  const value = (input || "").trim().normalize("NFC");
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

function fieldFor(entry, scriptMode, ignoreMode) {
  if (scriptMode === "greek") {
    if (ignoreMode === "all") return entry.un;
    if (ignoreMode === "longshort") return entry.ul;
    return entry.u;
  }
  if (ignoreMode === "all") return entry.bn;
  if (ignoreMode === "longshort") return entry.bl;
  return entry.b;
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
  if (message.type !== "search") return;

  const {
    requestId,
    lexiconUrl,
    queryRaw,
    ignoreMode,
    locationMode,
    selectedTypes = [],
    maxResults = 120,
  } = message;

  try {
    const entries = await loadLexicon(lexiconUrl, requestId);
    const scriptMode = greekQuery(queryRaw) ? "greek" : "beta";
    const needle = scriptMode === "greek"
      ? normalizeGreek(queryRaw, ignoreMode)
      : normalizeBeta(queryRaw, ignoreMode);
    const typeFilter = new Set(selectedTypes);
    const matches = [];
    let overflow = false;

    for (const entry of entries) {
      if (typeFilter.size && !typeFilter.has(entry.t)) continue;
      const field = fieldFor(entry, scriptMode, ignoreMode);
      if (!matchLocation(field, needle, locationMode)) continue;
      if (matches.length < maxResults) {
        matches.push(entry);
      } else {
        overflow = true;
        break;
      }
    }

    self.postMessage({
      type: "result",
      requestId,
      matches,
      overflow,
      scriptMode,
    });
  } catch (error) {
    self.postMessage({
      type: "error",
      requestId,
      message: String(error && error.message ? error.message : error),
    });
  }
});
