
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

const SEARCH_STATE = {
  data: null,
  loading: null,
  maxResults: 120,
};

function greekQuery(input) {
  return /[\u0370-\u03ff\u1f00-\u1fff]/u.test(input);
}

function normalizeGreek(input, ignoreMode) {
  let value = (input || "").trim().normalize("NFC");
  if (ignoreMode === "longshort") {
    return value.normalize("NFD").replace(/[\u0304\u0306]/gu, "").normalize("NFC");
  }
  if (ignoreMode === "all") {
    return value.normalize("NFD").replace(/[\u0300-\u036f\u1dc0-\u1dff]/gu, "").normalize("NFC");
  }
  return value;
}

function normalizeBeta(input, ignoreMode) {
  let value = (input || "").trim().toUpperCase();
  if (ignoreMode === "longshort") {
    return value.replace(/_/g, "");
  }
  if (ignoreMode === "all") {
    return value.replace(/[^A-Z]/g, "");
  }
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
  if (!needle) return false;
  if (!haystack) return false;
  if (mode === "exact") return haystack === needle;
  if (mode === "end") return haystack.endsWith(needle);
  if (mode === "middle") return haystack.includes(needle);
  return haystack.startsWith(needle);
}

function meaningsMarkup(entry) {
  const rows = [];
  if (entry.m.en && entry.m.en.length) rows.push(`<div><strong>EN</strong>: ${entry.m.en.join("; ")}</div>`);
  if (entry.m.es && entry.m.es.length) rows.push(`<div><strong>ES</strong>: ${entry.m.es.join("; ")}</div>`);
  if (entry.m.fr && entry.m.fr.length) rows.push(`<div><strong>FR</strong>: ${entry.m.fr.join("; ")}</div>`);
  return rows.length ? `<div class="meanings">${rows.join("")}</div>` : `<div class="small">Δεν υπάρχει καταχωρισμένη σημασία στο εξαγόμενο σύνολο.</div>`;
}

async function loadLexicon() {
  if (SEARCH_STATE.data) return SEARCH_STATE.data;
  if (!SEARCH_STATE.loading) {
    SEARCH_STATE.loading = fetch("data/lexicon-index.json")
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload) => {
        SEARCH_STATE.data = payload;
        return payload;
      });
  }
  return SEARCH_STATE.loading;
}

function readSelectedTypes() {
  return Array.from(document.querySelectorAll('input[name="pos"]:checked')).map((node) => node.value);
}

function clearResults() {
  document.getElementById("search-results").innerHTML = "";
  document.getElementById("search-summary").textContent = "";
}

async function runSearch() {
  const summary = document.getElementById("search-summary");
  const resultsEl = document.getElementById("search-results");
  const queryRaw = document.getElementById("lexicon-query").value.trim();
  if (!queryRaw) {
    summary.textContent = "Δώστε λήμμα ή τύπο σε ελληνικούς χαρακτήρες ή σε Beta Code.";
    resultsEl.innerHTML = "";
    return;
  }

  summary.textContent = "Φόρτωση λεξικού…";
  resultsEl.innerHTML = "";

  try {
    const payload = await loadLexicon();
    const scriptMode = greekQuery(queryRaw) ? "greek" : "beta";
    const ignoreMode = document.getElementById("ignore-mode").value;
    const locationMode = document.getElementById("location-mode").value;
    const selectedTypes = new Set(readSelectedTypes());

    const needle = scriptMode === "greek" ? normalizeGreek(queryRaw, ignoreMode) : normalizeBeta(queryRaw, ignoreMode);

    const matches = [];
    for (const entry of payload.entries) {
      if (selectedTypes.size && !selectedTypes.has(entry.t)) continue;
      const field = fieldFor(entry, scriptMode, ignoreMode);
      if (!matchLocation(field, needle, locationMode)) continue;
      matches.push(entry);
      if (matches.length >= SEARCH_STATE.maxResults + 1) break;
    }

    const totalLabel = matches.length > SEARCH_STATE.maxResults
      ? `Πάνω από ${SEARCH_STATE.maxResults} αποτελέσματα· εμφανίζονται τα πρώτα ${SEARCH_STATE.maxResults}.`
      : `${matches.length} αποτέλεσμα${matches.length === 1 ? "" : "τα"}.`;

    summary.textContent = `${totalLabel} Αναζήτηση σε ${scriptMode === "greek" ? "ελληνικό" : "Beta Code"} πεδίο.`;
    const visible = matches.slice(0, SEARCH_STATE.maxResults);
    resultsEl.innerHTML = visible.map((entry) => `
      <article class="result-card">
        <div class="result-head">
          <div>
            <div class="result-greek">${entry.u || entry.b}</div>
            <div class="result-beta">${entry.b}</div>
          </div>
          <div class="badge">${TYPE_LABELS[entry.t] || entry.t}</div>
        </div>
        ${meaningsMarkup(entry)}
      </article>
    `).join("");

    if (!visible.length) {
      resultsEl.innerHTML = `<div class="alert">Δεν βρέθηκαν αποτελέσματα. Δοκιμάστε άλλη θέση συμβολοσειράς, άλλη βαθμίδα ανοχής ή διαφορετικό σύνολο μερών του λόγου.</div>`;
    }
  } catch (error) {
    console.error(error);
    summary.textContent = "Αποτυχία φόρτωσης του λεξικού.";
    resultsEl.innerHTML = `<div class="alert">Η φόρτωση του αρχείου <code>data/lexicon-index.json</code> απέτυχε.</div>`;
  }
}

function initLexiconSearch() {
  const form = document.getElementById("lexicon-search-form");
  if (!form) return;
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    runSearch();
  });
  document.getElementById("lexicon-reset").addEventListener("click", () => {
    form.reset();
    document.querySelectorAll('input[name="pos"]').forEach((node) => { node.checked = true; });
    clearResults();
  });
}
document.addEventListener("DOMContentLoaded", initLexiconSearch);
