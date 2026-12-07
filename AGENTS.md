# Vidya Educare

Work on the existing Next.js 14 application. The development branch is
`feature/vidya-educare-v2-academic-policy`. Use TypeScript and Vitest. Before
shipping, run `npm ci`, `npm run typecheck`, `npm test`, and `npm run build`.
Run opt-in Firebase integration checks against a local demo emulator.

The Firebase project is `vidyaeducare`, the named database is
`vidyaeducaredatabase`, and the App Hosting backend is `studio`. Development
does not authorize deployments, linking a production rollout branch, or live
data mutations. Never run migration previews against production credentials
without reviewing their read-only behavior.

Keep answer keys, scores, eligibility and wallet settlements server-owned.
Preserve historical policy snapshots and shared financial records. Keep
curriculum content separate from software releases. Cite official Balbharati
sources and require academic review before publishing. Follow the approved 2.0 reward policy in
`docs/approved-academic-reward-policy-v2.md`. Monthly participation requires
every frozen applicable paid test, with score followed by server duration
for tie-breaking. Shared medium pools require academic equivalence approval.
Keep production financial settlement disabled until release authorization.

Use pinned, checkpointed roster freezes for new monthly requirements. Verify
the final header and page chain before ranking. See
`docs/vidya-educare-release-candidate.md` for release flags and measured limits.

Treat the legacy standings and score records as historical evidence. All new
legacy scoring goes through the authenticated attempt API and remains
noncompetitive. Keep the private-key and server-only scoring rules in place
during rollback. Use the demo-only migration and acceptance procedures in
`docs/vidya-educare-security-cutover-rc1.md`.
