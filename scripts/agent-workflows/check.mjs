import {
  lstatSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  existsSync,
} from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

export const names = [
  'l-release',
  'l-release-audit',
  'l-release-recover',
  'l-zudo-bump',
  'l-deps-bump',
];
export function check(root, write = false) {
  function ordinary(path) {
    let current = root;
    for (const component of relative(root, path).split(sep)) {
      current = join(current, component);
      const stat = lstatSync(current, { throwIfNoEntry: false });
      if (!stat) break;
      assert(!stat.isSymbolicLink(), current);
    }
  }
  function read(path) {
    const file = join(root, path);
    ordinary(file);
    assert(lstatSync(file).isFile(), path);
    return readFileSync(file, 'utf8');
  }
  function scope(dir) {
    const entries = readdirSync(join(root, dir), { withFileTypes: true });
    if (entries.some((e) => ['AGENTS.md', 'CLAUDE.md'].includes(e.name))) {
      const common = read(join(dir, 'AGENTS.md'));
      assert(common.trim() && !/CLAUDE\.md|@AGENTS\.md/i.test(common));
      assert.equal(read(join(dir, 'CLAUDE.md')), '@AGENTS.md\n');
    }
    for (const e of entries)
      if (
        e.isDirectory() &&
        !/^(node_modules|dist|build|coverage|fixtures?|templates?|examples?|vendor|worktrees|\..*)$/.test(
          e.name,
        ) &&
        !existsSync(join(root, dir, e.name, '.git'))
      )
        scope(join(dir, e.name));
  }
  scope('.');
  // Inspect declarations independently of folder names before writing any wrapper.
  const owned = new Set([...names, 'l-make-release']);
  for (const client of ['.agents', '.claude', '.codex', '.grok']) {
    const dir = join(root, client, 'skills');
    ordinary(dir);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
      if (entry.name !== 'SKILL.md') continue;
      const file = join(entry.parentPath, entry.name);
      assert(!entry.isSymbolicLink() && entry.isFile(), 'Expected regular skill file at ' + file);
      const body = read(relative(root, file))
        .replaceAll('\r\n', '\n')
        .replace(/^\uFEFF/, '');
      const front = body.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/)?.[1] ?? '';
      // Support plain and quoted top-level name keys and scalar skill identifiers.
      // Refuse ambiguous declarations instead of silently missing a registration.
      const keys = [...front.matchAll(/^(?:name|"name"|'name')[ \t]*:[ \t]*(.*)$/gm)];
      assert(keys.length <= 1, 'Multiple name keys at ' + file);
      if (!keys.length && [...owned].some((name) => front.includes(name)))
        assert.fail('Unrecognized skill declaration at ' + file);
      for (const [, value] of keys) {
        const match = value.match(/^(["']?)([a-zA-Z0-9_.-]+)\1[ \t]*(?:#.*)?$/);
        assert(match, 'Unsupported skill name at ' + file);
        const name = match[2];
        if (owned.has(relative(dir, entry.parentPath)))
          assert.equal(name, relative(dir, entry.parentPath), 'Conflicting skill at ' + file);
        if (!owned.has(name)) continue;
        assert(
          client !== '.codex' &&
            (name !== 'l-make-release' || client === '.claude') &&
            file === join(dir, name, 'SKILL.md'),
          'Unexpected registration of ' + name + ' at ' + file,
        );
      }
    }
  }
  const guide = read('AGENTS.md');
  for (const name of names) {
    const source = '.agents/skills/' + name + '/SKILL.md';
    const body = read(source);
    assert(guide.includes(source));
    assert(body.startsWith('---\nname: ' + name + '\ndescription: '));
    assert(!/Read \.\.\/.*\.agents\/skills|^@.*SKILL.md/m.test(body));
    assert(body.split('\n---\n')[1]?.trim().length > 250);
    for (const link of body.matchAll(/\.\.\/(l-[a-z-]+)\/SKILL.md/g))
      assert(link[1] !== name && names.includes(link[1]));
    const description = body.split('\n')[2];
    for (const client of ['.claude', '.grok', '.codex']) {
      for (const alias of name === 'l-release' ? [name, 'l-make-release'] : [name]) {
        const path = join(root, client, 'skills', alias);
        if (client === '.codex' || (client === '.grok' && alias !== name)) {
          assert(!existsSync(join(path, 'SKILL.md')), path);
          continue;
        }
        const expected = [
          '---',
          'name: ' + alias,
          description,
          'user-invocable: true',
          ...(name === 'l-release-audit' ? [] : ['disable-model-invocation: true']),
          '---',
          '',
          'Read ../../../' + source + ' (repository root: ' + source + ').',
          'Stop if missing. Follow it once with all original arguments unchanged, including $ARGUMENTS.',
          '',
        ].join('\n');
        ordinary(join(path, 'SKILL.md'));
        if (write) {
          mkdirSync(path, { recursive: true });
          const file = join(path, 'SKILL.md');
          if (!existsSync(file) || read(join(client, 'skills', alias, 'SKILL.md')) !== expected)
            writeFileSync(file, expected);
        }
        assert.equal(read(join(client, 'skills', alias, 'SKILL.md')), expected);
      }
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  check(process.cwd(), process.argv.includes('--write'));
