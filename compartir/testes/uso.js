// Compartir - using the app like somebody in a hurry: double tap, no connection, slow connection, expired session, keyboard only, turned phone.
// node compartir/testes/uso.js <pocketbase>       Only invented data.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const READY = "typeof ntStarted !== 'undefined' && ntStarted === true", pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 500))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8118)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const f = await s.login('Exemplo', 'Maria', 'senha-teste-1');
    const a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, f.token)).json;
    const load = async (cfg, token) => {
      const p = await b.page(cfg);
      await p.send('Page.navigate', { url: s.base + '/icon-192.png' }); await pause(400);
      await p.eval(`localStorage.setItem('pocketbase_auth', ${JSON.stringify(JSON.stringify({ token: token || a.token, record: a.record }))}); 0`);
      await p.send('Page.navigate', { url: s.base + '/' }); if (!token) { await p.until(READY); await pause(2500); }
      return p;
    };
    const net = (p, offline, latency = 0) => p.send('Network.emulateNetworkConditions', { offline, latency, downloadThroughput: latency ? 50000 : -1, uploadThroughput: latency ? 20000 : -1 });
    const tasks = async () => (await s.call('GET', '/api/pinn/tasks', undefined, a.token)).json.tasks;
    // real taps on the screen (a tap by program would also reach a button that is already hidden)
    const tap = async (p, x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
    const add = async (p, title, taps) => {
      await p.eval(`(async()=>{ setView('tasks'); await new Promise(r=>setTimeout(r,300)); document.getElementById('openTaskModalBtn').click(); await new Promise(r=>setTimeout(r,500)); document.getElementById('taskTitleInput').value=${JSON.stringify(title)}; document.getElementById('saveTask').scrollIntoView({block:'center'}); })()`);
      const [x, y] = await p.eval("(()=>{const r=document.getElementById('saveTask').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()");
      await Promise.all(Array.from({ length: taps }, () => tap(p, x, y))); await pause(1500);
      return p.eval("[document.getElementById('taskFormStatus').textContent, document.getElementById('taskModal').classList.contains('hidden')]");
    };
    const count = async t => (await tasks()).filter(x => x.title === t).length;
    const phone = { width: 390, height: 844 };
    await Promise.all([
      (async () => {
        const p = await load(phone);
        const r = await add(p, 'Toque triplo', 3); ok(await count('Toque triplo') === 1, 'três toques rápidos em Guardar criam uma só tarefa', [await count('Toque triplo'), r]);
        await net(p, true); await p.eval("window.dispatchEvent(new Event('offline'));0");
        const o = await add(p, 'Sem ligação', 1); ok(await count('Sem ligação') === 0 && await p.eval("document.body.innerText.includes('Sem ligação')"), 'sem ligação a tarefa aparece no ecrã e fica à espera', o);
        await net(p, false); await p.eval("window.dispatchEvent(new Event('online'));0");
        for (let i = 0; i < 25 && !(await count('Sem ligação')); i++) await pause(1000);
        ok(await count('Sem ligação') === 1, 'quando a ligação volta a tarefa é enviada uma vez', await count('Sem ligação'));
        await net(p, false, 1500); const w = await add(p, 'Rede lenta', 2); await pause(5000); ok(await count('Rede lenta') === 1, 'com rede lenta e dois toques fica uma só tarefa', [await count('Rede lenta'), w]);
        ok(!p.errors.length, 'sem erros de programa', p.errors);
      })(),
      (async () => {
        const p = await load(phone, a.token.slice(0, -4) + 'AAAA'); await pause(6000);
        if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO);
        const t0 = p.requests.length; await pause(8000);
        ok(await p.eval("!pb.authStore.isValid && [...document.querySelectorAll('button')].some(e=>e.offsetParent&&e.innerText.trim()==='Avançar')"), 'sessão expirada: aparece o ecrã de entrada'); ok(p.requests.slice(t0).filter(q => /\/api\//.test(q.url)).length < 6, 'sessão expirada: não repete pedidos à API sem parar', p.requests.slice(t0).filter(q => /\/api\//.test(q.url)).map(q => q.status + ' ' + q.url.replace(s.base, '')));
      })(),
      (async () => {
        const p = await load({ width: 844, height: 390 }), wide = [];
        for (const v of ['overview', 'calendar', 'tasks', 'lists', 'finance', 'family', 'settings', 'chat']) { await p.eval(`setView('${v}');0`); await pause(350); const x = await p.eval('document.documentElement.scrollWidth-innerWidth'); if (x > 0) wide.push(v + ' ' + x); }
        ok(!wide.length, 'telemóvel deitado: nada sai do ecrã para o lado', wide);
        await p.eval("setView('tasks');document.getElementById('openTaskModalBtn').click();0"); await pause(500);
        ok(await p.eval("(()=>{const e=document.getElementById('saveTask');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()"), 'telemóvel deitado: o botão Guardar da tarefa alcança-se');
      })(),
      (async () => {
        const p = await load({ width: 1366, height: 768, mobile: false }), seen = [];
        await p.eval("document.activeElement.blur(); setView('overview');0"); await pause(600);
        const tab = async () => { for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); };
        for (let i = 0; i < 40; i++) { await tab(); await pause(220); seen.push(await p.eval("(()=>{const e=document.activeElement,c=getComputedStyle(e),r=e.getBoundingClientRect();return {page:e===document.body,id:(e.id||e.className||e.tagName).toString().slice(0,60),name:(e.getAttribute('aria-label')||e.innerText||e.title||e.placeholder||e.labels&&e.labels[0]&&e.labels[0].innerText||'').trim().slice(0,30),mark:c.outlineStyle!=='none'&&parseFloat(c.outlineWidth)>0||c.boxShadow!=='none',vis:r.width>0&&r.right>0&&r.left<innerWidth}})()")); }
        ok(new Set(seen.map(x => x.id + x.name)).size > 15, 'a tecla Tab percorre a página', seen.length); const body = seen.filter(x => x.id !== 'BODY' && !x.page);
        ok(body.every(x => x.mark), 'vê-se sempre onde está o foco', body.filter(x => !x.mark)); ok(body.every(x => x.name), 'cada elemento com foco tem nome', body.filter(x => !x.name)); ok(body.every(x => x.vis), 'o foco nunca está escondido', body.filter(x => !x.vis));
        await p.eval("setView('tasks');0"); await pause(400); await p.eval("document.getElementById('openTaskModalBtn').focus();document.getElementById('openTaskModalBtn').click();0"); await pause(500); const out = [];
        for (let i = 0; i < 25; i++) { await tab(); if (!(await p.eval("document.getElementById('taskModal').contains(document.activeElement)||document.activeElement===document.body"))) out.push(i); }
        ok(!out.length, 'numa janela aberta o foco fica dentro dela', out.length);
        ok(await p.eval("(()=>{const m=document.getElementById('taskModal'),h=document.getElementById(m.getAttribute('aria-labelledby'));return m.getAttribute('role')==='dialog'&&!!h&&!!h.innerText.trim()&&document.getElementById('taskTitleInput').labels.length>0})()"), 'a janela e os campos têm nome para o leitor de ecrã');
        for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await pause(400);
        ok(await p.eval("document.getElementById('taskModal').classList.contains('hidden')"), 'Escape fecha a janela'); ok(await p.eval("document.activeElement.id==='openTaskModalBtn'"), 'e o foco volta ao botão que a abriu', await p.eval('document.activeElement.id||document.activeElement.tagName'));
        ok(await p.eval("document.documentElement.lang") === 'pt-PT', 'a página diz aos leitores de ecrã que está em português', await p.eval("document.documentElement.lang"));
      })(),
    ]);
  } finally { await b.close(); await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas\nUTILIZAÇÃO: ${bad ? 'FALHOU' : 'OK'}`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
