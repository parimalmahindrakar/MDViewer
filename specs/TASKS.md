# md-viewer — Tasks v2.0

No tests (user decision). Done = `claude plugin validate .` passes, type-check clean, commit referencing FR numbers.

- [x] T1–T8 — v1 pane groundwork (superseded by the v2.0 pivot; code removed)
- [x] **T9 — Server** (FR-6…10, NFR-1, 2): `server/server.mjs`; verified with curl (files, file, traversal 404, bad Host 403, POST 405).
- [x] **T10 — Browser UI** (FR-11…18): `web/*`, vendored marked + DOMPurify.
- [x] **T11 — Plugin integration** (FR-1…5): `/md` starts the server and replies with the URL (pane, browser auto-open and state removed on user request).
- [x] **T12a — Interactive UI** (FR-11, 12, 19–24): tree, tabs, search, quick switcher, backlinks, outline, themes; smoke-tested headlessly.
- [ ] **T12 — Live check** (all): run `claude --plugin-dir .`, `/md`, confirm the browser opens and files render. Needs the user's session.
- [ ] **T13 — Release** (Phase 5): README, LICENSE, marketplace.json, final validate, git commands for the user.

Coverage: FR-1…5 → T11; FR-6…10 → T9; FR-11…18 → T10.
