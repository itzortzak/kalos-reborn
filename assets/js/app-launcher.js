const CHEERPJ_LOADER_URL = "https://cjrtnc.leaningtech.com/4.3/loader.js";

const APP_STATE = {
  manifest: null,
  loaderPromise: null,
  initialized: false,
  booting: false,
  completedSession: false,
  displayCreated: false,
  lib: null,
  helperLib: null,
  installRoot: "",
  userDir: "",
  tmpDir: "",
  markerPath: "",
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

function versionedAssetUrl(relativePath, version = "") {
  const url = new URL(relativePath, document.baseURI);
  if (version) url.searchParams.set("v", version);
  return url.href;
}

function formatMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatPercent(done, total) {
  if (!total) return "";
  return `${Math.min(100, Math.round((done / total) * 100))}%`;
}

function setStatus(text, detail = "") {
  const line = document.getElementById("status-line");
  const info = document.getElementById("status-detail");
  if (line) line.textContent = text;
  if (info) info.textContent = detail;
}

function setDiagnostic(content, asHtml = true) {
  const target = document.getElementById("diagnostic");
  if (!target) return;
  if (asHtml) target.innerHTML = content;
  else target.textContent = content;
}

function setProgress(done, total) {
  const wrap = document.querySelector(".progress");
  const bar = document.getElementById("progress-bar");
  if (wrap) wrap.classList.remove("indeterminate");
  const percent = total > 0 ? Math.max(0, Math.min(100, (done / total) * 100)) : 0;
  if (bar) bar.style.width = `${percent}%`;
  if (wrap) wrap.setAttribute("aria-valuenow", String(Math.round(percent)));
}

function setProgressIndeterminate(active) {
  const wrap = document.querySelector(".progress");
  const bar = document.getElementById("progress-bar");
  if (!wrap || !bar) return;
  if (active) {
    wrap.classList.add("indeterminate");
    wrap.removeAttribute("aria-valuenow");
    bar.style.width = "38%";
  } else {
    wrap.classList.remove("indeterminate");
  }
}

function setButtons({ launchDisabled, reinstallDisabled }) {
  const launch = document.getElementById("launch-button");
  const reinstall = document.getElementById("reinstall-button");
  if (typeof launchDisabled === "boolean" && launch) launch.disabled = launchDisabled;
  if (typeof reinstallDisabled === "boolean" && reinstall) reinstall.disabled = reinstallDisabled;
}

function removePlaceholder() {
  const placeholder = document.querySelector("#display .placeholder");
  if (placeholder) placeholder.remove();
}

async function fetchManifest() {
  if (!APP_STATE.manifest) {
    const response = await fetch("assets/data/runtime-manifest.json", { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`Manifest HTTP ${response.status}`);
    }
    APP_STATE.manifest = await response.json();
  }
  return APP_STATE.manifest;
}

async function ensureLoader(silent = false) {
  if (typeof window.cheerpjInit === "function") return;
  if (APP_STATE.loaderPromise) return APP_STATE.loaderPromise;

  if (!silent) {
    setStatus("Φόρτωση Java runtime…", "Το CheerpJ loader φορτώνεται μόνο όταν ζητηθεί από τον χρήστη.");
    setProgressIndeterminate(true);
  }

  APP_STATE.loaderPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHEERPJ_LOADER_URL;
    script.async = true;
    script.dataset.kalosCheerpj = "1";
    const timeout = setTimeout(() => fail("Η φόρτωση του CheerpJ ξεπέρασε τα 60 δευτερόλεπτα."), 60000);
    function fail(message) {
      clearTimeout(timeout);
      script.remove();
      reject(new Error(message));
    }
    script.onload = () => {
      clearTimeout(timeout);
      if (typeof window.cheerpjInit !== "function") {
        fail("Ο CheerpJ loader δεν παρείχε το αναμενόμενο API.");
        return;
      }
      resolve();
    };
    script.onerror = () => fail("Αδυναμία φόρτωσης του CheerpJ loader.");
    document.head.appendChild(script);
  }).catch((error) => {
    APP_STATE.loaderPromise = null;
    throw error;
  });

  return APP_STATE.loaderPromise;
}

async function initCheerpJ() {
  if (APP_STATE.initialized) return;

  const manifest = await fetchManifest();
  await ensureLoader(false);

  const installRoot = `/files/${manifest.installVersion}`;
  const userDir = `${installRoot}/runtime`;
  const tmpDir = `${installRoot}/tmp`;

  setStatus("Αρχικοποίηση περιβάλλοντος Java…", "Δημιουργία εικονικού filesystem και φόρτωση των βασικών Java βιβλιοθηκών.");
  setProgressIndeterminate(true);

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
  APP_STATE.installRoot = installRoot;
  APP_STATE.userDir = userDir;
  APP_STATE.tmpDir = tmpDir;
  APP_STATE.markerPath = `${installRoot}/.seed-version`;
  APP_STATE.initialized = true;
}

async function getFileApis() {
  const Files = await APP_STATE.lib.java.nio.file.Files;
  const Paths = await APP_STATE.lib.java.nio.file.Paths;
  return { Files, Paths };
}

async function getSeedInstaller() {
  if (!APP_STATE.helperLib) {
    const manifest = await fetchManifest();
    APP_STATE.helperLib = await cheerpjRunLibrary(appMountPath(manifest.helperJarPath));
  }
  return APP_STATE.helperLib.org.kalosreborn.SeedInstaller;
}

async function hasCompleteInstall() {
  try {
    const { Files, Paths } = await getFileApis();
    const requiredPaths = [
      APP_STATE.markerPath,
      `${APP_STATE.userDir}/db.conf`,
      `${APP_STATE.userDir}/kalos.jar`,
      `${APP_STATE.userDir}/lib/bibliotecas.jar`,
    ];
    for (const path of requiredPaths) {
      const javaPath = await Paths.get(path);
      if (!await Files.exists(javaPath)) return false;
    }
    return true;
  } catch (error) {
    console.warn("Install check failed:", error);
    return false;
  }
}

function concatenateChunks(chunks, totalBytes) {
  const output = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

async function fetchBinaryWithProgress(url, onProgress) {
  const response = await fetch(url, { cache: "force-cache", credentials: "same-origin" });
  if (!response.ok) {
    throw new Error(`Seed HTTP ${response.status}`);
  }

  const total = Number(response.headers.get("content-length")) || 0;
  if (!response.body || typeof response.body.getReader !== "function") {
    const buffer = new Uint8Array(await response.arrayBuffer());
    if (onProgress) onProgress(buffer.byteLength, total || buffer.byteLength, true);
    return buffer;
  }

  const reader = response.body.getReader();
  let output = total > 0 ? new Uint8Array(total) : null;
  let chunks = output ? null : [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    if (output && received + value.byteLength <= output.byteLength) {
      output.set(value, received);
    } else {
      if (output) {
        chunks = [output.slice(0, received)];
        output = null;
      }
      chunks.push(value);
    }

    received += value.byteLength;
    if (onProgress) onProgress(received, total, false);
  }

  if (onProgress) onProgress(received, total || received, true);

  if (output) {
    return received === output.byteLength ? output : output.slice(0, received);
  }
  return concatenateChunks(chunks, received);
}

async function verifySeed(bytes, manifest) {
  if (bytes.byteLength !== manifest.seedCompressedBytes) {
    throw new Error("Το μέγεθος του αρχείου εγκατάστασης δεν συμφωνεί με το manifest.");
  }
  if (!globalThis.crypto?.subtle || !/^[a-f0-9]{64}$/i.test(manifest.seedSha256 || "")) {
    throw new Error("Δεν είναι διαθέσιμη η επαλήθευση SHA-256. Χρησιμοποιήστε ενημερωμένο browser μέσω HTTPS.");
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== manifest.seedSha256.toLowerCase()) {
    throw new Error("Αποτυχία ελέγχου SHA-256. Το αρχείο δεν εγκαταστάθηκε.");
  }
}

async function installSeed(forceInstall = false) {
  const manifest = await fetchManifest();

  if (!forceInstall && await hasCompleteInstall()) {
    setProgress(manifest.fileCount, manifest.fileCount);
    setStatus("Το Kalós είναι ήδη εγκατεστημένο στον browser.", "Χρησιμοποιείται το τοπικό runtime του προηγούμενου επιτυχούς launch.");
    setDiagnostic(
      `<div class="small">Βρέθηκε ολοκληρωμένη τοπική εγκατάσταση του <strong>${manifest.installVersion}</strong>. Οι επόμενες εκκινήσεις παρακάμπτουν τη λήψη του seed και ξεκινούν από τα ήδη αποθηκευμένα αρχεία.</div>`
    );
    return false;
  }

  const SeedInstaller = await getSeedInstaller();

  if (forceInstall) {
    setStatus("Καθαρή επανεγκατάσταση…", "Η προηγούμενη εγκατάσταση θα αντικατασταθεί αφού ελεγχθεί η νέα λήψη.");
  }

  setDiagnostic(
    `<div class="small">Η optimized έκδοση κατεβάζει ένα ενιαίο συμπιεσμένο runtime seed αντί για εκατοντάδες επιμέρους requests. Το versioned archive μπορεί να επαναχρησιμοποιηθεί από την προσωρινή μνήμη του browser, ενώ το εγκατεστημένο runtime παραμένει στο persistent storage.</div>`
  );

  let lastDownloaded = 0;
  let lastPaint = 0;
  setStatus(
    "Λήψη συμπιεσμένου runtime seed…",
    `Μεταφέρονται ${formatMB(manifest.seedCompressedBytes)} αντί για ${formatMB(manifest.totalBytes)} raw runtime.`
  );

  const seedUrl = versionedAssetUrl(manifest.seedArchive, manifest.installVersion);
  const seedBytes = await fetchBinaryWithProgress(seedUrl, (done, total, complete) => {
    lastDownloaded = done;
    const now = performance.now();
    if (!complete && now - lastPaint < 100) return;
    lastPaint = now;

    if (total > 0) {
      setProgress(done, total);
      setStatus(
        "Λήψη συμπιεσμένου runtime seed…",
        `${formatMB(done)} από ${formatMB(total)} · ${formatPercent(done, total)}`
      );
    } else {
      setProgressIndeterminate(true);
      setStatus(
        "Λήψη συμπιεσμένου runtime seed…",
        `Μεταφέρθηκαν ${formatMB(done)} μέχρι στιγμής.`
      );
    }
  });

  setStatus("Έλεγχος ακεραιότητας…", "Επαλήθευση μεγέθους και SHA-256 του αρχείου εγκατάστασης.");
  setProgressIndeterminate(true);
  await verifySeed(seedBytes, manifest);
  if (forceInstall) await SeedInstaller.deleteRecursively(APP_STATE.installRoot);
  cheerpOSAddStringFile("/str/runtime-seed.zip", seedBytes);

  setStatus(
    "Τοπική εγκατάσταση του runtime…",
    `Αποσυμπίεση ${manifest.fileCount} αρχείων (${formatMB(manifest.totalBytes)}) στο persistent storage του browser.`
  );
  setProgressIndeterminate(true);

  let resultText;
  try {
    resultText = await SeedInstaller.extractZip(
    "/str/runtime-seed.zip",
    APP_STATE.userDir,
    APP_STATE.markerPath,
    manifest.installVersion,
    true
  );

  } finally {
    if (typeof cheerpOSRemoveStringFile === "function") {
      try {
        cheerpOSRemoveStringFile("/str/runtime-seed.zip");
      } catch (error) {
        console.warn("Unable to remove /str/runtime-seed.zip:", error);
      }
    }
  }

  const result = JSON.parse(String(resultText));
  setProgress(manifest.fileCount, manifest.fileCount);
  setStatus(
    "Η τοπική εγκατάσταση ολοκληρώθηκε.",
    `Εγκαταστάθηκαν ${result.files} αρχεία. Πρώτη λήψη: ${formatMB(lastDownloaded || manifest.seedCompressedBytes)}.`
  );
  return true;
}

async function launchKalos(forceInstall = false) {
  if (APP_STATE.booting || APP_STATE.completedSession) return;

  APP_STATE.booting = true;
  setButtons({ launchDisabled: true, reinstallDisabled: true });

  try {
    const manifest = await fetchManifest();
    await initCheerpJ();
    await installSeed(forceInstall);

    removePlaceholder();
    if (!APP_STATE.displayCreated) {
      cheerpjCreateDisplay(-1, -1, document.getElementById("display"));
      APP_STATE.displayCreated = true;
    }

    const classpath = manifest.mainClasspath
      .map((item) => `${APP_STATE.userDir}/${item.replace(/^\/+/, "")}`)
      .join(":");

    setStatus(
      "Εκκίνηση της πλήρους εφαρμογής Kalós 4.15…",
      "Η εφαρμογή ανοίγει από το τοπικά εγκατεστημένο runtime του browser."
    );
    setProgressIndeterminate(true);
    setDiagnostic(
      `<div class="small">Η συνεδρία τρέχει τώρα από τα τοπικά αρχεία του browser. Για εξαγωγές αρχείων μέσα από το Kalós χρησιμοποιήστε τον φάκελο <code>/files/downloads/</code>.</div>`
    );

    const exitCode = await cheerpjRunMain(manifest.mainClass, classpath);

    APP_STATE.completedSession = true;
    setProgressIndeterminate(false);
    setStatus("Η εφαρμογή τερματίστηκε.", exitCode === 0 ? "Ανανεώστε τη σελίδα για νέα εκτέλεση." : `Exit code ${exitCode}.`);
    setDiagnostic(
      `<div class="small">Η συνεδρία του Kalós έκλεισε. Για νέα εκτέλεση ανανεώστε τη σελίδα. Η τοπική εγκατάσταση παραμένει αποθηκευμένη στον browser.</div>`
    );
  } catch (error) {
    console.error(error);
    APP_STATE.booting = false;
    setButtons({ launchDisabled: false, reinstallDisabled: false });
    setProgressIndeterminate(false);
    setStatus("Η εκκίνηση απέτυχε.", "Δείτε τις οδηγίες διάγνωσης παρακάτω.");
    setDiagnostic(
      `Πιθανή αιτία: ${String(error?.message || error)}. Ελέγξτε τη σύνδεση HTTPS, τη δυνατότητα πρόσβασης στον CheerpJ και τον διαθέσιμο χώρο. Μπορείτε να δοκιμάσετε ξανά ή να χρησιμοποιήσετε το γρήγορο λεξικό.`,
      false
    );
    return;
  }

  APP_STATE.booting = false;
  setButtons({ launchDisabled: true, reinstallDisabled: true });
}

function initViewControls() {
  const page = document.querySelector(".app-page");
  const expand = document.getElementById("expand-button");
  const fullscreen = document.getElementById("fullscreen-button");
  const status = document.getElementById("view-status");
  if (!page || !expand || !fullscreen || !status) return;
  expand.addEventListener("click", () => {
    const expanded = page.classList.toggle("expanded-view");
    expand.setAttribute("aria-pressed", String(expanded));
    expand.textContent = expanded ? "Εμφάνιση οδηγιών" : "Διευρυμένη προβολή";
    status.textContent = expanded ? "Οι οδηγίες έχουν συμπτυχθεί. Μπορείτε να τις επαναφέρετε από τη γραμμή εργαλείων." : "";
    window.dispatchEvent(new Event("resize"));
  });
  if (document.fullscreenEnabled && typeof page.requestFullscreen === "function") {
    fullscreen.hidden = false;
    fullscreen.addEventListener("click", async () => {
      try {
        if (document.fullscreenElement === page) await document.exitFullscreen();
        else await page.requestFullscreen();
      } catch {
        status.textContent = "Η πλήρης οθόνη δεν είναι διαθέσιμη. Χρησιμοποιήστε τη διευρυμένη προβολή.";
      }
    });
    document.addEventListener("fullscreenchange", () => {
      const active = document.fullscreenElement === page;
      fullscreen.setAttribute("aria-pressed", String(active));
      fullscreen.textContent = active ? "Έξοδος πλήρους οθόνης" : "Πλήρης οθόνη";
      window.dispatchEvent(new Event("resize"));
    });
  }
}

async function initAppPage() {
  initViewControls();
  const launchButton = document.getElementById("launch-button");
  const reinstallButton = document.getElementById("reinstall-button");
  if (!launchButton || !reinstallButton) return;

  launchButton.addEventListener("click", () => launchKalos(false));
  reinstallButton.addEventListener("click", () => {
    if (window.confirm("Η καθαρή επανεγκατάσταση αντικαθιστά τα τοπικά αρχεία του Kalós και ενδέχεται να διαγράψει τοπικές ρυθμίσεις. Αποθηκεύστε πρώτα τυχόν αρχεία εργασίας. Συνέχεια;")) launchKalos(true);
  });



  try {
    const manifest = await fetchManifest();
    const savings = manifest.totalBytes > 0
      ? Math.round((1 - (manifest.seedCompressedBytes / manifest.totalBytes)) * 100)
      : 0;

    const installSize = document.getElementById("install-size");
    const seedSize = document.getElementById("seed-size");

    if (installSize) {
      installSize.textContent = `${manifest.fileCount} αρχεία / ${formatMB(manifest.totalBytes)}`;
    }
    if (seedSize) {
      seedSize.textContent = `${formatMB(manifest.seedCompressedBytes)} (${savings}% μικρότερη πρώτη μεταφορά)`;
    }

    setStatus("Έτοιμο για εκκίνηση.", "Το Java runtime φορτώνεται μόνο όταν πατήσετε «Εκκίνηση πλήρους Kalós».");
    setProgress(0, 1);
    setDiagnostic(
      `<div class="small">Η σελίδα παραμένει ελαφριά στην αρχική φόρτωση. Ο Java loader και το συμπιεσμένο runtime seed ζητούνται μόνο κατά την πρώτη πραγματική εκκίνηση της εφαρμογής.</div>`
    );
  } catch (error) {
    console.error(error);
    setStatus("Αποτυχία ανάγνωσης manifest.", "Λείπει ή δεν διαβάζεται το αρχείο runtime-manifest.json.");
    setDiagnostic(`Σφάλμα manifest: ${String(error?.message || error)}`, false);
  }
}

document.addEventListener("DOMContentLoaded", initAppPage);
