// v10.819 / WebConsole v2.9.1 — recursive writable-tree helper.
// Project folders that arrive read-only (zip/tar archive modes, foreign
// ownership, tight storage roots) prevented apps from persisting state
// files, so profiles/data kept "disappearing". WebConsole now fixes the
// whole tree after every deploy and zip extract, exposes a manual
// proj.fix_perms action + UI button, and ships a standalone CLI
// (fix-permissions.php) for trees the PHP process cannot chmod itself.
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, chmodSync, statSync, symlinkSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const wc = readFileSync(new URL('../../webconsole.php', import.meta.url), 'utf8');
const cli = readFileSync(new URL('../../fix-permissions.php', import.meta.url), 'utf8');

test('webconsole v2.9.1: writable-tree helper defined and wired everywhere', () => {
  assert.match(wc, /define\('WCP_VERSION',\s*'2\.9\.1'\)/);
  assert.match(wc, /function wcp_make_tree_writable\(string \$dir, int \$maxEntries = 50000\): array/);
  // dirs always 0777, files 0666 (executables keep x at 0777)
  assert.match(wc, /chmod\(\$d, 0777\)/);
  assert.match(wc, /\? 0777 : 0666/);
  // symlinks never followed
  assert.match(wc, /is_link\(\$path\)\) \{ \$res\['skipped_links'\]\+\+/);
  // after rsync/tar deploy copy
  assert.match(wc, /wcp_make_tree_writable\(\$dest\)/);
  // after zip extract
  assert.match(wc, /extractTo\(\$dest\).*wcp_make_tree_writable\(\$dest\)/);
  // manual repair API + UI button/handler
  assert.match(wc, /case 'proj\.fix_perms':/);
  assert.match(wc, /data-fix-perms="\$\{p\.id\}"/);
  assert.match(wc, /'data-fix-perms',async id=>/);
  assert.match(wc, /api\('proj\.fix_perms',\{id\}\)/);
});

test('fix-permissions.php standalone CLI mirrors the same rules', () => {
  assert.match(cli, /function wcp_fix_tree\(string \$dir, int \$maxEntries = 200000\): array/);
  assert.match(cli, /\? 0777 : 0666/);
  assert.match(cli, /is_link\(\$path\)\) \{ \$res\['skipped_links'\]\+\+/);
  assert.match(cli, /Usage: sudo php fix-permissions\.php/);
  assert.match(cli, /Not a directory \(or a symlink, refused\)/);
});

test('fix-permissions.php live: makes read-only tree writable, never follows symlinks', () => {
  let php = '';
  try { php = execFileSync('which', ['php'], { encoding: 'utf8' }).trim(); } catch { /* no php CLI */ }
  if (!php) return; // static guards above still ran; sandbox has no php binary
  const base = mkdtempSync(join(tmpdir(), 'wcp-perms-'));
  try {
    const proj = join(base, 'proj');
    mkdirSync(join(proj, 'sub', 'deep'), { recursive: true });
    writeFileSync(join(proj, 'data.json'), '{}');
    writeFileSync(join(proj, 'sub', 'deep', 'run.sh'), '#!/bin/sh\n');
    const outside = join(base, 'outside.txt');
    writeFileSync(outside, 'do not touch');
    symlinkSync(outside, join(proj, 'link.txt'));
    chmodSync(proj, 0o555);
    chmodSync(join(proj, 'sub'), 0o555);
    chmodSync(join(proj, 'data.json'), 0o444);
    chmodSync(join(proj, 'sub', 'deep', 'run.sh'), 0o555);
    chmodSync(outside, 0o444);

    const script = new URL('../../fix-permissions.php', import.meta.url).pathname;
    const out = execFileSync(php, [script, proj], { encoding: 'utf8' });
    assert.match(out, /dirs=3 files=2 failed=0 links_skipped=1/);

    const m = (p) => statSync(p).mode & 0o777;
    assert.equal(m(proj), 0o777);
    assert.equal(m(join(proj, 'sub')), 0o777);
    assert.equal(m(join(proj, 'data.json')), 0o666);
    assert.equal(m(join(proj, 'sub', 'deep', 'run.sh')), 0o777, 'executable keeps x bits');
    assert.equal(m(outside), 0o444, 'symlink target must stay untouched');
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
