// install-helper.sh — curl|bash permanent-service installer for Scraper4.
//
// WebConsole-installed projects run detached (nohup) and keep their data
// inside the per-deploy project folder, so apps often did not come back
// after a reboot and profiles/settings vanished on the next update. The
// helper instead installs each edition (PHP / Node) as a permanent
// systemd service with a fixed data directory outside the code tree, a
// per-minute cron job, and boot autostart. Menu (English UI):
//   1 install PHP · 2 install Node · 3 uninstall PHP ·
//   4 uninstall Node · 5 test cron job
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const sh = readFileSync(new URL('../../install-helper.sh', import.meta.url), 'utf8');
const SH_PATH = new URL('../../install-helper.sh', import.meta.url).pathname;

function run(args, { env = {}, input } = {}) {
  return spawnSync('bash', [SH_PATH, ...args], {
    encoding: 'utf8',
    timeout: 30000,
    input,
    env: { ...process.env, S4_HELPER_REEXEC: '1', ...env },
  });
}
const out = (r) => `${r.stdout || ''}\n${r.stderr || ''}`;

test('install-helper.sh: English menu 1-5 + permanence features are present', () => {
  // menu options exactly as specified
  assert.match(sh, /1\) Install PHP version/);
  assert.match(sh, /2\) Install Node version/);
  assert.match(sh, /3\) Uninstall PHP version/);
  assert.match(sh, /4\) Uninstall Node version/);
  assert.match(sh, /5\) Test cron job/);
  // every user-facing string is English (no Persian/Arabic script chars)
  assert.equal(/[\u0600-\u06FF]/.test(sh), false, 'helper UI must be English only');
  // permanent systemd service: restart always, boot autostart
  assert.match(sh, /Restart=always/);
  assert.match(sh, /RestartSec=5/);
  assert.match(sh, /StartLimitIntervalSec=0/);
  assert.match(sh, /WantedBy=multi-user\.target/);
  assert.match(sh, /systemctl enable/);
  assert.match(sh, /systemctl daemon-reload/);
  // per-edition port wiring
  assert.match(sh, /Environment=PORT=\$port/);
  assert.match(sh, /-S 0\.0\.0\.0:\$port/);
  assert.match(sh, /defport=3000/);
  assert.match(sh, /defport=8000/);
  // stable data dir outside the code tree (Node) via S4_DATA_DIR
  assert.match(sh, /Environment=S4_DATA_DIR=\$datadir/);
  assert.match(sh, /defdata=\/var\/lib\/scraper4-node\/data/);
  assert.match(sh, /defdir=\/opt\/scraper4-node/);
  assert.match(sh, /defdir=\/opt\/scraper4-php/);
  // php builtin server inside systemd (4 workers)
  assert.match(sh, /PHP_CLI_SERVER_WORKERS=4/);
  assert.match(sh, /scraper4\.php/);
  // cron job per edition -> the app's own cron_run endpoint
  assert.match(sh, /CRON_DIR="\$\{S4_CRON_DIR:-\/etc\/cron\.d\}"/);
  assert.match(sh, /\* \* \* \* \* root/);
  assert.match(sh, /\?cron_run=1/);
  // health verification after install
  assert.match(sh, /runtime_health=1/);
  // updates never touch data: tracked code reset to the fetched tip,
  // untracked files kept; version-verified after restart (a failed
  // update must never again pass silently — user stayed on v10.818)
  assert.match(sh, /reset --hard -q FETCH_HEAD/);
  assert.match(sh, /did NOT take effect/);
  assert.match(sh, /checkout_version/);
  // guarded deletes only (uninstall --purge), root required
  assert.match(sh, /--purge/);
  assert.match(sh, /rm -rf "\$path"/);
  assert.match(sh, /Refusing to delete suspicious path/);
  assert.match(sh, /\*scraper4\*\)/);
  assert.match(sh, /This action needs root/);
  // non-interactive subcommands mirror the menu
  for (const cmd of ['install-php', 'install-node', 'uninstall-php', 'uninstall-node', 'test-cron']) {
    assert.ok(sh.includes(cmd), `missing subcommand ${cmd}`);
  }
  // curl|bash friendly: re-exec attached to the tty so prompts work
  assert.match(sh, /S4_HELPER_REEXEC/);
  assert.match(sh, /<\/dev\/tty/);
});

test('install-helper.sh live: syntax, help, menu exit, bad input', () => {
  const syn = spawnSync('bash', ['-n', SH_PATH], { encoding: 'utf8' });
  if (syn.error) return; // no bash on this host — static guards above still ran
  assert.equal(syn.status, 0, `bash -n failed: ${syn.stderr}`);

  const help = run(['--help']);
  assert.equal(help.status, 0);
  assert.match(out(help), /Non-interactive/);
  assert.match(out(help), /install-node/);
  assert.match(out(help), /S4_UNIT_DIR/);

  const menu = run([], { input: '0\n' });
  assert.equal(menu.status, 0);
  assert.match(out(menu), /Permanent Service Helper/);
  assert.match(out(menu), /Bye\./);

  const bad = run(['frobnicate']);
  assert.equal(bad.status, 2);
  assert.match(out(bad), /Unknown command/);

  const badOpt = run(['install-node', '--bogus']);
  assert.equal(badOpt.status, 2);
  assert.match(out(badOpt), /Unknown option/);

  // root guard (only meaningful when not already root)
  if (typeof process.getuid !== 'function' || process.getuid() !== 0) {
    const denied = run(['install-node']);
    assert.equal(denied.status, 1);
    assert.match(out(denied), /needs root/);
  }
});

test('install-helper.sh live: test-cron (option 5)', async () => {
  if (spawnSync('bash', ['-n', SH_PATH]).error) return;
  const base = mkdtempSync(join(tmpdir(), 's4-helper-'));
  const units = join(base, 'units');
  const crons = join(base, 'cron.d');
  mkdirSync(units); mkdirSync(crons);
  const env = { S4_UNIT_DIR: units, S4_CRON_DIR: crons };
  // The fake app server MUST be a separate process: run() uses spawnSync,
  // which blocks this process's event loop — an in-process HTTP server
  // would deadlock against the helper's curl.
  let srv = null;
  try {
    // nothing installed -> skipped gracefully, exit 0
    const none = run(['test-cron'], { env });
    assert.equal(none.status, 0);
    assert.match(out(none), /nothing is installed yet/);

    const srvScript = join(base, 'srv.mjs');
    writeFileSync(srvScript, [
      "import { createServer } from 'node:http';",
      "const s = createServer((q, r) => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify({ ok: true, cron: true })); });",
      "s.listen(0, '127.0.0.1', () => console.log(s.address().port));",
      '',
    ].join('\n'));
    srv = spawn(process.execPath, [srvScript], { stdio: ['ignore', 'pipe', 'inherit'] });
    const port = await new Promise((resolve, reject) => {
      let buf = '';
      const timer = setTimeout(() => reject(new Error('fake server start timeout')), 10000);
      srv.stdout.on('data', (d) => {
        buf += d;
        const m = buf.match(/\d+/);
        if (m) { clearTimeout(timer); resolve(Number(m[0])); }
      });
      srv.on('error', (e) => { clearTimeout(timer); reject(e); });
    });

    const unit = [
      '[Unit]', 'Description=Scraper4 Node (permanent service, managed by install-helper.sh)', 'After=network.target', '',
      '[Service]', 'Type=simple', `WorkingDirectory=${base}/scraper4-node`, 'Environment=NODE_ENV=production',
      `Environment=PORT=${port}`, 'Environment=S4_DATA_DIR=/var/lib/scraper4-node/data',
      'ExecStart=/usr/bin/node server.mjs', 'Restart=always', '',
      '[Install]', 'WantedBy=multi-user.target', '',
    ].join('\n');
    writeFileSync(join(units, 'scraper4-node.service'), unit);

    const live = run(['test-cron'], { env });
    assert.equal(live.status, 0, out(live));
    assert.match(out(live), /Scraper4 node: service=/);
    assert.match(out(live), /HTTP 200/);
    assert.match(out(live), /every installed edition answered/);

    // same unit, server now down -> failure is reported, exit 1
    srv.kill('SIGKILL'); srv = null;
    const down = run(['test-cron'], { env });
    assert.equal(down.status, 1);
    assert.match(out(down), /FAILED/);
    assert.match(out(down), /Check: systemctl status scraper4-node/);
  } finally {
    if (srv) srv.kill('SIGKILL');
    rmSync(base, { recursive: true, force: true });
  }
});
