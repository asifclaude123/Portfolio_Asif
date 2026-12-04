# asif originals PWA: spec

Source of truth, mirror of the `asif-originals-pwa` skill. Update both together (see ChangeProtocol.md).

## 0. Rules for the AI (read first)
1. Build only what is listed in PRD → MVP. Anything under Out of Scope, or not written here, is not built. If it looks useful, suggest it; do not build it.
2. The design is a 1:1 port of `asiforiginals-site.html` (the final file Mahmud gave). Do not redesign, rename sections or rewrite copy.
3. Images: extract the 12 base64 WebP images from that HTML **as they are** (no re-encoding, no resize). Mahmud has no other copy. Before deleting anything from the HTML, check that each extracted file opens and its byte size matches the decoded base64.
4. Use only the stack and pinned versions in TRD. Never guess an API from memory: check the official docs for the pinned major version.
5. Follow Plan.md order. Do not start a phase until the previous phase's "Done when" is true.
6. Any new feature or change goes through §7 Feature Change Protocol **before** code.
7. Copy rules: no em-dashes, no AI-sounding filler. Public site is English; Mahmud talks to you in Bangla.
