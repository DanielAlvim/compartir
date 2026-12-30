// Compartir - starts a real PocketBase with the app and ALL add-ons on an empty, temporary database (only invented data).
// Shared by the tests of this folder. Usage: const s = await start(pocketbaseProgram); ... await s.stop();
// The hooks use fixed paths (/pb_data): on Windows a virtual drive points to the temporary folder, elsewhere it needs a container.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const ROOT = process.env.COMPARTIR_RAIZ || path.join(__dirname, '..', '..');   // another copy of the repository, to compare before and after
const ADMIN_PASSWORD = 'teste-principal-1';
const SU = { identity: 'teste@example.com', password: 'teste-superuser-1' };

function freeDrive() {
  // letters left behind by a test that was cut off: they point to a folder of these tests that is gone
  for (const m of String(spawnSync('subst').stdout || '').matchAll(/^([A-Z]:)\\: => (.+)$/gm)) if (/compartir-teste-/.test(m[2]) && !fs.existsSync(m[2].trim())) spawnSync('subst', [m[1], '/D']);
  for (const l of 'TUVWXYRQON') if (!fs.existsSync(l + ':\\')) return l + ':';
  throw new Error('Sem letra de unidade livre');
}
async function start(pb, port = 8097) {
  if (process.platform !== 'win32') throw new Error('Por agora só no Windows (unidade virtual)');
  const dir = fs.mkdtempSync(path.join(process.env.COMPARTIR_TMP || os.tmpdir(), 'compartir-teste-'));
  for (const d of ['pb_hooks', 'pb_public']) fs.cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  const addons = path.join(ROOT, 'addons');
  fs.mkdirSync(path.join(dir, 'pb_hooks', 'addons'), { recursive: true });
  for (const id of fs.readdirSync(addons)) {
    const man = path.join(addons, id, 'addon.json');
    if (!fs.existsSync(man)) continue;
    for (const d of ['pb_hooks', 'pb_public']) if (fs.existsSync(path.join(addons, id, d))) fs.cpSync(path.join(addons, id, d), path.join(dir, d), { recursive: true });
    fs.copyFileSync(man, path.join(dir, 'pb_hooks', 'addons', id + '.json'));
  }
  for (const d of ['pb_data', 'pinn_konfig']) fs.mkdirSync(path.join(dir, d));
  let drive = '';   // several tests may start at the same time: the letter counts only if it points to the own folder
  for (let i = 0; i < 6 && !drive; i++) {
    const l = freeDrive();
    if (spawnSync('subst', [l, dir]).status === 0 && fs.realpathSync.native(l + '\\').toLowerCase() === fs.realpathSync.native(dir).toLowerCase()) drive = l;
  }
  if (!drive) throw new Error('Não foi possível criar a unidade virtual');
  const exe = path.resolve(pb), base = 'http://127.0.0.1:' + port;
  const cleanUp = () => { spawnSync('subst', [drive, '/D']); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { console.log('Pasta temporária por apagar: ' + dir); } };
  let log = '', exited = false, proc = null;
  const stop = async () => { if (proc && !exited) { proc.kill(); for (let i = 0; i < 50 && !exited; i++) await new Promise(r => setTimeout(r, 100)); } cleanUp(); };
  let extra = {};
  const serve = async () => {
    exited = false;
    proc = spawn(exe, ['serve', '--http=127.0.0.1:' + port, '--dir=' + drive + '\\pb_data', '--publicDir=' + drive + '\\pb_public', '--hooksDir=' + drive + '\\pb_hooks', '--hooksWatch=false'],
      { cwd: drive + '\\', env: { ...process.env, PINN_ADMIN_SENHA: ADMIN_PASSWORD, TZ: 'Europe/Lisbon', ...extra } });
    proc.stdout.on('data', d => { log += d; }); proc.stderr.on('data', d => { log += d; }); proc.on('exit', () => { exited = true; });
    let ok = false;
    for (let i = 0; i < 120 && !ok && !exited; i++) { try { ok = (await fetch(base + '/api/health')).ok; } catch (e) { /* not yet */ } if (!ok) await new Promise(r => setTimeout(r, 250)); }
    if (!ok) throw new Error('O PocketBase não arrancou\n' + log.slice(-3000));
  };
  // like a power cut: ended in the middle of everything, then started again with the same data
  const crash = async () => { proc.kill('SIGKILL'); for (let i = 0; i < 100 && !exited; i++) await new Promise(r => setTimeout(r, 50)); await serve(); };
  // started again with other settings; between = what happens while it is off
  const restart = async (env, between) => { proc.kill(); for (let i = 0; i < 100 && !exited; i++) await new Promise(r => setTimeout(r, 50)); extra = env || {}; if (between) await between(); await serve(); };
  try {
    const su = spawnSync(exe, ['superuser', 'upsert', SU.identity, SU.password, '--dir=' + drive + '\\pb_data', '--hooksDir=' + drive + '\\none'], { cwd: drive + '\\', encoding: 'utf8' });
    if (su.status !== 0) throw new Error('superuser: ' + su.stdout + su.stderr);
    await serve();
  } catch (e) { await stop(); throw e; }
  // one request; token optional. -> { status, text, json, bytes }
  const call = async (method, url, body, token, headers) => {
    const init = { method, headers: { 'X-Pinn-Api': '2', ...(token ? { Authorization: token } : {}), ...(headers || {}) }, signal: AbortSignal.timeout(20000) };
    if (body instanceof FormData) init.body = body;
    else if (body !== undefined && method !== 'GET') { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
    try {
      const r = await fetch(base + url, init), text = await r.text();
      let json = null; try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: r.status, text, json, bytes: text.length };
    } catch (e) { return { status: 0, text: String(e.message), json: null, bytes: 0 }; }
  };
  const login = async (family, username, password) => {
    const r = await call('POST', '/api/pinn/login', family ? { family, username, password } : { mainAdmin: true, username, password });
    if (!r.json || !r.json.token) throw new Error('login ' + username + ': ' + r.status + ' ' + r.text);
    return { token: r.json.token, user: r.json.record };
  };
  return { base, dir, call, login, stop, crash, restart, log: () => log, adminPassword: ADMIN_PASSWORD, superuser: async () => (await call('POST', '/api/collections/_superusers/auth-with-password', SU)).json.token };
}
// All routes of the app and the add-ons as [method, path, former address?], read from the source
function routes() {
  const out = [], seen = new Set();
  const files = fs.readdirSync(path.join(ROOT, 'pb_hooks')).filter(f => f.endsWith('.pb.js')).map(f => path.join(ROOT, 'pb_hooks', f));
  for (const id of fs.readdirSync(path.join(ROOT, 'addons'))) {
    const d = path.join(ROOT, 'addons', id, 'pb_hooks');
    if (fs.existsSync(d)) fs.readdirSync(d).filter(f => f.endsWith('.pb.js')).forEach(f => files.push(path.join(d, f)));
  }
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const add = (m, p, former) => { const k = m + ' ' + p; if (!seen.has(k)) { seen.add(k); out.push([m, p, !!former]); } };
    for (const m of src.matchAll(/routerAdd\("([A-Z]+)",\s*"([^"]+)"/g)) add(m[1], m[2]);
    for (const m of src.matchAll(/\[((?:"[^"]+",?\s*)+)\]\.forEach\(\(?(\w+)\)?\s*=>\s*routerAdd\("([A-Z]+)",\s*\2/g)) [...m[1].matchAll(/"([^"]+)"/g)].forEach((p, i) => add(m[3], p[1], i > 0));
  }
  return out;
}
module.exports = { start, routes, ROOT };
