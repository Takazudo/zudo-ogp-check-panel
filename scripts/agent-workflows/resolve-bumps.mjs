import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const ignore =
  /^(\.git|node_modules|dist|build|coverage|out|target|worktrees|\.next|\.cache|\.pnpm-store|\.turbo|\.output|\.vite|\.yarn|__fixtures__|fixtures?|vendor|generated)$/;
const locks = new Map([
  ['pnpm-lock.yaml', 'pnpm'],
  ['package-lock.json', 'npm'],
  ['npm-shrinkwrap.json', 'npm'],
  ['yarn.lock', 'yarn'],
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
]);
export function inventory(root) {
  const files = [],
    roots = [],
    review = [];
  function walk(dir, parent, template = false) {
    const entries = readdirSync(dir, { withFileTypes: true });
    if (dir !== root && entries.some((e) => e.name === '.git')) return;
    const regular = entries.filter((e) => e.isFile()).map((e) => e.name);
    const managers = regular.filter((n) => locks.has(n));
    if (managers.length > 1 && !template) throw Error('Ambiguous locks in ' + dir);
    let owner = parent;
    if (managers.length && !template) {
      owner = { dir: relative(root, dir) || '.', manager: locks.get(managers[0]) };
      roots.push(owner);
    }
    for (const entry of entries) {
      const file = join(dir, entry.name),
        path = relative(root, file);
      if (entry.isDirectory()) {
        if (
          [
            '.nuxt',
            '.svelte-kit',
            '.parcel-cache',
            '.vercel',
            '.netlify',
            '.build',
            'cache',
            '__snapshots__',
          ].includes(entry.name)
        )
          continue;
        if (ignore.test(entry.name)) {
          if (/vendor|generated/.test(entry.name)) review.push({ resource: path });
        } else
          walk(file, owner, template || /^(templates?|examples?|scaffolds?)$/.test(entry.name));
      }
      if (!entry.isFile()) continue;
      if (template && (entry.name === 'package.json' || locks.has(entry.name)))
        review.push({ template: path });
      else if (entry.name === 'package.json') {
        const raw = readFileSync(file, 'utf8'),
          data = JSON.parse(raw);
        files.push({ path, raw, data, owner });
        for (const k of [
          'overrides',
          'resolutions',
          'pnpm',
          'catalog',
          'catalogs',
          'workspaces',
          'packageManager',
        ])
          if (data[k]) review.push({ path, [k]: data[k] });
      } else if (entry.name === 'pnpm-workspace.yaml') {
        review.push({
          path,
          catalogsAndOverrides: readFileSync(file, 'utf8')
            .split('\n')
            .filter((line) => /^catalogs?:|^overrides:|@takazudo\//.test(line)),
        });
      } else if (/PINS|generated|vendored/i.test(entry.name)) review.push({ resource: path });
    }
  }
  walk(root);
  return { files, roots, review };
}

const num = '(0|[1-9]\\d*)';
const pattern = new RegExp(
  '^' +
    [num, num, num].join('\\.') +
    '(?:-([a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)*))?(?:\\+[a-zA-Z0-9-]+(?:\\.[a-zA-Z0-9-]+)*)?$',
);
function parse(s) {
  const m = pattern.exec(s);
  if (!m || m[4]?.split('.').some((x) => /^0\d+$/.test(x))) return;
  return m.slice(1, 4).concat(m[4]?.split('.') || []);
}
function compare(a, b) {
  const x = parse(a),
    y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === y[i]) continue;
    if (!x[i] || !y[i]) return (x[i] ? 1 : -1) * (i === 3 ? -1 : 1);
    const n = /^\d+$/.test(x[i]),
      m = /^\d+$/.test(y[i]);
    if (n !== m) return n ? -1 : 1;
    return n ? (BigInt(x[i]) > BigInt(y[i]) ? 1 : -1) : x[i] > y[i] ? 1 : -1;
  }
  return 0;
}

export function resolve(spec, meta) {
  const prefix = spec.match(/^[~^]?/)[0],
    old = spec.slice(prefix.length),
    parts = parse(old);
  if (!parts) return { reason: 'preserve non-exact spec' };
  const tags = meta['dist-tags'],
    versions = Object.keys(meta.versions);
  if (versions.some((v) => !parse(v)) || !tags) throw Error('Invalid registry metadata');
  const line = parts[3];
  const candidates = versions.filter((v) => parse(v)[3] === line).sort(compare);
  const newest = candidates.at(-1),
    tag = tags[line ?? 'latest'];
  if (line === undefined && (!versions.includes(tag) || parse(tag).length !== 3))
    throw Error('Invalid latest');
  if (line && versions.some((v) => parse(v).length === 3 && compare(v, old) > 0))
    return { reason: 'decision required before graduation', candidate: newest };
  const target = line ? newest : tag;
  const stale = tag !== newest;
  if (!target || compare(target, old) <= 0) return { reason: 'current or ahead', stale };
  return { to: prefix + target, reason: line ? 'same prerelease line' : 'stable latest', stale };
}

export async function plan(inv, filter = [], lookup = registry) {
  const cache = new Map(),
    changes = [],
    review = [...inv.review],
    found = new Set();
  for (const { path, data, owner } of inv.files) {
    for (const field of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      for (const [name, from] of Object.entries(data[field] ?? {})) {
        const row = { path, field, name, from, root: owner?.dir };
        if (field === 'peerDependencies')
          review.push({ ...row, reason: 'check peer compatibility' });
        if (!name.startsWith('@takazudo/') || (filter.length && !filter.includes(name))) continue;
        found.add(name);
        if (field === 'peerDependencies') continue;
        if (!owner || !parse(from.replace(/^[~^]/, ''))) {
          review.push({ ...row, reason: owner ? 'preserve special spec' : 'missing lock root' });
          continue;
        }
        if (!cache.has(name)) cache.set(name, await lookup(name));
        const decision = resolve(from, cache.get(name));
        (decision.to ? changes : review).push({ ...row, ...decision });
      }
    }
  }
  if (filter.some((name) => !found.has(name))) throw Error('Unmatched exact filter');
  const report = { roots: inv.roots, changes, review };
  return {
    ...report,
    id: createHash('sha256')
      .update(JSON.stringify([report, inv.files.map((f) => f.raw)]))
      .digest('hex'),
  };
}

async function registry(name) {
  const res = await fetch('https://registry.npmjs.org/' + encodeURIComponent(name));
  if (!res.ok) throw Error(name + ' lookup failed ' + res.status);
  return res.json();
}

export function advisory(root, run = spawnSync) {
  const command = {
    npm: ['audit', '--json'],
    pnpm: ['audit', '--json'],
    yarn: ['npm', 'audit', '--json'],
    bun: ['audit', '--json'],
  }[root.manager];
  const result = run(root.manager, command, {
    cwd: root.dir,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  try {
    const data = JSON.parse(result.stdout);
    const counts = data.metadata?.vulnerabilities;
    if (result.error || data.error || !counts || ![0, 1].includes(result.status)) throw Error();
    if (!Object.keys(counts).length) throw Error();
    const total = counts.total ?? Object.values(counts).reduce((a, b) => a + b, 0);
    if (!Number.isInteger(total) || total < 0 || (!total && result.status)) throw Error();
    return { root, status: total ? 'advisories' : 'clean', data };
  } catch {
    return {
      root,
      status: 'error',
      detail: result.error?.message || result.stderr || result.stdout,
    };
  }
}

export async function composite(inv, filter, lookup, run) {
  const baseline = inv.roots.map((root) => advisory(root, run));
  return { baseline, firstParty: await plan(inv, filter, lookup) };
}

export async function main(args, root = process.cwd(), lookup, run) {
  const filter = args.filter((a) => !a.startsWith('--') && a !== 'all');
  const apply = args.find((a) => a.startsWith('--apply='));
  if (
    args.some(
      (a) => a.startsWith('--') && !['--json', '--dry-run', '--composite', apply].includes(a),
    ) ||
    (filter.length && args.includes('all'))
  )
    throw Error('Invalid arguments');
  const inv = inventory(root);
  if (args.includes('--composite')) return composite(inv, filter, lookup, run);
  const report = await plan(inv, filter, lookup);
  if (apply && !args.includes('--dry-run')) {
    if (apply !== '--apply=' + report.id) throw Error('Review current plan first');
    const edits = [];
    for (const { path, raw, data } of inv.files) {
      const rows = report.changes.filter((c) => c.path === path);
      if (!rows.length) continue;
      for (const c of rows) data[c.field][c.name] = c.to;
      const file = join(root, path);
      if (readFileSync(file, 'utf8') !== raw) throw Error('Manifest changed');
      edits.push([file, JSON.stringify(data, null, raw.match(/\n([ \t]+)/)?.[1] ?? 2) + '\n']);
    }
    for (const [file, body] of edits) writeFileSync(file, body);
  }
  return report;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await main(process.argv.slice(2));
  if (process.argv.includes('--json')) console.log(JSON.stringify(report));
  else console.dir(report, { depth: null });
  if (report.baseline?.some((r) => r.status === 'error')) process.exitCode = 1;
}
