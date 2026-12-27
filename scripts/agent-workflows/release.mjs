import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// No writer or credentials. Call again with refreshed facts after each step.
export function next(f) {
  if (f.base !== 'main' || f.kind !== 'release') return 'validation only';
  if (f.authorized !== true || !f.main || !f.head || !f.frozen || !f.version) return 'hold';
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
  if (
    e.accepted !== f.accepted ||
    e.push !== 'success' ||
    e.treeMatches !== true ||
    !f.targets?.length
  )
    return 'hold';
  for (const t of f.targets) {
    if (!t.name || t.version !== f.version || (t.tag !== 'absent' && t.tag !== f.accepted))
      return 'hold';
    if (t.npm === 'absent' && t.github === 'absent') {
      if (t.tag === 'absent') return 'tag ' + t.name;
      return 'hold';
    }
    if (
      t.tag !== f.accepted ||
      t.npm !== 'verified' ||
      t.provenance !== f.accepted ||
      t.run !== 'success' ||
      t.channelVerified !== true
    )
      return 'hold';
    if (t.github === 'absent') return 'create GitHub Release ' + t.name;
    if (t.github !== 'verified') return 'hold';
  }
  return f.synced === true ? 'complete' : 'sync';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(next(JSON.parse(readFileSync(0, 'utf8'))));
