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
    rows.push(`<div><strong>EN</strong>: ${meanings.en.map(escapeHtml).join("; ")}</div>`);
  }
  if (Array.isArray(meanings.es) && meanings.es.length) {
    rows.push(`<div><strong>ES</strong>: ${meanings.es.map(escapeHtml).join("; ")}</div>`);
  }
  if (Array.isArray(meanings.fr) && meanings.fr.length) {
    rows.push(`<div><strong>FR</strong>: ${meanings.fr.map(escapeHtml).join("; ")}</div>`);
  }
  return rows.length
    ? `<div class="meanings">${rows.join("")}</div>`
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
  if (summary) summary.textContent = "Δώστε λήμμα ή τύπο σε ελληνικούς χαρακτήρες ή σε Beta Code.";
  setBusy(false);
}

function cancelPending() {
  const error = new DOMException("Η προηγούμενη αναζήτηση αντικαταστάθηκε.", "AbortError");
  for (const pending of SEARCH_STATE.pending.values()) pending.reject(error);
  SEARCH_STATE.pending.clear();
}

function ensureWorker() {
  if (SEARCH_STATE.worker) return SEARCH_STATE.worker;
  if (!("Worker" in window)) {
    throw new Error("Ο browser δεν υποστηρίζει Web Workers.");
  }

  const worker = new Worker(SEARCH_STATE.workerUrl);
  worker.addEventListener("message", (event) => {
    const message = event.data || {};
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
  const totalLabel = message.overflow
    ? `Πάνω από ${SEARCH_STATE.maxResults} αποτελέσματα· εμφανίζονται τα πρώτα ${SEARCH_STATE.maxResults}.`
    : `${matches.length} αποτέλεσμα${matches.length === 1 ? "" : "τα"}.`;

  summary.textContent = `${totalLabel} Αναζήτηση σε ${message.scriptMode === "greek" ? "ελληνικό" : "Beta Code"} πεδίο.`;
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

  if (!matches.length) {
    results.innerHTML = `<div class="alert">Δεν βρέθηκαν αποτελέσματα. Δοκιμάστε άλλη θέση συμβολοσειράς, άλλη βαθμίδα ανοχής ή διαφορετικό σύνολο μερών του λόγου.</div>`;
  }
}

async function runSearch() {
  const summary = document.getElementById("search-summary");
  const results = document.getElementById("search-results");
  const queryInput = document.getElementById("lexicon-query");
  if (!summary || !results || !queryInput) return;

  const queryRaw = queryInput.value.trim();
  if (!queryRaw) {
    clearResults();
    return;
  }

  if (!readSelectedTypes().length) {
    cancelPending();
    SEARCH_STATE.requestId += 1;
    clearResults();
    summary.textContent = "Επιλέξτε τουλάχιστον ένα μέρος του λόγου.";
    return;
  }
  summary.textContent = "Προετοιμασία αναζήτησης…";
  results.innerHTML = "";
  setBusy(true);

  let activeRequestId = null;

  try {
    const { requestId, promise } = searchInWorker({
      queryRaw,
      ignoreMode: document.getElementById("ignore-mode").value,
      locationMode: document.getElementById("location-mode").value,
      selectedTypes: readSelectedTypes(),
    });
    activeRequestId = requestId;
    const message = await promise;
    if (requestId !== SEARCH_STATE.requestId) return;
    renderResults(message);
  } catch (error) {
    if (error && error.name === "AbortError") return;
    console.error(error);
    summary.textContent = "Αποτυχία φόρτωσης ή αναζήτησης του λεξικού.";
    results.innerHTML = `<div class="alert">Η λειτουργία αναζήτησης δεν μπόρεσε να ολοκληρωθεί. Δοκιμάστε ανανέωση της σελίδας.</div>`;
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

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    runSearch();
  });

  reset.addEventListener("click", () => {
    cancelPending();
    SEARCH_STATE.requestId += 1;
    form.reset();
    document.querySelectorAll('input[name="pos"]').forEach((node) => { node.checked = true; });
    clearResults();
    document.getElementById("lexicon-query").focus();
  });
}

document.addEventListener("DOMContentLoaded", initLexiconSearch);
