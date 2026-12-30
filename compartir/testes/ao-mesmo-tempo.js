// Compartir - several people or devices at the very same moment: nobody's time zone is lost, and the chat opened for the first time on two devices of one
// person asks the second one for the recovery code instead of showing an error.
// node compartir/testes/ao-mesmo-tempo.js <pocketbase>       Only invented data.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 500))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8132)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword), zones = ['Europe/Lisbon', 'Atlantic/Azores', 'Europe/Paris', 'Europe/London', 'America/New_York', 'Asia/Tokyo', 'Africa/Luanda', 'America/Sao_Paulo'], who = [];
    for (let i = 0; i < zones.length; i++) { const f = 'F' + i; await s.call('POST', '/api/pinn/families/create', { name: f, adminName: 'Ana', adminPassword: 'senha-teste-1' }, main.token); const l = await s.login(f, 'Ana', 'senha-teste-1'); who.push((await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, l.token)).json); }
    const page = async () => { const p = await b.page({ width: 390, height: 844, scale: 1 }); await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: who[0].token, record: who[0].record }))})` }); await p.send('Page.navigate', { url: s.base + '/' }); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); return p; };
    const [p, q] = await Promise.all([page(), page()]); await pause(1500);
    const tables = JSON.parse(await p.eval(`JSON.stringify(${JSON.stringify(zones)}.map(z=>sysZoneTable(z)))`));
    let refused = 0, lost = 0;
    for (let round = 0; round < 12; round++) { // every round moves everybody to another zone, all at once
      const want = who.map((_, i) => (i + round) % zones.length), res = await Promise.all(who.map((w, i) => s.call('POST', '/api/pinn/time', tables[want[i]], w.token)));
      refused += res.filter(r => r.status !== 200).length;
      const got = await Promise.all(who.map(w => s.call('GET', '/api/pinn/time', undefined, w.token))); if (got.some(r => r.status !== 200)) refused++;
      const file = JSON.parse(require('fs').readFileSync(require('path').join(s.dir, 'pb_data', 'pinn_time.json'), 'utf8')).profiles;
      lost += who.filter((w, i) => !file[w.record.id] || file[w.record.id].zone !== zones[want[i]]).length;
    }
    ok(!refused, 'fuso horário: 8 pessoas ao mesmo tempo, 12 vezes, nenhuma recusada', refused); ok(!lost, 'e fica guardado o de cada pessoa', lost);
    await Promise.all([p, q].map(x => x.eval("setView('chat');0")));
    const done = x => x.until("['code','unlock','error','ready'].includes(chatS.phase)", 20000);
    await Promise.all([done(p), done(q)]); await pause(800);
    const ph = [await p.eval('chatS.phase'), await q.eval('chatS.phase')].sort(); ok(ph.join() === 'code,unlock', 'chat: um telemóvel mostra o código, o outro pede-o', [ph, await p.eval('chatS.err'), await q.eval('chatS.err')]);
  } catch (e) { ok(false, 'erro no teste', String(e && e.stack || e)); } finally { await b.close(); await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})();
