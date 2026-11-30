# dev/verify-code (code review, Sun 29 Nov 2026)

Copies of three page modules with the code review's smallest fixes, imports made absolute, so that tests can run
against them on this Mac and on the mini (this folder is synced by tools/remote-node.sh). Nothing imports them.

- region.js: F3 (startPlay's off-track test with OFF) and F4 (limit's fast path with OFF)
- show.js: F1 (no second easing of a frame the page's model eased)
- pane.gen.js: F2 (set(m, { keepView, keepMotion }) leaves the wheel and the coast running)
- walks-fixed.mjs: dev/region/walks.mjs against region.js here, writing to S/verify/code/walks-fixed

The findings and their reproductions: /Users/yaroslavvb/drive.unsynced/artifacts/pqrs-kernel-fields/verify/code/NOTES.md
- walks-orig.mjs: the same walks against the page's own src/region.js (the baseline), writing to S/verify/code/walks-orig
- region.test.js, surface-show.test.js: the page's own tests pointed at region.js / show.js here
