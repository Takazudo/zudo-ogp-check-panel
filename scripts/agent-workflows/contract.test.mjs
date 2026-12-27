import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, names } from './check.mjs';
import { main, advisory, resolve } from './resolve-bumps.mjs';
import { next } from './release.mjs';

function temp(t) {
  const root = mkdtempSync(join(tmpdir(), 'zocp-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
const read = (p) => readFileSync(p, 'utf8');
const snapshot = (root) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => [e.parentPath, e.name, read(join(e.parentPath, e.name))]);

test('clean regular-file entries, no HOME, stale and nested scope failures', (t) => {
  const root = temp(t);
  for (const file of ['AGENTS.md', 'CLAUDE.md', '.agents', '.claude/skills', '.grok/skills'])
    cpSync(file, join(root, file), { recursive: true });
  check(root);
  const before = snapshot(root);
  check(root, true);
  check(root, true);
  assert.deepEqual(snapshot(root), before);
  for (const name of names) {
    for (const client of ['.claude', '.grok']) {
      const file = join(root, client, 'skills', name, 'SKILL.md');
      assert.match(read(file), /all original arguments unchanged, including \$ARGUMENTS/);
      writeFileSync(file, 'stale');
      assert.throws(() => check(root));
      check(root, true);
    }
  }
  const nested = join(root, 'package');
  mkdirSync(nested);
  writeFileSync(join(nested, 'AGENTS.md'), 'local only');
  assert.throws(() => check(root));
  writeFileSync(join(nested, 'CLAUDE.md'), '@AGENTS.md\n');
  check(root);
  writeFileSync(join(nested, 'CLAUDE.md'), 'local only');
  assert.throws(() => check(root));
  writeFileSync(join(nested, 'CLAUDE.md'), '@AGENTS.md\n');
  writeFileSync(join(nested, 'AGENTS.md'), '@CLAUDE.md');
  assert.throws(() => check(root));
  rmSync(nested, { recursive: true });
  const dup = join(root, '.codex/skills/l-release');
  mkdirSync(dup, { recursive: true });
  writeFileSync(join(dup, 'SKILL.md'), 'duplicate');
  assert.throws(() => check(root));
  rmSync(dup, { recursive: true });
  rmSync(join(root, '.agents/skills/l-release/SKILL.md'));
  assert.throws(() => check(root, true));
});

const meta = {
  'dist-tags': { latest: '1.2.0', next: '2.0.0-next.9' },
  versions: { '1.2.0': {}, '2.0.0-next.9': {}, '2.0.0-next.10': {} },
};
test('stable, prereleases, stale tag, graduation and no downgrade', () => {
  for (const prefix of ['', '^', '~'])
    assert.equal(resolve(prefix + '1.0.0', meta).to, prefix + '1.2.0');
  assert.deepEqual(resolve('2.0.0-next.9', meta), {
    to: '2.0.0-next.10',
    reason: 'same prerelease line',
    stale: true,
  });
  assert.match(resolve('1.1.0-next.2', meta).reason, /graduation/);
  assert.equal(resolve('1.3.0', meta).to, undefined);
  for (const s of [
    '*',
    'next',
    'workspace:^',
    'file:foo',
    'link:x',
    'git+ssh://example',
    'https://example',
    'npm:foo@1',
    'catalog:',
  ])
    assert.equal(resolve(s, meta).to, undefined);
});

test('one inventory and resolution, native reports, no partial writes', async (t) => {
  const root = temp(t),
    pkg = '@takazudo/pkg';
  for (const dir of ['.', 'docs', 'templates', 'fixtures', 'nested']) {
    mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, dir, dir === 'docs' ? 'package-lock.json' : 'pnpm-lock.yaml'), '{}');
    writeFileSync(
      join(root, dir, 'package.json'),
      JSON.stringify({
        dependencies: {
          [pkg]: '^1.0.0',
          '@takazudo/alias': 'npm:foo@1',
          '@takazudo/c': 'catalog:',
        },
        peerDependencies: { [pkg]: '^1' },
      }),
    );
  }
  mkdirSync(join(root, 'nested/.git'));
  symlinkSync(join(root, 'docs'), join(root, 'linked'), 'dir');
  writeFileSync(join(root, 'ZUDO_DEPS_PINS.md'), 'old');
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'catalog:\n  "@takazudo/c": 1.0.0');
  const before = snapshot(root);
  let calls = 0;
  const managers = [];
  const mock = (total) => (manager, args) => {
    managers.push(manager);
    assert.deepEqual(args, ['audit', '--json']);
    return { status: total, stdout: JSON.stringify({ metadata: { vulnerabilities: { total } } }) };
  };
  const result = await main(
    ['--dry-run', '--composite', '--json'],
    root,
    async () => {
      calls++;
      return meta;
    },
    mock(1),
  );
  assert.equal(calls, 1);
  assert.deepEqual(managers.sort(), ['npm', 'pnpm']);
  assert.equal(result.firstParty.changes.length, 2);
  assert(result.firstParty.review.some((r) => r.template));
  assert(result.firstParty.review.some((r) => r.field === 'peerDependencies'));
  assert(result.firstParty.review.some((r) => r.catalogsAndOverrides));
  for (const r of result.baseline) {
    assert.equal(r.status, 'advisories');
    assert.equal(advisory(r.root, mock(0)).status, 'clean');
    assert.equal(
      advisory(r.root, () => ({ status: 1, stdout: '{"error":"auth"}' })).status,
      'error',
    );
  }
  const plan = await main([pkg], root, () => meta);
  const apply = '--apply=' + plan.id;
  await main([pkg, apply, '--dry-run'], root, () => meta);
  await assert.rejects(
    main([pkg, apply], root, () => {
      throw Error('offline');
    }),
  );
  await assert.rejects(main(['@takazudo/p'], root, () => meta));
  assert.deepEqual(snapshot(root), before);
  await main([pkg, apply], root, () => meta);
  assert.equal(JSON.parse(read(join(root, 'package.json'))).dependencies[pkg], '^1.2.0');
  assert.equal(JSON.parse(read(join(root, 'templates/package.json'))).dependencies[pkg], '^1.0.0');
});

test('real CI routes, npm boundary, docs and package policy', () => {
  const ci = read('.github/workflows/ci.yml');
  assert.match(
    ci,
    /push:\n    branches:\n      - main\n  pull_request:\n    branches:\n      - main\n      - develop\n      - 'base\/zocp-standalone'\n      - 'base\/zocp-standalone-\*'/,
  );
  assert.match(ci, /name: Build, test, typecheck/);
  assert.doesNotMatch(ci, /\bif:|paths:|publish|l-make-release|continue-on-error/);
  for (const cmd of [
    'pnpm build',
    'pnpm test',
    'pnpm typecheck',
    'node --test scripts/agent-workflows/contract.test.mjs',
  ])
    assert(ci.includes(cmd));
  const release = read('.github/workflows/release.yml');
  assert.match(release, /push:\n    tags:\n      - "v\*"/);
  assert(release.includes("inputs.dry_run != true && startsWith(github.ref, 'refs/tags/v')"));
  assert.match(release, /npm publish --provenance --access public/);
  assert.doesNotMatch(release, /pull_request:|branches:|labels/);
  const policy = read('pnpm-workspace.yaml');
  const age = Number(policy.match(/^minimumReleaseAge: (\d+)$/m)[1]);
  assert.equal(age, 1440);
  assert.match(policy, /minimumReleaseAgeExclude:\n  - '@takazudo\/\*'\n\n/);
  const excludes = policy.split('minimumReleaseAgeExclude:')[1].split('\n\n')[0].trim();
  assert.equal(excludes, "- '@takazudo/*'");
  const allowed = (pkg, hours) => hours * 60 >= age || pkg.startsWith(excludes.slice(3, -2));
  assert(allowed('@takazudo/new', 1));
  assert(!allowed('@other/new', 1));
  assert(!allowed('create-example', 1));
  assert(allowed('normal', 25));
  assert.deepEqual(JSON.parse(read('packages/zocp/package.json')).files, [
    'dist',
    'README.md',
    'CHANGELOG.md',
    'LICENSE',
  ]);
  assert.doesNotMatch(read('packages/zocp/README.md'), /\.agents|agent-workflows|docSources/);
});

import { execFileSync } from 'node:child_process';
import * as release from './release.mjs';

for (const client of ['.agents', '.claude', '.grok', '.codex']) {
  test(
    client + ' checks declared names before regeneration and preserves unrelated skills',
    (t) => {
      const root = temp(t);
      for (const file of ['AGENTS.md', 'CLAUDE.md', '.agents', '.claude/skills', '.grok/skills'])
        cpSync(file, join(root, file), { recursive: true });
      const dir = join(root, client, 'skills/second');
      mkdirSync(dir, { recursive: true });
      const file = join(dir, 'SKILL.md');
      writeFileSync(file, '---\nname: another-skill\n---\nname: l-release');
      const before = snapshot(root);
      check(root, true);
      assert.deepEqual(snapshot(root), before);
      cpSync('.agents/skills/l-release/SKILL.md', file);
      assert.throws(() => check(root));
      writeFileSync(file, '---\nname: "l-make-release" # duplicate\n---\n');
      assert.throws(() => check(root, true));
    },
  );
}

for (const variant of ['quoted key', 'linked SKILL.md', 'unsupported name']) {
  test('reject duplicate via ' + variant + ' before regeneration', (t) => {
    const root = temp(t);
    for (const file of ['AGENTS.md', 'CLAUDE.md', '.agents', '.claude/skills', '.grok/skills'])
      cpSync(file, join(root, file), { recursive: true });
    const dir = join(root, '.codex/skills/second');
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'SKILL.md');
    const canonical = join(root, '.agents/skills/l-release/SKILL.md');
    const original = read(canonical);
    if (variant === 'linked SKILL.md') symlinkSync(canonical, file);
    else if (variant === 'quoted key') writeFileSync(file, original.replace('name:', '"name":'));
    else writeFileSync(file, '---\nname: >-\n  l-release\n---\n');
    for (const write of [false, true]) assert.throws(() => check(root, write));
    assert.equal(read(canonical), original);
  });
}

function facts(names = ['zocp']) {
  const pair = { main: 'M', head: 'H', frozen: 'D', version: '1.0.0' };
  const approvedTargets = names.map((name) => ({ name, version: pair.version, channel: 'latest' }));
  return {
    ...pair,
    approvedTargets,
    targets: approvedTargets.map((t) => ({ ...t, tag: 'absent', npm: 'absent', github: 'absent' })),
    claim: 'D',
    base: 'main',
    kind: 'release',
    authorized: true,
    required: [],
    accepted: 'A',
    evidence: {
      ...pair,
      reviewed: true,
      audited: true,
      validated: true,
      checks: { 'Build, test, typecheck': 'success' },
      accepted: 'A',
      push: 'success',
      treeMatches: true,
    },
  };
}
const published = {
  tag: 'A',
  provenance: 'A',
  npm: 'verified',
  run: 'success',
  channelVerified: true,
};

test('only approved names, channels and exact target sets can proceed', () => {
  const f = facts();
  for (const change of [{ name: 'other' }, { channel: 'next' }, { version: '1.0.1' }])
    assert.equal(next({ ...f, targets: [{ ...f.targets[0], ...change }] }), 'hold');
  assert.equal(next({ ...f, approvedTargets: undefined }), 'hold');
  assert.equal(next({ ...facts(['zocp', 'second']), targets: f.targets }), 'hold');
  assert.equal(next(facts(['zocp', 'zocp'])), 'hold');
  f.approvedTargets[0].channel = f.targets[0].channel = 'next';
  assert.equal(next(f), 'hold');
  f.version =
    f.evidence.version =
    f.approvedTargets[0].version =
    f.targets[0].version =
      '1.0.0-next.1';
  assert.equal(next(f), 'tag zocp');
});

test('unknown later targets block every write including claim, merge and metadata', () => {
  const f = facts(['zocp', 'second']);
  f.targets[1].npm = 'unknown';
  assert.equal(next(f), 'hold');
  Object.assign(f.targets[0], published);
  assert.equal(next(f), 'hold');
  f.targets[0] = facts().targets[0];
  Object.assign(f, { accepted: undefined, claim: 'absent' });
  assert.equal(next(f), 'hold');
  assert.equal(next({ ...f, claim: 'D' }), 'hold');
});

test('explicit failed-run reconciliation permits only missing metadata for verified npm', () => {
  const f = facts();
  const t = Object.assign(f.targets[0], published, { run: 'failure' });
  assert.equal(next(f), 'hold');
  t.ownerReconciled = true;
  assert.equal(next(f), 'create GitHub Release zocp');
  assert.equal(t.run, 'failure');
  for (const change of [
    { run: 'unknown' },
    { provenance: 'other' },
    { channelVerified: false },
    { tag: 'other' },
    { npm: 'unknown' },
  ])
    assert.equal(next({ ...f, targets: [{ ...t, ...change }] }), 'hold');
  t.github = 'verified';
  assert.equal(next(f), 'sync');
});

test('simultaneous create-only claims merge only the frozen commit', async (t) => {
  const cwd = temp(t);
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd, encoding: 'utf8' },
    ).trim();
  git('init', '-q', '-b', 'main');
  git('commit', '--allow-empty', '-qm', 'main');
  const main = git('rev-parse', 'HEAD');
  git('switch', '-qc', 'develop');
  git('commit', '--allow-empty', '-qm', 'included');
  const frozen = git('rev-parse', 'HEAD');
  git('commit', '--allow-empty', '-qm', 'later');
  const later = git('rev-parse', 'HEAD');
  git('switch', '-q', 'main');
  const state = { ...facts(), claim: 'absent', accepted: undefined, main, frozen };
  let claimed,
    attempts = 0;
  const createOnly = async (base) => {
    attempts++;
    await Promise.resolve();
    if (claimed) return false;
    claimed = base;
    return true;
  };
  const results = await Promise.all(
    [state, ...Array.from({ length: 7 }, () => ({ ...state, frozen: later }))].map((s) =>
      release.claimRound(s, createOnly),
    ),
  );
  assert.equal(attempts, 8);
  assert.equal(claimed, main);
  assert.deepEqual(results, [['merge', '--no-ff', '--no-edit', frozen], ...Array(7).fill(null)]);
  git(...results[0]);
  assert.equal(git('rev-parse', 'HEAD^2'), frozen);
  assert.equal(git('rev-parse', 'develop'), later);
  assert(!git('rev-list', 'HEAD').includes(later));
});

test('fake writer checks freshness and resumes the interrupted second package', () => {
  const f = facts(['a', 'b']);
  const writes = [];
  function writer(state) {
    const step = next(state);
    if (step.startsWith('tag ')) writes.push(step);
    return step;
  }
  for (const kind of ['feature', 'sync'])
    assert.equal(writer({ ...f, kind, base: 'develop' }), 'validation only');
  assert.equal(writer({ ...f, frozen: 'later' }), 'resume existing');
  assert.equal(writer({ ...f, accepted: undefined }), 'merge');
  for (const changed of [
    { head: 'bot' },
    { main: 'new' },
    { evidence: { ...f.evidence, push: 'skipped' } },
    { evidence: { ...f.evidence, checks: { 'Build, test, typecheck': 'skipped' } } },
  ])
    assert.equal(writer({ ...f, ...changed }), 'hold');
  assert.equal(
    writer({ ...f, accepted: undefined, head: 'bot', evidence: { ...f.evidence, head: 'bot' } }),
    'merge',
  );
  const [a, b] = f.targets;
  assert.equal(writer(f), 'tag a');
  Object.assign(a, published);
  assert.equal(writer(f), 'create GitHub Release a');
  a.github = 'verified';
  b.npm = 'unknown';
  assert.equal(writer(f), 'hold');
  b.npm = 'absent';
  assert.equal(writer(structuredClone(f)), 'tag b');
  assert.deepEqual(writes, ['tag a', 'tag b']);
  Object.assign(b, published, { github: 'verified' });
  assert.equal(writer(f), 'sync');
  assert.equal(writer({ ...f, synced: true }), 'complete');
});
