// v10.844 — agent-branch endpoint + agent live-test token (PHP).
//
// User: «این تست زنده را برای تست زنده برای خودت یعنی ایجنت ها می خواهم،
// نه خودم. همچنین یک اندپوینت اضافه کن که هر چت ایجنت ارنا، با ارسال
// نام برنچ خودش با اندپوینت، در بخش نسخه کد ، نام برنچ خودش را اضافه
// کند برای اتوآپدیت و یا با ارسال نام برنچ خودش، همان لحظه آن کد را
// آپدیت کند».
//
// The live test is for the agents themselves (no human login step):
// an Arena agent chat calls `agent_branch=1&branch=arena/<id>-new`;
// the endpoint (1) verifies the branch exists in the repo via the
// existing vc_probe_branches, (2) registers it in the code-version
// section's allowed-branches list (vc_save) so the auto-tick picks
// it up, (3) with mode=update (default) immediately installs that
// branch through s4CodeUpdateRun(true) explicit-branch path, and
// (4) returns an HMAC live-test token for the branch. Presenting
// `s4_live_test=<token>&s4_agent_branch=<branch>` then runs any
// endpoint as admin without interactive login (s4LiveTestUser
// agent fallback), valid only while the branch stays registered
// and within the 30-minute-bucket window.
//
// No PHP runtime / no network to the live host in this sandbox:
// covered statically + php-parser, per repo convention.
import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const php = readFileSync(new URL('../../scraper4.php', import.meta.url), 'utf8');
const plugin = readFileSync(new URL('../../amphp/agent.php', import.meta.url), 'utf8');
const serverSrc = readFileSync(new URL('../server.mjs', import.meta.url), 'utf8');

function slice(src, fromMarker, toMarker, label) {
  const a = src.indexOf(fromMarker);
  assert.ok(a > 0, `${label}: start found`);
  const b = src.indexOf(toMarker, a);
  assert.ok(b > a, `${label}: end found`);
  return src.slice(a, b);
}

const handler = () => slice(php,
  "if(isset($_GET['agent_branch'])||isset($_POST['agent_branch'])){",
  "if(isset($_GET['code_update_sync_state'])){", 'agent_branch handler');
const tokenValid = () => slice(php,
  'function s4AgentBranchTokenValid(string $branch,string $token):bool{',
  'function s4AccessIssueSession(', 's4AgentBranchTokenValid');
const liveUser = () => slice(php,
  'function s4LiveTestUser(?array $d=null):?array{',
  'function s4AgentBranchToken(string $branch', 's4LiveTestUser');

test('v10.844 endpoint is public-automation (no login wall) and pattern-gated', () => {
  assert.ok(php.includes("'agent_branch','code_auto_update','code_update_status',"), 'agent_branch in the public-automation keys');
  const h = handler();
  assert.ok(h.includes("preg_match('~^arena/[0-9a-f]{6,40}-new$~i',$branch)!==1"), 'strict arena branch pattern');
  assert.ok(h.includes("'error'=>'invalid_branch'"), 'invalid branch rejected with 422 path');
  assert.ok(h.includes("http_response_code(422)"), '422 on invalid branch');
});

test('v10.844 branch is probe-verified on GitHub before registration', () => {
  const h = handler();
  const probeAt = h.indexOf('vc_probe_branches($probeCfg)');
  const saveAt = h.indexOf('vc_save($cfg)');
  assert.ok(probeAt > 0 && saveAt > probeAt, 'probe runs before any config write');
  assert.ok(h.includes("'branch_probe_failed'"), 'probe failure reported');
  assert.ok(h.includes("empty($probe['rows'][0])"), 'no row => branch not registered');
  assert.ok(h.includes('$probeCfg[\'branches\']=[$branch];'), 'probe scoped to the sent branch');
});

test('v10.844 registration adds the branch to the code-version allowed list (cap 20)', () => {
  const h = handler();
  assert.ok(h.includes('vc_normalize_branches((array)($cfg[\'branches\']??[]))'), 'allowed list normalized');
  assert.ok(h.includes('$branches[]=$branch;'), 'branch appended');
  assert.ok(h.includes('count($branches)>=20'), '20-branch cap handled');
  assert.ok(h.includes("defined('S4_CODE_UPDATE_BRANCH')"), 'fixed branch never evicted');
  assert.ok(h.includes('vc_save($cfg)'), 'persisted via vc_save (.versioncheck.json)');
  assert.ok(!h.includes('pinned_branch'), 'registration never pins the branch');
});

test('v10.844 mode=update installs the branch immediately via the verified updater', () => {
  const h = handler();
  assert.ok(h.includes("trim((string)($_REQUEST['mode']??'update'))"), 'mode defaults to update');
  const modeAt = h.indexOf("if($mode==='update'){");
  const runAt = h.indexOf('s4CodeUpdateRun(true)');
  assert.ok(modeAt > 0 && runAt > modeAt, 'update runs only in update mode');
  assert.ok(h.includes("$_POST['branch']=$branch;"), 'explicit branch handed to the updater');
  assert.ok(h.includes("$_POST['allow_downgrade']='1';"), 'equal-version agent code still installs');
  assert.ok(h.includes("unset($_POST['branch'],$_POST['allow_downgrade']);"), 'request state cleaned up');
  assert.ok(h.includes("s4DiskCodeMeta()"), 'disk version reported after install');
  assert.ok(h.includes("'token'=>s4AgentBranchToken($branch)"), 'live-test token returned to the agent');
  assert.ok(h.includes('&s4_agent_branch='), 'response explains the live-test params');
});

test('v10.844 agent token: HMAC over branch+bucket, valid only for registered arena branches', () => {
  assert.ok(php.includes("hash_hmac('sha256','agent-branch|'.$branch.'|'.$bucket,s4WebWorkerSecret())"), 'HMAC derivation with the server secret');
  assert.ok(php.includes('(int)floor(time()/1800)'), '30-minute buckets');
  const v = tokenValid();
  assert.ok(v.includes('strlen($token)!==32'), 'token length pinned');
  assert.ok(v.includes("preg_match('~^arena/[0-9a-f]{6,40}-new$~i',$branch)!==1"), 'non-arena branches never valid');
  assert.ok(v.includes("vc_is_allowed_update_branch($branch,(array)($cfg['branches']??[]))"), 'branch must stay registered (revocation)');
  assert.ok(v.includes('foreach([$b,$b-1,$b+1]as$cand)'), 'previous/next bucket grace');
  assert.ok(v.includes('hash_equals(s4AgentBranchToken($branch,$cand),$token)'), 'constant-time compare');
});

test('v10.844 s4LiveTestUser: static token first, agent token fallback, synthetic agent admin', () => {
  const u = liveUser();
  const staticAt = u.indexOf('hash_equals($want,$given)');
  const agentAt = u.indexOf('s4AgentBranchTokenValid($ab,$given)');
  assert.ok(staticAt > 0 && agentAt > staticAt, 'agent fallback runs after the static check');
  assert.ok(u.includes("$_REQUEST['s4_agent_branch']??''"), 'branch param read');
  assert.ok(u.includes("'username'=>'__agent__'"), 'synthetic agent user');
  assert.ok(u.includes("'role'=>'admin'"), 'agent runs endpoints as admin');
  assert.ok(u.includes("'agent_branch'=>$ab"), 'branch recorded on the synthetic user');
});

test('v10.845 VC_FILE const executes before the access handler (agent-token fatal)', () => {
  // Live finding: s4LiveTestUser()->s4AgentBranchTokenValid()->vc_load()
  // runs from s4AccessHandle() (~line 800) but VC_FILE was defined at
  // ~line 22600; PHP does not hoist top-level consts, so the request
  // died with an empty 500. The const must be defined exactly once,
  // before the s4AccessHandle(); execution line.
  const constAt = php.indexOf("const VC_FILE = __DIR__ . '/.versioncheck.json';");
  const handleAt = php.indexOf('s4AccessHandle();');
  assert.ok(constAt > 0 && handleAt > constAt, 'VC_FILE defined before the early vc_load() callers execute');
  assert.equal(php.indexOf("const VC_FILE ="), php.lastIndexOf("const VC_FILE ="), 'VC_FILE defined exactly once');
});

test('v10.844 pins: scraper 10.844, plugin still 13.3.55', () => {
  assert.match(php, /const APP_VERSION = '10\.847';/);
  assert.match(serverSrc, /LEGACY_VERSION = '10\.847'/);
  assert.ok(plugin.includes("$amphp_plugin_version = '13.3.55';"), 'plugin version unchanged');
});
