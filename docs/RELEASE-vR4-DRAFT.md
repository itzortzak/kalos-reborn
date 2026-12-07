# Kalos Reborn vR4 — proposed release notes (unpublished)

Status: release preparation, 7 December 2026. This is a draft document, not a tag, GitHub Release, deployment, or Zenodo deposit. Current public release remains vR3. Proposed designation vR4 preserves the distinction from original Kalós 4.15.

## What changes

- Safer click-to-launch, retry after loader failure, verification of seed size and SHA-256, confirmation before clean reinstall.
- Unicode-aware lemma search with optional case sensitivity, diacritic options, automatic suggestions, accurate totals and pagination.
- Optional Greek polytonic and Beta Code keyboard.
- Bounded worker caches, shared downloads and cancellation.
- Local study references and opt-in history, selection of meaning language, copy and current-page JSON export.
- Expanded runtime viewport, fullscreen controls where supported, narrow-screen and keyboard accessibility fixes.
- Greek guide, original creator attribution, citation metadata, provenance and documented limitations.
- Node tests and Playwright coverage of the web wrapper.

The original Kalós ZIP, extracted lexicon JSON, and original help remain unchanged. The quick lexicon is not a morphological analyzer. No new philological corpus, translation, or claim of exhaustively verified inflection is introduced.

## Credits and citation

Original Kalós: Mariana Esplugas and Gonzalo Díaz. Web preservation and access edition: Ioannis K. Tzortzakakis. Built with CheerpJ by Leaning Technologies. See [provenance](PROVENANCE.md) and [CITATION.cff](../CITATION.cff). The existing citation for vR3 remains valid for that version only. Add a vR4 version and actual release date to CFF only upon publication. Do not reuse the older Zenodo DOI as the identifier for vR4.

## Validation snapshot

At the stage-10 review of commit e69b948fef284d403c0198916783f2ac76242381:
- [Node and ZIP checks](https://github.com/itzortzak/kalos-reborn/actions/runs/47905432220): success.
- [Browser matrix](https://github.com/itzortzak/kalos-reborn/actions/runs/47905432421): Chromium, Firefox and WebKit jobs all completed successfully. These results refer to the tested stage-9 commit, not the subsequent release-preparation commit.
- The existing browser launcher tests block the CheerpJ CDN by design. They establish failure handling, not successful Swing execution.
- A separate optional live smoke test has been added to check seed download, first installation, and entry into the Java launch path without mocking the CDN. It cannot certify morphological correctness or all Swing interactions.

## Publication gates

1. Final commit must pass the complete Node and cross-browser suites.
2. Actual runtime smoke and human checks (dictionary, morphology, inflection, second launch, exports) must be recorded.
3. Obtain written evidence covering distribution and online access to Kalós 4.15, dictionary, help, fonts and other bundled materials. Confirm the applicable CheerpJ terms.
4. Only after these gates: finalize date, CFF and changelog, merge PR #2, tag and release vR4, verify Pages deployment and its public links, and consider a version-specific Zenodo deposit.
5. If rights cannot be established, consider a separately scoped wrapper-only distribution excluding third-party assets and data, with user-supplied lawful inputs. That is not equivalent to the current complete service.

See [release checklist](RELEASE-CHECKLIST.md). No new public release is represented by this document.
