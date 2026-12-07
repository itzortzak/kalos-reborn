# Release readiness and compatibility

## Automated checks

- Existing Node regression suite: JavaScript syntax, actual ZIP SHA-256 and length, ZIP test, real lexicon query, keyboard logic, study tools and worker caches.
- New Playwright matrix: Chromium, Firefox, WebKit on Linux, using a local HTTP server. The tests use the real local lexicon; no lexicon export is uploaded as a CI artifact. The launcher test intentionally blocks the external loader and verifies lazy loading/retry; this is NOT a successful Java/Swing execution.
- Browser scenarios: search, selection of language, local storage, favorites and filtered reopening, history opt-in/out, JSON download, keyboard, pagination, 390 px viewport, expanded view and loader failure.
- Native Safari/iOS, Android hardware, assistive technology and full CheerpJ launch still require manual verification. WebKit on Linux is not identical to Safari on Apple hardware.
- No WCAG conformance claim is made. Manual checks: Tab/Shift+Tab, focus visibility, 200% zoom, screen reader reading of status messages, mobile touch selection, full Swing keyboard interactions.

## Manual runtime verification (before publication)

1. Use a disposable browser profile with HTTPS and adequate storage.
2. Launch once; check actual seed download, extraction, dictionary, morphological analysis and inflection.
3. Reload and verify stored installation is reused; test failure and retry.
4. Test fullscreen and expanded view, file exports, reinstall only in disposable profile.
5. Record browser/OS versions, date, and results; do not treat a stubbed test as Java runtime validation.

## Rights gate (unresolved)

The 2009 user guide explicitly names Esplugas and Díaz. Historical descriptions of free access do not grant redistribution rights. Obtain evidence of the original 4.15 license and permissions for its lexicon, archive, fonts and other bundled components. CheerpJ's official licensing documentation distinguishes eligible individual projects from institutional use, self-hosting and redistribution: https://cheerpj.com/docs/licensing.html . Check the actual intended deployment with the provider if institutional. Keep original files unchanged. Do not assign a new release/Zenodo archive containing third-party material before resolving this gate. A wrapper-only distribution without third-party payload would be a separate option; it requires design and permission decisions and would not provide the original full service by itself.

No new release, deployment or license is authorized by this checklist.

## Stage 10 handoff (7 December 2026)

[Draft vR4 release notes](RELEASE-vR4-DRAFT.md). The optional live runtime workflow is technical validation only; the licensing gate remains separate. Current public release is vR3. No new tag, merge, release or deposit has been made.
