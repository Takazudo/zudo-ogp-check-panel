---
name: l-release-audit
description: Compare delivered and candidate contents and report release documentation gaps without writes.
---
Accept a PR, version or commit and optional scope. Read remote main, develop,
tag objects, published tarball metadata, provenance and GitHub Releases. Verify
each last delivered target independently. Stop on ambiguous baselines. Use
GitHub compare/files (paginate, check truncation) or existing local objects
with git diff <delivered-sha> <candidate-sha> and git log <old>..<new>.
Include the real packaged contents, generated output and dependency effects,
even for changes outside packages/zocp. Check proposed merge contents too.

For each changed export, option/default, runtime behavior, migration or
compatibility change, report target, path/line evidence, impact, appropriate
root and package README, PORTABLE-CONTRACT, per-language guides, examples,
templates, skills, package changelog and release notes. Give gaps, reasons and
specific corrections, marking irrelevant surfaces with why. Recommend combined
semver, channel and publish/skip per target. Flag unrelated work, stale bot
edits and missing tests. Return the compared SHAs. Never edit, install, publish,
claim a round or post. Repeat against final contents after any edits.
