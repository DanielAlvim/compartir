// Compartir - blood glucose: only the person sees the readings, sharing is read only and can be taken back, admins and the export never see them;
// form, warning, chart, edit and delete on small screens, double tap, no connection, a sync while typing.
// node compartir/testes/glicemia.js <pocketbase>       Only invented data. COMPARTIR_FOTO=<path> keeps pictures.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const READY = "typeof ntStarted !== 'undefined' && ntStarted === true", pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 600))); };
const id15 = () => Array.from({ length: 15 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8124)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    const account = async (fam, user, pw) => { const l = await s.login(fam, user, pw), r = (await s.call('POST', '/api/pinn/password', { oldPassword: pw, newPassword: pw + '-2' }, l.token)).json; return { ...r, record: r.record || l.user }; };
    const family = async (name) => { await s.call('POST', '/api/pinn/families/create', { name, adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token); return account(name, 'Maria', 'senha-teste-1'); };
    const maria = await family('Um'), other = await family('Dois');
    for (const u of ['Rui', 'Ana']) await s.call('POST', '/api/pinn/users/create', { username: u, password: 'senha-membro-1', role: 'member' }, maria.token);
    const rui = await account('Um', 'Rui', 'senha-membro-1'), ana = await account('Um', 'Ana', 'senha-membro-1');
    const get = async (who) => (await s.call('GET', '/api/pinn/glucose', undefined, who.token)), post = (who, a, body) => s.call('POST', '/api/pinn/glucose/' + a, body, who.token);
    const ago = (d, h = 0) => new Date(Date.now() - d * 864e5 - h * 36e5).toISOString();
    // --- server
    const first = { id: id15(), new: true, value: 777, measured: ago(1), note: 'NOTASECRETA' };
    ok((await post(rui, 'save', first)).status === 200 && (await post(rui, 'save', first)).status === 200, 'guardar, e repetir o mesmo envio');
    ok((await get(rui)).json.readings.length === 1, 'o envio repetido não cria um segundo registo');
    const secret = t => /NOTASECRETA|"value":777\b/.test(t);   // not just 777: random IDs may contain it
    ok(!secret((await get(maria)).text) && !secret((await get(ana)).text) && !secret((await get(other)).text), 'nem a administradora, nem outro membro, nem outra família veem', (await get(maria)).text);
    ok((await s.call('GET', '/api/pinn/glucose')).status === 401, 'sem sessão: recusado');
    for (const [t, v] of [['sem valor', {}], ['texto', { value: 'abc' }], ['decimais', { value: 10.5 }], ['zero', { value: 0 }], ['futuro', { value: 100, measured: ago(-2) }], ['data inválida', { value: 100, measured: '2026-13-45' }]])
      ok((await post(rui, 'save', { id: id15(), new: true, measured: ago(0), ...v })).status === 400, 'recusa ' + t);
    ok((await post(maria, 'save', { ...first, value: 5 })).status === 400 && (await post(maria, 'delete', { id: first.id })).status === 200 && (await get(rui)).json.readings[0].value === 777, 'outra pessoa não altera nem apaga o registo');
    ok((await post(rui, 'share', { profile: other.record.id, on: true })).status === 400, 'não se partilha com outra família');
    await post(rui, 'share', { profile: ana.record.id, on: true }); await post(rui, 'share', { profile: ana.record.id, on: true });
    let a = (await get(ana)).json;
    ok(a.from.length === 1 && a.from[0].readings[0].value === 777 && !a.readings.length, 'a pessoa escolhida vê', a);
    ok(!secret((await get(maria)).text), 'a administradora continua a não ver', (await get(maria)).text);
    ok((await post(ana, 'save', { ...first, value: 5 })).status === 400 && (await post(ana, 'delete', { id: first.id })).status === 200 && (await get(rui)).json.readings[0].value === 777, 'quem recebe a partilha só consulta');
    await post(rui, 'share', { profile: ana.record.id, on: false });
    ok(!secret((await get(ana)).text), 'partilha retirada: deixa de ver');
    for (const [who, u] of [['da família', maria], ['principal', main]]) {
      const o = await s.call('GET', '/api/pinn/export/overview?family=' + maria.record.family, undefined, u.token);
      ok(o.status === 200 && !(o.json.collections || [{ name: 'glucose' }]).some(c => /glucose/.test(c.name)), 'exportação do administrador ' + who + ' sem glicemia', o.text);
      ok(!secret((await s.call('GET', '/api/pinn/export/collection?name=glucose_readings&family=' + maria.record.family, undefined, u.token)).text), 'pedido direto da tabela: nada (' + who + ')');
    }
    await s.crash(); ok((await get(rui)).json.readings.length === 1, 'os registos sobrevivem a uma falha do servidor');
    // --- app
    const load = async (u, size) => {
      const p = await b.page(size);
      await p.send('Page.navigate', { url: s.base + '/icon-192.png' }); await pause(400);
      await p.eval(`localStorage.setItem('pocketbase_auth', ${JSON.stringify(JSON.stringify({ token: u.token, record: u.record }))}); window.confirm=()=>true; 0`);
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until(READY, 40000); await pause(2000);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click(); window.asked=[]; window.answer=true; window.confirm=t=>{asked.push(t);return answer}; setView('family'); famSetTab('health'); 0");
      await p.until("document.querySelector('[data-hgact=share]')", 8000); return p;
    };
    const tap = (p, act) => p.eval(`document.querySelector('[data-hgact=${act}]').click(); 0`), fits = p => p.eval('document.documentElement.scrollWidth<=innerWidth && document.getElementById("famScroll").scrollWidth<=document.getElementById("famScroll").clientWidth');
    const fill = (p, v) => p.eval(`(()=>{const v=${JSON.stringify(v)};for(const k in v)document.getElementById(k).value=v[k]})()`), send = (p, times = 1) => p.eval(`for(let i=0;i<${times};i++)document.querySelector('.hg-card [type=submit]').click(); 0`);
    const photo = (p, t) => process.env.COMPARTIR_FOTO ? p.shot(process.env.COMPARTIR_FOTO + '-' + t + '.png') : 0;
    await Promise.all([[maria, { width: 390, height: 844 }, 'normal'], [other, { width: 300, height: 400 }, 'pequeno']].map(async ([u, size, name]) => {
      const p = await load(u, size), t = x => name + ': ' + x, mine = async () => (await get(u)).json.readings;
      ok(await p.eval("document.querySelector('.hg-card').innerText.includes('Ainda não há registos')"), t('página Saúde sem registos'));
      await tap(p, 'new'); ok(await p.eval("document.getElementById('pageTitle').textContent==='Glicemia' && document.activeElement.id==='hgValue'"), t('o formulário abre pronto a escrever'));
      await send(p); ok(await p.eval("document.getElementById('hgErr').textContent.length>5") && !(await mine()).length, t('sem valor: avisa e não guarda'));
      await fill(p, { hgValue: '1020' }); await p.eval('answer=false;0'); await send(p); await pause(300);
      ok((await p.eval('asked.join()')).includes('1020') && !(await mine()).length && await p.eval("!!document.getElementById('hgValue')"), t('valor fora do habitual: pergunta antes, "não" volta ao formulário'));
      await p.eval("hgValue.focus();renderFamily();0"); ok(await p.eval("hgValue.value==='1020' && document.activeElement.id==='hgValue'"), t('uma sincronização não apaga o que se está a escrever'));
      await p.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await fill(p, { hgValue: '102', hgNote: '<b>Jejum</b>' }); await send(p); await p.until("document.getElementById('hgErr').textContent.length>5", 15000);
      ok(await p.eval("hgValue.value==='102'"), t('sem internet: avisa e mantém o que foi escrito')); await photo(p, name + '-registar');
      await p.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await send(p, 3); await p.until("document.querySelector('.hg-big')", 8000); await pause(400);
      let l = await mine(); ok(l.length === 1 && l[0].value === 102 && Math.abs(new Date(l[0].measured.replace(' ', 'T')) - Date.now()) < 36e5, t('três toques guardam um só registo, à hora certa'), l);
      for (const [v, d, note] of [[104, 6.1], [118, 5.1], [109, 4.1, 'Jantar tarde'], [101, 3.1], [97, 2.1], [106, 1.1], [130, 20], [90, 200]]) await post(u, 'save', { id: id15(), new: true, value: v, measured: ago(d), note });
      await p.eval('hgLoad()'); await pause(500); await p.eval("famScroll.scrollTop=0;0"); ok(await fits(p), t('página Saúde cabe no ecrã')); await photo(p, name + '-saude');
      await tap(p, 'history'); ok(await p.eval("document.querySelectorAll('.hg-row').length") === 7 && await fits(p), t('histórico de 7 dias')); await photo(p, name + '-historico');
      ok(await p.eval("!document.querySelector('.hg-row b b') && document.querySelector('.hg-row').innerText.includes('<b>Jejum</b>')"), t('uma nota com código aparece como texto'));
      await p.eval("(()=>{const r=document.querySelector('.hg-chart').getBoundingClientRect();document.querySelector('.hg-chart').dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+r.width*36/330,clientY:r.top+50}))})()");
      ok((await p.eval("document.querySelector('.hg-tip').textContent")).startsWith('104'), t('tocar no gráfico mostra o valor desse ponto'));
      const rows = async r => { await p.eval(`document.querySelector('[data-hgact=range][data-id="${r}"]').click();0`); return p.eval("document.querySelectorAll('.hg-row').length"); };
      ok(await rows(30) === 8 && await rows(0) === 9, t('30 dias e tudo'));
      await tap(p, 'menu'); await photo(p, name + '-menu'); await tap(p, 'edit'); await fill(p, { hgValue: '103' }); await send(p); await p.until("document.querySelector('.hg-list')", 8000);
      ok((await mine()).some(r => r.id === l[0].id && r.value === 103), t('editar'));
      await p.eval('answer=true;0'); await tap(p, 'menu'); await tap(p, 'delete'); await pause(900);
      l = (await mine()).filter(r => r.id === l[0].id); ok(!l.length && await p.eval("!document.querySelector('.hg-list').innerText.includes('103')"), t('eliminar, com confirmação'));
      await tap(p, 'back'); await tap(p, 'share'); ok(await fits(p), t('página de partilha cabe'));
      if (u === maria) {
        await p.eval(`document.querySelector('[data-hgshare="${ana.record.id}"]').click();0`); await pause(800); await photo(p, name + '-partilhar');
        ok((await get(ana)).json.from.length === 1 && !(await get(rui)).json.from.length, t('partilhar na app: só a pessoa escolhida vê'));
        const q = await load(ana, { width: 390, height: 844 }); await q.eval("[...document.querySelectorAll('.hp-who button')].find(e=>/Maria/.test(e.textContent)).click();0"); await q.eval("document.querySelector('[data-hgact=history]').click();0");
        ok(await q.eval("document.querySelectorAll('.hg-row').length>3 && !document.querySelector('[data-hgact=menu]') && document.querySelector('.hg-h').textContent.includes('Maria')"), t('quem recebe vê o histórico, sem editar nem eliminar')); await photo(q, name + '-recebida');
        ok(!q.errors.length, t('sem erros de programa (quem recebe)'), q.errors);
      } else ok(await p.eval("document.querySelector('.hg-card').innerText.includes('Mais ninguém')"), t('sem mais contas: explica'));
      if (process.env.COMPARTIR_FOTO) { await tap(p, 'back'); await tap(p, 'history'); await p.eval("document.documentElement.classList.add('dark');0"); await pause(300); await photo(p, name + '-escuro'); }
      ok(!p.errors.length, t('sem erros de programa'), p.errors);
    }));
    // --- nothing in messages, account deleted
    const su = await s.superuser();
    const all = (await Promise.all(['notices', 'push_messages', 'error_log', 'family_data', 'family_areas'].map(c => s.call('GET', `/api/collections/${c}/records?perPage=500`, undefined, su)))).map(r => r.text).join();
    ok(!/glucose|glicemia|NOTASECRETA|Jantar tarde/i.test(all), 'nada da glicemia em notificações, registo de erros ou dados da família');
    await s.call('DELETE', '/api/collections/profiles/records/' + rui.record.id, undefined, su);
    ok(!secret((await s.call('GET', '/api/collections/glucose_readings/records?perPage=500', undefined, su)).text), 'conta apagada: os registos vão com ela');
  } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
