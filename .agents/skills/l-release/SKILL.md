---
name: l-release
description: Explicitly propose or ship a frozen develop round for the OGP panel through main.
disable-model-invocation: true
---
Accept major, minor, patch, next or stable (also via l-make-release).
Only packages/zocp/package.json sets the version. Never bump the private root.

1. Before writes verify gh auth, origin, permissions, remote heads and all v tags
   (git ls-remote), release branches, open and merged PRs, runs, npm and GitHub
   delivery. Look for unfinished rounds before checking tree cleanliness. If
   current version lacks a tag, locate the introducing commit with git log -1
   -S'"version": "<version>"' -- packages/zocp/package.json. If HEAD moved,
   present exact accepted bump vs abort and replan. Never assume HEAD.
   Resume outstanding work through ../l-release-recover/SKILL.md. Stop on
   collisions, missing branches or uncertain delivery.
2. Freeze origin/main M and origin/develop D. Record previous verified version,
   tag SHA and proof per destination. Run ../l-release-audit/SKILL.md on the
   proposed union, show included commits and diffs from delivered contents.
   Stop on extras outside a narrow request. Skip npm and its GitHub Release
   for internal-only work. Record reasons separately. Default increments
   X.Y.Z-next.N to next.(N+1), otherwise starts the next minor at -next.1.
   next from stable does the latter. major/minor/patch increment that component,
   reset lower components and start -next.1. stable strips only -next.N,
   otherwise stop. Check combined API compatibility and flag conflicts.
3. Present M, D, scope, current → proposed version, channel, targets and
   categorized changelog. Obtain **one explicit confirmation** covering edits,
   release PR, authorized merge, tag, npm, GitHub Release and sync, subject
   to owner boundaries and required reviews. No mutation before confirmation.
   Stop if scope changes. No second routine tag prompt.
4. On clean main fetch origin and tags, recheck M and D and existing work.
   Claim one repository/npm destination using a create-only GitHub refs API
   POST (refs/heads/release/zocp at M). A conflict means read and resume the
   existing round, never overwrite. Keep the ref through verified sync where
   possible. Also check merged rounds if auto-deleted. Record M, D, baseline,
   authorized version and per-step evidence in the release PR ledger. On an
   empty interrupted claim reconcile ownership and frozen SHAs before proceeding.
   Switch to the claimed branch and git merge --no-ff <D>. Never merge a
   moving branch tip. Leave later develop commits for next time.
5. Repair missing docs and prepend ## <version> under # Changelog only in
   packages/zocp/CHANGELOG.md. Include populated Breaking Changes (! or
   BREAKING CHANGE), Features (feat), Fixed (fix), Other Changes sections
   with subjects, short hashes and obvious issue/PR links. Run pnpm install,
   stop on unexpected lock drift, regenerate outputs, run AGENTS.md checks.
   Commit bump, notes and relevant lock changes together. Push normally and
   open release PR to main. Follow scripts/agent-workflows/delivery.md from
   the repository root for validation, delivery and sync.
