
const APP_STATE = {
  started: false,
  initialized: false,
  manifest: null,
  lib: null,
};

function currentBasePath() {
  const pathname = new URL(".", window.location.href).pathname;
  if (pathname === "/") return "";
  return pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

function appMountPath(relativePath = "") {
  const base = currentBasePath();
  const clean = relativePath.replace(/^\/+/, "");
  if (!clean) return `/app${base}`;
  return `/app${base}/${clean}`;
}

async function fetchManifest() {
  if (!APP_STATE.manifest) {
    const response = await fetch("assets/data/runtime-manifest.json");
    if (!response.ok) throw new Error(`Manifest HTTP ${response.status}`);
    APP_STATE.manifest = await response.json();
  }
  return APP_STATE.manifest;
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function setStatus(text, detail = "") {
  const line = document.getElementById("status-line");
  const info = document.getElementById("status-detail");
  if (line) line.textContent = text;
  if (info) info.textContent = detail;
}

function setProgress(done, total) {
  const bar = document.getElementById("progress-bar");
  const percent = total > 0 ? (done / total) * 100 : 0;
  if (bar) bar.style.width = `${percent}%`;
}

function setDiagnostic(text) {
  const target = document.getElementById("diagnostic");
  if (target) target.innerHTML = text;
}

async function initCheerpJ() {
  if (APP_STATE.initialized) return;
  if (typeof cheerpjInit !== "function") {
    throw new Error("CheerpJ loader not available");
  }
  const manifest = await fetchManifest();
  const installRoot = `/files/${manifest.installVersion}`;
  const userDir = `${installRoot}/runtime`;
  const tmpDir = `${installRoot}/tmp`;

  setStatus("Αρχικοποίηση του browser runtime…", "Φόρτωση CheerpJ και δημιουργία εικονικού περιβάλλοντος Java.");
  await cheerpjInit({
    version: 8,
    status: "default",
    clipboardMode: "permission",
    javaProperties: [
      `user.dir=${userDir}`,
      `java.io.tmpdir=${tmpDir}`,
    ],
  });
  APP_STATE.lib = await cheerpjRunLibrary("");
  APP_STATE.initialized = true;
  APP_STATE.installRoot = installRoot;
  APP_STATE.userDir = userDir;
  APP_STATE.tmpDir = tmpDir;
}

async function ensureInstalled(forceInstall = false) {
  const manifest = await fetchManifest();
  const lib = APP_STATE.lib;
  const Files = await lib.java.nio.file.Files;
  const Paths = await lib.java.nio.file.Paths;
  const StandardCopyOption = await lib.java.nio.file.StandardCopyOption;

  const dbConf = await Paths.get(`${APP_STATE.userDir}/db.conf`);
  const alreadyInstalled = await Files.exists(dbConf);

  if (alreadyInstalled && !forceInstall) {
    setStatus("Το Kalós είναι ήδη εγκατεστημένο στον browser.", `Έχουν βρεθεί τα τοπικά αρχεία στο ${APP_STATE.userDir}.`);
    setProgress(manifest.fileCount, manifest.fileCount);
    return;
  }

  setStatus(
    forceInstall ? "Επαναφορά τοπικής εγκατάστασης…" : "Πρώτη εγκατάσταση αρχείων Kalós…",
    `Αντιγραφή ${manifest.fileCount} αρχείων (${formatMB(manifest.totalBytes)}) στο μόνιμο storage του browser.`
  );

  const tmpPath = await Paths.get(APP_STATE.tmpDir);
  await Files.createDirectories(tmpPath);

  for (let index = 0; index < manifest.files.length; index += 1) {
    const item = manifest.files[index];
    const source = await Paths.get(appMountPath(`runtime/${item.path}`));
    const target = await Paths.get(`${APP_STATE.userDir}/${item.path}`);
    const parent = await target.getParent();
    if (parent) {
      await Files.createDirectories(parent);
    }
    await Files.copy(source, target, [StandardCopyOption.REPLACE_EXISTING]);
    setProgress(index + 1, manifest.fileCount);
    setStatus(
      forceInstall ? "Επαναφορά τοπικής εγκατάστασης…" : "Πρώτη εγκατάσταση αρχείων Kalós…",
      `Αντιγράφηκε: ${item.path} (${index + 1}/${manifest.fileCount})`
    );
  }
  setStatus("Η τοπική εγκατάσταση ολοκληρώθηκε.", `Τα δεδομένα του Kalós αποθηκεύτηκαν στο ${APP_STATE.userDir}.`);
}

async function bootApplication() {
  if (APP_STATE.started) return;
  APP_STATE.started = true;
  const forceInstall = new URLSearchParams(window.location.search).get("reinstall") === "1";
  try {
    await initCheerpJ();
    await ensureInstalled(forceInstall);
    setStatus("Εκκίνηση της πλήρους εφαρμογής Kalós 4.15…", "Το παράθυρο της εφαρμογής θα εμφανιστεί στη δεξιά περιοχή.");
    document.getElementById("launch-button").disabled = true;
    cheerpjCreateDisplay(-1, -1, document.getElementById("display"));
    await cheerpjRunJar(appMountPath("runtime/kalos.jar"));
    setStatus("Η εφαρμογή τερματίστηκε.", "Μπορείτε να ανανεώσετε τη σελίδα για νέα εκτέλεση.");
    setDiagnostic(`<div class="small">Η συνεδρία του Kalós έκλεισε. Για νέα εκτέλεση κάντε ανανέωση της σελίδας.</div>`);
  } catch (error) {
    console.error(error);
    setStatus("Η εκκίνηση απέτυχε.", "Δείτε τις οδηγίες διάγνωσης παρακάτω.");
    setDiagnostic(`
      <div class="alert">
        <strong>Πιθανή αιτία:</strong> ${String(error && error.message ? error.message : error)}<br/>
        Ελέγξτε ότι η σελίδα τρέχει μέσω HTTPS/GitHub Pages, ότι επιτρέπεται η φόρτωση του <code>https://cjrtnc.leaningtech.com/4.3/loader.js</code>,
        και ότι ο browser διαθέτει αρκετό persistent storage για ~${formatMB((APP_STATE.manifest && APP_STATE.manifest.totalBytes) || 0)} δεδομένων.
      </div>
    `);
  }
}

function initAppPage() {
  const bootBtn = document.getElementById("launch-button");
  if (!bootBtn) return;
  bootBtn.addEventListener("click", () => bootApplication());
  document.getElementById("reinstall-button").addEventListener("click", () => {
    const url = new URL(window.location.href);
    url.searchParams.set("reinstall", "1");
    window.location.href = url.toString();
  });

  fetchManifest()
    .then((manifest) => {
      document.getElementById("install-size").textContent = `${manifest.fileCount} αρχεία / ${formatMB(manifest.totalBytes)}`;
      setStatus("Έτοιμο για εκκίνηση.", "Πατήστε «Εκκίνηση πλήρους Kalós» για την πλήρη έκδοση.");
    })
    .catch((error) => {
      console.error(error);
      setStatus("Αποτυχία ανάγνωσης manifest.", "Λείπει το αρχείο runtime-manifest.json.");
    });

  // Automatic boot
  bootApplication();
}

document.addEventListener("DOMContentLoaded", initAppPage);
