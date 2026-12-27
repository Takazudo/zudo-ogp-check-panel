---
name: l-deps-bump
description: Combine native dependency advisory reports and first-party and third-party maintenance in one reviewed update.
disable-model-invocation: true
---
Run `node scripts/agent-workflows/resolve-bumps.mjs --composite --json` once,
forwarding exact filters and --dry-run. Use that single inventory, baseline
and firstParty plan with ../l-zudo-bump/SKILL.md. Keep raw native reports per
root (pnpm audit --json or npm audit --json). Verify pinned manager support
for other roots, using the supported native equivalent for their version.
Network, parse, authentication or unsupported reports mean unknown, never
clean. Resolve blockers before writes.

Review published fixes and native outdated data. Combine compatible third-party
patch/minor changes, first-party decisions and published remediation versions
into one explicit old/new plan per root, reconciling peer and transitive
requirements. Keep age, trust, allowlists and narrow exceptions. No automatic
unrelated major, forced audit fix, blanket override or advisory suppression.
Dry-run ends here without edits, installs, copies, commits or generated writes.

After explicit approval recheck inputs for drift and edit each root's manifests
together exactly once according to the reviewed plan (no second resolver or
standalone apply). Use only its pinned manager, never npm install in pnpm.
Follow the consumer, install and verification steps of l-zudo-bump. Repeat
the same native audit per root. Compare IDs, paths, severity, remediation and
remaining advisories and errors with baseline. Report tests and blockers.
No release or deployment.
