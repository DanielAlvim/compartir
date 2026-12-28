// Compartir - what does a phone do while the server is down or refuses a change? node compartir/testes/tentativas.js [--antes]
// The real js/idlemode.js and js/areas.js run with a pretended clock: one change waits, the server fails for an hour, then it works again.
// --antes: the same with the files of the branch before the audit (menu-e-porta), for the comparison.
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), before = process.argv.includes('--antes');
const file = f => (before ? execFileSync('git', ['show', 'menu-e-porta:' + f], { cwd: ROOT, encoding: 'utf8' }) : fs.readFileSync(path.join(ROOT, f), 'utf8'));

async function hour(answer) {
  let now = 1e12, seq = 0, down = true, calls = [];
  const timers = new Map(), store = {};
  const setT = (fn, ms) => { timers.set(++seq, { at: now + (Number(ms) || 0), fn }); return seq; };
  const quiet = { addEventListener() {}, dispatchEvent() {} };
  const ctx = { console: { warn() {}, error() {}, log() {} }, Math, JSON, Promise, Object, Array, String, Number, Set, Event: class {},
    Date: class extends Date { static now() { return now; } }, setTimeout: setT, clearTimeout: id => timers.delete(id), setInterval: () => 0, clearInterval() {},
    document: { ...quiet, visibilityState: 'hidden', documentElement: { classList: { toggle() {} } } }, navigator: { onLine: true },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    ...quiet, familyRecordId: 'fam', familySyncState: 'ok', setSyncStatus() {}, applyFamilyData() {}, rerenderAfterRemoteChange() {}, composeFamilyState: () => ({}),
    currentUser: () => ({ id: 'u', family: 'fam' }), pb: { authStore: { isValid: true } },
    mergeFamilyData: (b, l) => l, isCurrentUserGuest: () => false,
    apiFetch: async () => { calls.push(now); if (!down) return { ok: true, status: 200, json: async () => ({ success: true, updated: 'z' }) }; if (answer === 0) throw new TypeError('offline'); return { ok: false, status: answer, json: async () => ({ error: 'x' }) }; } };
  ctx.window = ctx; vm.createContext(ctx);
  vm.runInContext(file('pb_public/js/idlemode.js'), ctx);
  vm.runInContext(file('pb_public/js/areas.js') + `
    ;areaServer = true; areaStateFamily = 'fam'; areaState = { lists: { keys: ['familyLists'], base: {}, updated: 'a' } };
    globalThis.go = () => { areaPendingWrite({ lists: { family: 'fam', seq: 1, base: {}, baseUpdated: 'a', local: { familyLists: [1] } } }); return areasFlush(); };
    globalThis.waiting = () => areasHavePending();`, ctx);
  const settle = async () => { for (let i = 0; i < 30; i++) await null; await new Promise(r => setImmediate(r)); };
  const until = async (end, stop) => {
    for (let i = 0; i < 5000; i++) {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end || (stop && stop())) break;
      timers.delete(next[0]); now = next[1].at; next[1].fn(); await settle();
    }
  };
  await ctx.go(); await settle();
  const t0 = now;
  await until(t0 + 3600e3);
  const n = calls.length, gaps = calls.slice(1).map((c, i) => Math.round((c - calls[i]) / 1000));
  down = false; const back = now;
  await until(back + 3600e3, () => !ctx.waiting());
  return { n, gaps, kept: !ctx.waiting(), after: Math.round((now - back) / 1000) };
}
(async () => {
  let bad = 0;
  for (const [name, a] of [['servidor sem resposta', 0], ['erro 500 do servidor', 500], ['alteração recusada (400)', 400]]) {
    const r = await hour(a);
    const ok = r.n <= 15 && r.kept && r.after <= 12 * 60;
    if (!ok) bad++;
    console.log(`${ok ? 'ok    ' : 'FALHOU'} ${name}: ${r.n} pedidos numa hora (intervalos em s: ${r.gaps.slice(0, 8).join(', ')}${r.gaps.length > 8 ? ' …' : ''}); alteração ${r.kept ? 'enviada ' + r.after + ' s depois de o servidor voltar' : 'PERDIDA ou por enviar'}`);
  }
  if (before) return;
  process.exit(bad ? 1 : 0);
})();
