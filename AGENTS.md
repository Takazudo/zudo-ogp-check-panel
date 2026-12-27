# Working in this repository

Use Node >=22.12 and pnpm 11.3.0 at the workspace root. Run
`pnpm install --frozen-lockfile`, `pnpm b4push` (build, test, typecheck),
`node scripts/agent-workflows/check.mjs`,
`node --test scripts/agent-workflows/contract.test.mjs` and `git diff --check`.
Respect the linked-worktree push guard. Keep the panel portable and runtime
dependency-free. Check packages/zocp/PORTABLE-CONTRACT.md for consumer changes.
Keep operational material out of the package and public guides.

Target develop for features, dependency work and history-preserving sync.
Until develop exists use main for the migration only. Release PRs target main.
Preserve standalone base CI. Ordinary merges never publish. Require the
“Build, test, typecheck” CI job, including fresh main push evidence before
tagging. Never bypass checks or change repository settings or credentials.

Read the corresponding repository file directly when discovery is unavailable.
Codex and Grok Build Agents Window use these canonical entries. Execute once,
even when multiple clients expose the same skill.

- [.agents/skills/l-release/SKILL.md](.agents/skills/l-release/SKILL.md) — confirmed release (legacy Claude l-make-release).
- [.agents/skills/l-release-audit/SKILL.md](.agents/skills/l-release-audit/SKILL.md) — read-only comparison.
- [.agents/skills/l-release-recover/SKILL.md](.agents/skills/l-release-recover/SKILL.md) — resume a known round.
- [.agents/skills/l-zudo-bump/SKILL.md](.agents/skills/l-zudo-bump/SKILL.md) — first-party plan.
- [.agents/skills/l-deps-bump/SKILL.md](.agents/skills/l-deps-bump/SKILL.md) — combined dependency plan.

Explicit invocation and authorization are required for mutations. Keep the
24-hour minimum age except @takazudo/*. Regenerate thin entries with
`node scripts/agent-workflows/check.mjs --write`. Leave unrelated hooks intact.
