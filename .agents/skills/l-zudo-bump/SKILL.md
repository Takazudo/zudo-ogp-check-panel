---
name: l-zudo-bump
description: Plan scoped first-party updates and apply only a reviewed plan on explicit request.
disable-model-invocation: true
---
Run `node scripts/agent-workflows/resolve-bumps.mjs [all | @takazudo/name ...] [--json] [--dry-run]`
from root. Default all. With a composite plan consume its firstParty field
instead of rerunning. Inspect real manifest and lock ownership including docs,
separate templates, catalog references, overrides, peer ranges, generated pins
and local sources. Confirm ambiguous workspace boundaries manually. Stop on
lookup or parse failure. Preserve range style and special specs. Investigate
stale tags and require a decision before prerelease graduation. Never downgrade.

Compare published release notes and package diffs for consumer impact,
breaking changes, API defaults and co-version requirements. Check peers,
ZUDO_DEPS_PINS.md, vendored and generated resources even with zero bumps.
Review exact edits and obtain explicit apply authority. Dry-run always wins,
including over apply. No install, copy, commit, pins or other writes in dry-run.
For standalone application repeat with --apply=<reviewed-id> (manifest changes
only). Adapt affected consumers and reviewed co-version pins. Do not edit
fixtures, templates or generated output by hand. Install with the pinned
native manager at each affected lock root. Inspect lock drift, verify frozen
install and run applicable build, tests, typecheck and package checks.
Report old/new versions, reasons, checks and remaining decisions. No release.
