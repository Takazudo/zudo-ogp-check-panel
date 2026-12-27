# Deliver or resume the confirmed round

Use release.mjs as the decision gate. From the root run
`node scripts/agent-workflows/release.mjs < facts.json` with fresh private
facts (shape in contract.test.mjs). It returns only the next permitted action.
Reconstruct facts from remote evidence before each action. Never infer success
from a tag, branch name, label, marker or missing run. Record result links,
versions, SHAs and any hold in the PR after each action.

1. Re-run l-release-audit after edits and on the final merged tree. For each
   head/base pair check PR review rules and all required checks plus CI
   “Build, test, typecheck” on the current merge candidate. Verify run event,
   repository, PR number and SHAs with gh pr view and gh run view. Block on
   absent, skipped, cancelled, stale or failing evidence. Refresh on bot edits,
   changes to either SHA or unexpected scope. Recreate the reviewed candidate
   and rerun local gates. Never import newer develop commits.
2. Also validate the final package before merge and on the exact accepted
   commit before tagging. Run pnpm b4push, then from packages/zocp run
   pnpm dlx publint (errors block), pnpm dlx @arethetypeswrong/cli --pack .
   and pnpm pack --pack-destination <temp-dir> (last two advisory). Inspect
   tar -tzf for dist, README.md, CHANGELOG.md, LICENSE and package.json,
   flag sources, tests, maps or internals. Smoke changed exports.
3. With authorization and green gates, recheck live main and head then
   merge normally preserving history (gh pr merge --merge --match-head-commit
   <head>). No admin bypass. Verify accepted merge SHA A, parents M and head,
   frozen D ancestry and reviewed tree. Require successful ci.yml push on main
   at A. Stop on drift. Use A even if main advances.
4. Confirm exact version unused and tag absent. git tag v<version> <A> then
   git push origin refs/tags/v<version>. Verify remote peeled SHA. Only
   release.yml publishes via npm publish --provenance with repository-managed
   NPM_TOKEN. No local publish. Manual smoke is build-only with dry_run=true
   and separate permission. Inspect Release / Publish to npm at that tag and
   SHA. Wait for success via run completion or resume later. On failure read
   gh run view <id> --log-failed and use recovery.
5. npm view @takazudo/zudo-ogp-check-panel@<version> version dist gitHead
   --json and npm dist-tag ls @takazudo/zudo-ogp-check-panel must match the
   package, tarball integrity, signed provenance repository/workflow and A
   (verify registry attestations with npm audit signatures in an isolated
   consumer of the exact package). Check next for -next., -beta., -rc.,
   latest otherwise. Warn about stray prerelease latest, never edit tags.
   After verified npm delivery, extract only the matching changelog section
   to a temporary notes file. If absent create the GitHub Release via
   gh release create v<version> --verify-tag --title v<version> --notes-file
   <file> (add --prerelease for next). Read back gh release view, verify
   published state, notes, prerelease flag and tag at A. Reconcile both
   destinations again. Report npm version, channel, tarball, provenance,
   run and GitHub Release URLs independently. No site deployment here.
6. Fetch current branches. Reuse or open a sync PR merging main into current
   develop, resolve conflicts on a temporary branch preserving both histories.
   Require fresh develop CI, reviews and authority, merge normally and verify
   both previous tips remain ancestors. Never publish on sync. Record completion
   and retire only the owned, merged and unused claim.

In the facts input, main means the current PR base SHA until merge and the
verified first parent afterward. frozen is D. claim is the owning round's
recorded D, retained from the PR even after ref deletion. Use "absent" only
after confirming no existing claim, workflow or outstanding ledger. required
lists every additional live check. Include a target only for intended delivery.
Set verified fields only after comparing remote records, never from proposed
values. An existing tag with absent npm requires run reconciliation in
l-release-recover, never another tag.

Before any claim, merge or delivery supply approvedTargets from the confirmed
proposal, independent of observed targets. For this repository the sole entry
is {"name":"zocp","version":"<confirmed version>","channel":"latest"} with
channel "next" instead for next, beta or rc prereleases. Include the same
identity fields in each observed target. Use "absent" for tag, npm and github
only upon confirmed absence, omitting run and provenance until they exist.
Unknown or mismatched state anywhere blocks all writes. A create-only conflict
must reload the winning round. The claimRound adapter accepts a create-only
callback for release/zocp at M and returns git arguments using frozen D only
for the winner. Run them on the claimed branch.

For verified npm delivery followed by a failed workflow, preserve run "failure"
and its URL. Only after documenting explicit owner reconciliation for this
target and accepted SHA set ownerReconciled true. Verify tag and provenance at
A, exact version and channel independently. Complete only missing GitHub
metadata for this target, never retry the publish or relabel the run.
