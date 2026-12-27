import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Validate the whole ledger before returning even the first pending action.
function deliveryPlan({ approvedTargets, targets, version, accepted }) {
  if (
    !Array.isArray(approvedTargets) ||
    !Array.isArray(targets) ||
    !targets.length ||
    targets.length !== approvedTargets.length
  )
    return null;
  const channel = /-(next|beta|rc)\./.test(version) ? 'next' : 'latest';
  const observed = new Map(targets.map((t) => [t?.name, t]));
  const actions = [];
  for (const approved of approvedTargets) {
    const t = observed.get(approved?.name);
    if (
      !t ||
      !approved ||
      typeof t.name !== 'string' ||
      !t.name.trim() ||
      approved.version !== version ||
      t.version !== version ||
      approved.channel !== channel ||
      t.channel !== channel
    )
      return null;
    observed.delete(t.name);
    if (t.tag === 'absent' && t.npm === 'absent' && t.github === 'absent') {
      if (t.run || t.provenance || t.ownerReconciled || t.channelVerified) return null;
      actions.push('tag ' + t.name);
      continue;
    }
    if (
      !accepted ||
      t.tag !== accepted ||
      t.provenance !== accepted ||
      t.npm !== 'verified' ||
      t.channelVerified !== true ||
      !(t.run === 'success' || (t.run === 'failure' && t.ownerReconciled === true))
    )
      return null;
    if (t.github === 'absent') actions.push('create GitHub Release ' + t.name);
    else if (t.github !== 'verified') return null;
  }
  return actions;
}

// Adapter must return true only for a newly created ref. A conflict means
// reload the winner's ledger. Never use the current develop tip as merge input.
export async function claimRound(f, createOnly) {
  if (next(f) !== 'create exclusive release/zocp ref') return null;
  const { main, frozen } = f;
  if (![main, frozen].every((sha) => /^[a-f0-9]{40}$/.test(sha))) return null;
  return (await createOnly(main)) === true ? ['merge', '--no-ff', '--no-edit', frozen] : null;
}

// No writer or credentials. Call again with refreshed facts after each step.
export function next(f) {
  if (f.base !== 'main' || f.kind !== 'release') return 'validation only';
  if (f.authorized !== true || !f.main || !f.head || !f.frozen || !f.version) return 'hold';
  const actions = deliveryPlan(f);
  if (!actions) return 'hold';
  if (f.claim === 'absent' && !f.accepted) return 'create exclusive release/zocp ref';
  if (!f.claim || f.claim === 'unknown') return 'hold';
  if (f.claim !== f.frozen) return 'resume existing';
  const e = f.evidence;
  if (
    !e ||
    e.head !== f.head ||
    e.main !== f.main ||
    e.frozen !== f.frozen ||
    e.version !== f.version ||
    e.reviewed !== true ||
    e.audited !== true ||
    e.validated !== true ||
    !Array.isArray(f.required) ||
    !['Build, test, typecheck', ...f.required].every((name) => e.checks?.[name] === 'success')
  )
    return 'hold';
  if (!f.accepted) return 'merge';
  if (e.accepted !== f.accepted || e.push !== 'success' || e.treeMatches !== true) return 'hold';
  return actions[0] ?? (f.synced === true ? 'complete' : 'sync');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(next(JSON.parse(readFileSync(0, 'utf8'))));
