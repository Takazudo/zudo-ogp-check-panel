---
name: l-release-recover
description: Explicitly resume an interrupted release from PR, run ID or version.
disable-model-invocation: true
---
Resolve the identifier against remote PRs, refs, merge parents, workflow runs,
npm metadata and GitHub Releases. Restore the ledger in scripts/agent-workflows/delivery.md
from evidence, including original M, D, accepted SHA, version, target, channel,
approvals and completed steps. Preserve all boundaries. Obtain the l-release
resume confirmation if authorization is missing. Stop on conflicts or missing access.

Follow that guide from the first incomplete action. Retry a transient failed
check once at unchanged SHA, recording the budget across sessions. For a failed
publish run first re-query npm independently. Rerun once only on proven absence
and transient failure. Unknown after re-query means park. Never move/delete a
tag, republish, replay a successful target or assume a failed job wrote nothing.
Stop for owner action on provenance mismatch, auth/2FA or channel mismatch.
If npm succeeded and the workflow later failed, reconcile the failure with the
owner before completing only missing GitHub metadata. Keep run "failure" and
record ownerReconciled true only with explicit documented owner agreement for
that verified target, channel and accepted SHA. Never rerun this publish. For source errors rerun
all tests and reviews on the release PR or a corrective PR after merge. Revert
via reviewed PR if needed. Tagged fixes need a separately authorized new
version. For sync failure retry sync alone, retaining concurrent develop work.
