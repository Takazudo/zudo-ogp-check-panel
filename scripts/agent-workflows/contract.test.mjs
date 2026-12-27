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

test('fake writer coalesces rounds and resumes from remote facts', () => {
  const pair = { main: 'M', head: 'H', frozen: 'D', version: '1.0.0' };
  const evidence = {
    ...pair,
    reviewed: true,
    audited: true,
    validated: true,
    checks: { 'Build, test, typecheck': 'success' },
  };
  const f = {
    ...pair,
    claim: 'absent',
    base: 'main',
    kind: 'release',
    authorized: true,
    required: [],
    evidence,
  };
  const writes = [];
  function writer(state) {
    const step = next(state);
    if (step.startsWith('create exclusive')) state.claim = state.frozen;
    if (step.startsWith('tag ')) writes.push(step);
    return step;
  }
  for (const kind of ['feature', 'sync'])
    assert.equal(writer({ ...f, kind, base: 'develop' }), 'validation only');
  assert.match(writer(f), /^create exclusive/);
  assert.equal(writer({ ...f, frozen: 'later' }), 'resume existing');
  assert.equal(writer(f), 'merge');
  for (const changed of [
    { head: 'bot' },
    { main: 'new' },
    { evidence: { ...evidence, checks: { 'Build, test, typecheck': 'skipped' } } },
  ])
    assert.equal(writer({ ...f, ...changed }), 'hold');
  assert.equal(writer({ ...f, head: 'bot', evidence: { ...evidence, head: 'bot' } }), 'merge');
  const a = { name: 'a', version: f.version, tag: 'absent', npm: 'absent', github: 'absent' };
  const b = { ...a, name: 'b' };
  Object.assign(f, { accepted: 'A', targets: [a, b], currentDevelop: 'later' });
  assert.equal(writer(f), 'hold');
  Object.assign(evidence, { accepted: 'A', push: 'success', treeMatches: true });
  assert.equal(writer(f), 'tag a');
  Object.assign(a, {
    tag: 'A',
    provenance: 'A',
    npm: 'verified',
    run: 'success',
    channelVerified: true,
  });
  assert.equal(writer(f), 'create GitHub Release a');
  a.github = 'verified';
  b.npm = 'unknown';
  assert.equal(writer(f), 'hold');
  b.npm = 'absent';
  assert.equal(writer(structuredClone(f)), 'tag b');
  assert.deepEqual(writes, ['tag a', 'tag b']);
  Object.assign(b, a, { name: 'b' });
  assert.equal(writer(f), 'sync');
  assert.equal(writer({ ...f, synced: true }), 'complete');
});
