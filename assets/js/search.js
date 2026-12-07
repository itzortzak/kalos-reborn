const TYPE_LABELS = {
  VER: "Ρήμα",
  SUS: "Ουσιαστικό",
  ADJ: "Επίθετο",
  ADV: "Επίρρημα",
  ART: "Άρθρο",
  CONJ: "Σύνδεσμος",
  PREP: "Πρόθεση",
  INTERJ: "Επιφώνημα",
  PPE: "Προσωπική αντωνυμία",
  PREF: "Ανακλαστική αντωνυμία",
  PREL: "Αναφορική αντωνυμία",
  PRINT: "Ερωτηματική αντωνυμία",
  PRONINDEF: "Αόριστη αντωνυμία",
};

const SCRIPT_URL = document.currentScript && document.currentScript.src
  ? document.currentScript.src
  : new URL("assets/js/search.js", document.baseURI).href;

const SEARCH_STATE = {
  worker: null,
  pending: new Map(),
  requestId: 0,
  maxResults: 120,
  suggestionId: 0,
  suggestionTimer: null,
  activeQuery: null,
  workerUrl: new URL("search-worker.js", SCRIPT_URL).href,
  lexiconUrl: new URL("../../data/lexicon-index.json", SCRIPT_URL).href,
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function meaningsMarkup(entry) {
  const rows = [];
  const meanings = entry && entry.m ? entry.m : {};
  if (Array.isArray(meanings.en) && meanings.en.length) {
    rows.push(`<div data-language="en"><strong>EN</strong>: ${meanings.en.map(escapeHtml).join("; ")}</div>`);
  }
  if (Array.isArray(meanings.es) && meanings.es.length) {
    rows.push(`<div data-language="es"><strong>ES</strong>: ${meanings.es.map(escapeHtml).join("; ")}</div>`);
  }
  if (Array.isArray(meanings.fr) && meanings.fr.length) {
    rows.push(`<div data-language="fr"><strong>FR</strong>: ${meanings.fr.map(escapeHtml).join("; ")}</div>`);
  }
  return rows.length
    ? `<div class="meanings">${rows.join("")}<div class="small meaning-unavailable" hidden>Δεν υπάρχει καταχωρισμένη σημασία στην επιλεγμένη γλώσσα.</div></div>`
    : `<div class="small">Δεν υπάρχει καταχωρισμένη σημασία στο εξαγόμενο σύνολο.</div>`;
}

function readSelectedTypes() {
  return Array.from(document.querySelectorAll('input[name="pos"]:checked')).map((node) => node.value);
}

function setBusy(active) {
  const results = document.getElementById("search-results");
  const form = document.getElementById("lexicon-search-form");
  if (results) results.setAttribute("aria-busy", String(active));
  if (form) {
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.disabled = active;
  }
}

function clearResults() {
  const results = document.getElementById("search-results");
  const summary = document.getElementById("search-summary");
  if (results) results.innerHTML = "";
  if (summary) summary.textContent = "Δώστε λήμμα σε ελληνικούς χαρακτήρες ή σε Beta Code.";
  document.getElementById("search-pages").hidden = true;
  SEARCH_STATE.activeQuery = null;
  window.KalosStudy?.setRows([], []);
  setBusy(false);
}

function cancelPending() {
  const error = new DOMException("Η προηγούμενη αναζήτηση αντικαταστάθηκε.", "AbortError");
  for (const pending of SEARCH_STATE.pending.values()) pending.reject(error);
  SEARCH_STATE.pending.clear();
  SEARCH_STATE.worker?.postMessage({ type: "cancel", kind: "search" });
}

function ensureWorker() {
  if (SEARCH_STATE.worker) return SEARCH_STATE.worker;
  if (!("Worker" in window)) {
    throw new Error("Ο browser δεν υποστηρίζει Web Workers.");
  }

  const worker = new Worker(SEARCH_STATE.workerUrl);
  worker.addEventListener("message", (event) => {
    const message = event.data || {};
    if (message.type === "suggestions" || message.type === "suggestion-error") {
      if (message.requestId === "suggest-" + SEARCH_STATE.suggestionId) {
        renderSuggestions(message.type === "suggestions" ? message.matches : []);
      }
      return;
    }
    const pending = SEARCH_STATE.pending.get(message.requestId);

    if (message.type === "status") {
      if (message.requestId === SEARCH_STATE.requestId && message.status === "loading") {
        const summary = document.getElementById("search-summary");
        if (summary) summary.textContent = "Φόρτωση και προετοιμασία λεξικού…";
      }
      return;
    }

    if (!pending) return;
    SEARCH_STATE.pending.delete(message.requestId);

    if (message.type === "result") pending.resolve(message);
    else pending.reject(new Error(message.message || "Αποτυχία αναζήτησης."));
  });

  worker.addEventListener("error", (event) => {
    const error = new Error(event.message || "Αποτυχία εκκίνησης του search worker.");
    for (const pending of SEARCH_STATE.pending.values()) pending.reject(error);
    SEARCH_STATE.pending.clear();
    worker.terminate();
    SEARCH_STATE.worker = null;
    closeSuggestions();
  });

  SEARCH_STATE.worker = worker;
  return worker;
}

function searchInWorker(payload) {
  cancelPending();
  const requestId = ++SEARCH_STATE.requestId;
  const worker = ensureWorker();
  const promise = new Promise((resolve, reject) => {
    SEARCH_STATE.pending.set(requestId, { resolve, reject });
  });

  worker.postMessage({
    type: "search",
    requestId,
    lexiconUrl: SEARCH_STATE.lexiconUrl,
    maxResults: SEARCH_STATE.maxResults,
    ...payload,
  });

  return { requestId, promise };
}

function renderResults(message) {
  const summary = document.getElementById("search-summary");
  const results = document.getElementById("search-results");
  if (!summary || !results) return;

  const matches = Array.isArray(message.matches) ? message.matches : [];
  const total = message.total;
  const offset = message.offset;
  const totalLabel = total === 0 ? "0 αποτελέσματα." :
    `${offset + 1}–${offset + matches.length} από ${total} ${total === 1 ? "αποτέλεσμα" : "αποτελέσματα"}.`;
  summary.textContent = `${totalLabel} Αναζήτηση σε ${message.scriptMode === "greek" ? "ελληνικό" : "Beta Code"} πεδίο.`;
  const pages = document.getElementById("search-pages");
  pages.hidden = total <= SEARCH_STATE.maxResults;
  document.getElementById("search-prev").disabled = offset === 0;
  document.getElementById("search-next").disabled = offset + matches.length >= total;
  if (SEARCH_STATE.activeQuery) SEARCH_STATE.activeQuery.offset = offset;
  results.innerHTML = matches.map((entry) => `
    <article class="result-card">
      <div class="result-head">
        <div>
          <div class="result-greek">${escapeHtml(entry.u || entry.b)}</div>
          <div class="result-beta">${escapeHtml(entry.b)}</div>
        </div>
        <div class="badge">${escapeHtml(TYPE_LABELS[entry.t] || entry.t)}</div>
      </div>
      ${meaningsMarkup(entry)}
    </article>
  `).join("");

  window.KalosStudy?.setRows(matches, [...results.querySelectorAll(".result-card")]);
  if (!matches.length) {
    results.innerHTML = `<div class="alert">Δεν βρέθηκαν αποτελέσματα. Δοκιμάστε άλλη θέση συμβολοσειράς, άλλη βαθμίδα ανοχής ή διαφορετικό σύνολο μερών του λόγου.</div>`;
  }
}

function readQuery() {
  return {
    queryRaw: document.getElementById("lexicon-query").value.trim(),
    ignoreMode: document.getElementById("ignore-mode").value,
    locationMode: document.getElementById("location-mode").value,
    caseSensitive: document.getElementById("case-sensitive").checked,
    selectedTypes: readSelectedTypes(),
  };
}

function closeSuggestions() {
  clearTimeout(SEARCH_STATE.suggestionTimer);
  SEARCH_STATE.suggestionId++;
  SEARCH_STATE.worker?.postMessage({ type: "cancel", kind: "suggest" });
  renderSuggestions([]);
}

function renderSuggestions(items) {
  const box = document.getElementById("lexicon-suggestions");
  if (!box) return;
  box.replaceChildren();
  box.hidden = !items.length;
  for (const item of items) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button secondary suggestion";
    button.textContent = item.label;
    button.addEventListener("click", () => {
      document.getElementById("lexicon-query").value = item.label;
      document.getElementById("location-mode").value = "exact";
      runSearch();
      document.getElementById("lexicon-query").focus();
    });
    box.appendChild(button);
  }
}

function scheduleSuggestions() {
  closeSuggestions();
  const payload = readQuery();
  if (Array.from(payload.queryRaw).length < 2 || !payload.selectedTypes.length ||
      document.getElementById("location-mode").value !== "beginning") return;
  const id = "suggest-" + SEARCH_STATE.suggestionId;
  SEARCH_STATE.suggestionTimer = setTimeout(() => {
    try {
      ensureWorker().postMessage({
        type: "suggest", requestId: id, lexiconUrl: SEARCH_STATE.lexiconUrl, ...payload,
      });
    } catch (error) {
      console.warn("Suggestions unavailable", error);
    }
  }, 250);
}

function invalidateResults() {
  cancelPending();
  SEARCH_STATE.requestId++;
  clearResults();
}

async function runSearch(offset = 0) {
  const summary = document.getElementById("search-summary");
  const results = document.getElementById("search-results");
  const queryInput = document.getElementById("lexicon-query");
  if (!summary || !results || !queryInput) return;

  closeSuggestions();
  const payload = offset > 0 && SEARCH_STATE.activeQuery ? SEARCH_STATE.activeQuery : readQuery();
  if (!payload.queryRaw) {
    invalidateResults();
    return;
  }

  if (!payload.selectedTypes.length) {
    invalidateResults();
    summary.textContent = "Επιλέξτε τουλάχιστον ένα μέρος του λόγου.";
    return;
  }
  SEARCH_STATE.activeQuery = { ...payload, offset };
  document.getElementById("search-pages").hidden = true;
  summary.textContent = "Προετοιμασία αναζήτησης…";
  results.innerHTML = "";
  window.KalosStudy?.setRows([], []);
  setBusy(true);

  let activeRequestId = null;

  try {
    const { requestId, promise } = searchInWorker({ ...payload, offset });
    activeRequestId = requestId;
    const message = await promise;
    if (requestId !== SEARCH_STATE.requestId) return;
    renderResults(message);
    if (offset === 0) window.KalosStudy?.record(payload.queryRaw);
  } catch (error) {
    if (error && error.name === "AbortError") return;
    if (activeRequestId !== null && activeRequestId !== SEARCH_STATE.requestId) return;
    console.error(error);
    summary.textContent = "Αποτυχία φόρτωσης ή αναζήτησης του λεξικού.";
    results.innerHTML = `<div class="alert">Η λειτουργία αναζήτησης δεν μπόρεσε να ολοκληρωθεί. Δοκιμάστε ξανά την αναζήτηση αφού ελέγξετε τη σύνδεσή σας.</div>`;
  } finally {
    if (activeRequestId === null || activeRequestId === SEARCH_STATE.requestId) {
      setBusy(false);
    }
  }
}

function initLexiconSearch() {
  const form = document.getElementById("lexicon-search-form");
  const reset = document.getElementById("lexicon-reset");
  if (!form || !reset) return;
  if(window.KalosStudy) window.KalosStudy.search = () => runSearch();
  for(const [id,checked] of [["pos-all",true],["pos-none",false]]){
    document.getElementById(id).addEventListener("click",()=>{
      document.querySelectorAll('input[name="pos"]').forEach(node=>{node.checked=checked;});
      invalidateResults();scheduleSuggestions();
    });
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    runSearch();
  });

  const input = document.getElementById("lexicon-query");
  input.addEventListener("input", (event) => {
    invalidateResults();
    if (!event.isComposing) scheduleSuggestions();
  });
  input.addEventListener("compositionend", scheduleSuggestions);
  input.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") closeSuggestions();
    if (event.key === "ArrowDown") {
      const first = document.querySelector("#lexicon-suggestions button");
      if (first) { event.preventDefault(); first.focus(); }
    }
  });
  document.getElementById("lexicon-suggestions").addEventListener("keydown", (event) => {
    if (event.key === "Escape") { closeSuggestions(); input.focus(); }
  });
  form.addEventListener("change", (event) => {
    if (event.target === input || event.target.closest("#polytonic-keyboard")) return;
    invalidateResults();
    scheduleSuggestions();
  });
  document.getElementById("search-prev").addEventListener("click", () => {
    if (SEARCH_STATE.activeQuery) runSearch(Math.max(0, SEARCH_STATE.activeQuery.offset - SEARCH_STATE.maxResults));
  });
  document.getElementById("search-next").addEventListener("click", () => {
    if (SEARCH_STATE.activeQuery) runSearch(SEARCH_STATE.activeQuery.offset + SEARCH_STATE.maxResults);
  });
  reset.addEventListener("click", () => {
    closeSuggestions();
    cancelPending();
    SEARCH_STATE.requestId += 1;
    form.reset();
    document.querySelectorAll('input[name="pos"]').forEach((node) => { node.checked = true; });
    clearResults();
    document.getElementById("lexicon-query").focus();
  });
}

document.addEventListener("DOMContentLoaded", initLexiconSearch);
