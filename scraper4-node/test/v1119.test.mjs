// v10.819 / WebConsole v2.9.1 — recursive writable-tree helper.
// Project folders that arrive read-only (zip/tar archive modes, foreign
// ownership, tight storage roots) prevented apps from persisting state
// files, so profiles/data kept "disappearing". WebConsole now fixes the
// whole tree after every deploy and zip extract, exposes a manual
// proj.fix_perms action + UI button, and ships a curl|bash one-liner
// (fix-permissions.sh) for trees the PHP process cannot chmod itself.
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, chmodSync, statSync, symlinkSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const wc = readFileSync(new URL('../../webconsole.php', import.meta.url), 'utf8');
const sh = readFileSync(new URL('../../fix-permissions.sh', import.meta.url), 'utf8');
const SH_PATH = new URL('../../fix-permissions.sh', import.meta.url).pathname;

test('webconsole v2.9.1: writable-tree helper defined and wired everywhere', () => {
  assert.match(wc, /define\('WCP_VERSION',\s*'2\.9\.2'\)/);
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
  // failure toast points at the curl-bash helper, not a PHP file
  assert.match(wc, /fix-permissions\.sh را با sudo اجرا کنید/);
});

test('fix-permissions.sh curl-bash helper mirrors the same rules', () => {
  assert.equal(existsSync(new URL('../../fix-permissions.php', import.meta.url)), false, 'php CLI replaced by curl-bash helper');
  assert.match(sh, /curl -fsSL https:\/\/raw\.githubusercontent\.com\/fazilatma\/new\/arena\/5c1ba61d-new\/fix-permissions\.sh \| sudo bash -s --/);
  assert.match(sh, /-type d -exec chmod 0777/);
  assert.match(sh, /-type f -perm \/111 -exec chmod 0777/);
  assert.match(sh, /-type f ! -perm \/111 -exec chmod 0666/);
  assert.match(sh, /No path given — fixing all projects under \/var\/www/);
  assert.match(sh, /targets=\(\/var\/www\)/);
  assert.match(sh, /Refusing symlink target/);
  assert.match(sh, /Refusing to chmod the filesystem root/);
});

test('fix-permissions.sh live: makes read-only tree writable, never follows symlinks', () => {
  let bash = '';
  try { bash = execFileSync('which', ['bash'], { encoding: 'utf8' }).trim(); } catch { /* no bash */ }
  if (!bash) return; // static guards above still ran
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

    const out = execFileSync(bash, [SH_PATH, proj], { encoding: 'utf8' });
    assert.match(out, /dirs=3 exec_files=1 files=1 links_skipped=1/);

    const m = (p) => statSync(p).mode & 0o777;
    assert.equal(m(proj), 0o777);
    assert.equal(m(join(proj, 'sub')), 0o777);
    assert.equal(m(join(proj, 'data.json')), 0o666);
    assert.equal(m(join(proj, 'sub', 'deep', 'run.sh')), 0o777, 'executable keeps x bits');
    assert.equal(m(outside), 0o444, 'symlink target must stay untouched');

    // symlink as explicit target is refused with non-zero exit
    let refused = false;
    try { execFileSync(bash, [SH_PATH, join(proj, 'link.txt')], { encoding: 'utf8', stdio: 'pipe' }); }
    catch (e) { refused = e.status !== 0; }
    assert.equal(refused, true);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
