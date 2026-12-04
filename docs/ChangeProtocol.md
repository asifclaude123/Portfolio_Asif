# 7. Feature Change Protocol (no conflicts)
Use this every time Mahmud asks for a new feature or a change, before any code.

1. **Classify:** new feature / change to existing / bug fix. Bug fixes that match the spec skip to step 5.
2. **Conflict check** against every section. Write a short table: section | impact | conflict? Typical conflicts:
   - Listed under Out of Scope → ask Mahmud to move it in scope; do not build until he says yes.
   - Needs a new package or major upgrade → TRD change.
   - Needs a new table/column → new migration only (never edit an applied migration; columns are added, not renamed or dropped, unless he approves data loss).
   - Changes a colour, font or component → must reuse UI_Spec tokens; a new token needs his approval.
   - Touches auth or public write endpoints → add rate limit + validation.
3. **Tell Mahmud in Bangla, briefly:** what changes, any conflict and the chosen solution. Wait for OK if there is a conflict or something is out of scope; otherwise continue.
4. **Update the spec in order:** PRD (feature ID F10, F11…) → AppFlow → UI_Spec → TRD → Schema → Plan (new phase or tasks). Bump spec version (new feature = minor, change = patch) and add a Changelog line.
5. **Sync both copies:**
   - Update `/docs/*.md` in the repo in the same commit as the code.
   - Update this skill: call `propose_skills` with `kind: "improvement"`, `target: "asif-originals-pwa"`, and only the changed parts as `edits`. Mahmud saves it from the review card (one tap). Never skip this step.
6. Then build, following the new Plan tasks.
