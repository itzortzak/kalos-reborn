const LEXICON_STATE = {
  dataset: null,
  generations: { search: 0, suggest: 0 },
};
const CACHE_LIMITS = Object.freeze({ fields: 2, results: 6, suggestions: 24 });

function cached(map, key, limit, build) {
  if (map.has(key)) {
    const value = map.get(key);
    map.delete(key);
    map.set(key, value);
    return value;
  }
  const value = build();
  map.set(key, value);
  if (map.size > limit) map.delete(map.keys().next().value);
  return value;
}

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

function loadLexicon(url, requestId) {
  let dataset = LEXICON_STATE.dataset;
  if (!dataset || dataset.url !== url) {
    dataset = { url, entries: null, loading: null, fields: new Map(), results: new Map(), suggestions: new Map() };
    LEXICON_STATE.dataset = dataset;
  }
  if (dataset.entries) return Promise.resolve(dataset);
  self.postMessage({ type: "status", requestId, status: "loading" });
  if (!dataset.loading) {
    dataset.loading = fetch(url, { cache: "default" })
      .then(response => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then(payload => {
        if (!payload || !Array.isArray(payload.entries)) {
          throw new Error("Μη έγκυρη μορφή λεξικογραφικού index.");
        }
        // Keep only display and search source fields in memory. Derived keys
        // from the original JSON are not used by the Unicode-aware search.
        dataset.entries = payload.entries.map(({u,b,t,m}) => ({u,b,t,m}));
        return dataset;
      })
      .finally(() => { dataset.loading = null; });
  }
  return dataset.loading;
}

function searchDataset(dataset, options) {
  const { queryRaw, ignoreMode, locationMode, selectedTypes = [], maxResults = 120,
    offset = 0, caseSensitive = false, suggesting = false } = options;
  const scriptMode = greekQuery(queryRaw) ? "greek" : "beta";
  const needle = scriptMode === "greek"
    ? normalizeGreek(queryRaw, ignoreMode, caseSensitive)
    : normalizeBeta(queryRaw, ignoreMode);
  const mode = suggesting ? "beginning" : locationMode;
  const types = [...new Set(selectedTypes)].sort();
  const fieldKey = JSON.stringify([scriptMode, ignoreMode, scriptMode === "greek" && caseSensitive]);
  const queryKey = JSON.stringify([fieldKey, needle, mode, types]);
  const limit = suggesting ? 8 : Math.max(1, Math.min(120, Math.floor(Number(maxResults) || 120)));
  const start = suggesting ? 0 : Math.max(0, Math.floor(Number(offset) || 0));
  const result = (matches, total) => ({ matches, total, offset: start, overflow: !suggesting && total > start + matches.length, scriptMode });
  if (!needle || !types.length) return result([], 0);

  const getFields = () => cached(dataset.fields, fieldKey, CACHE_LIMITS.fields,
    () => dataset.entries.map(entry => fieldFor(entry, scriptMode, ignoreMode, caseSensitive)));
  const typeFilter = new Set(types);
  if (suggesting) {
    const matches = cached(dataset.suggestions, queryKey, CACHE_LIMITS.suggestions, () => {
      const fields = getFields();
      const seen = new Set();
      const output = [];
      for (let i=0; i<dataset.entries.length; i++) {
        const entry = dataset.entries[i];
        if (!typeFilter.has(entry.t) || !matchLocation(fields[i], needle, mode)) continue;
        const label = scriptMode === "greek" ? entry.u : entry.b;
        if (!label || seen.has(label)) continue;
        seen.add(label);
        output.push({ label, greek: entry.u || "", beta: entry.b || "" });
        if (output.length === limit) break;
      }
      return output;
    });
    return result(matches, matches.length);
  }

  // Cache only numeric row indexes, not duplicate meanings or full entries.
  // Pagination and repeated searches reuse the same result set.
  const indexes = cached(dataset.results, queryKey, CACHE_LIMITS.results, () => {
    const fields = getFields();
    const matching = [];
    for (let i=0; i<dataset.entries.length; i++) {
      if (typeFilter.has(dataset.entries[i].t) && matchLocation(fields[i], needle, mode)) matching.push(i);
    }
    return Uint32Array.from(matching);
  });
  const matches = Array.from(indexes.subarray(start, start+limit), i => dataset.entries[i]);
  return result(matches, indexes.length);
}

self.addEventListener("message", async (event) => {
  const message = event.data || {};
  if (message.type === "cancel") {
    if (message.kind === "search" || message.kind === "suggest") LEXICON_STATE.generations[message.kind]++;
    return;
  }
  if (message.type !== "search" && message.type !== "suggest") return;
  const kind = message.type;
  const suggesting = kind === "suggest";
  const generation = ++LEXICON_STATE.generations[kind];
  const current = () => generation === LEXICON_STATE.generations[kind];
  try {
    const dataset = await loadLexicon(message.lexiconUrl, message.requestId);
    // Drop superseded requests that were waiting for the same initial download.
    if (!current() || dataset !== LEXICON_STATE.dataset) return;
    const result = searchDataset(dataset, {...message, suggesting});
    self.postMessage({ type: suggesting ? "suggestions" : "result", requestId: message.requestId, ...result });
  } catch (error) {
    if (!current()) return;
    self.postMessage({
      type: suggesting ? "suggestion-error" : "error",
      requestId: message.requestId,
      message: String(error && error.message ? error.message : error),
    });
  }
});
