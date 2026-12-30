// Compartir - habits: only the person sees them, those of a child also the adults; one star per habit and day; the page, the form,
// earlier weeks, put aside, delete, voice, no connection, small screen.
// node compartir/testes/habitos.js <pocketbase>       Only invented data. COMPARTIR_FOTO=<path> keeps pictures.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const READY = "typeof ntStarted !== 'undefined' && ntStarted === true", pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 600))); };
const id15 = () => Array.from({ length: 15 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, day = k => { const d = new Date(); d.setDate(d.getDate() + k); return iso(d); };
const wd = (new Date().getDay() + 6) % 7, MON = day(-wd), TODAY = day(0);   // wd: 0 = Monday
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8126)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    const account = async (fam, user, pw) => { const l = await s.login(fam, user, pw), r = (await s.call('POST', '/api/pinn/password', { oldPassword: pw, newPassword: pw + '-2' }, l.token)).json; return { ...r, record: r.record || l.user }; };
    const family = async (name) => { await s.call('POST', '/api/pinn/families/create', { name, adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token); return account(name, 'Maria', 'senha-teste-1'); };
    const maria = await family('Um'), other = await family('Dois');
    for (const u of ['Rui', 'Leo']) await s.call('POST', '/api/pinn/users/create', { username: u, password: 'senha-membro-1', role: 'member' }, maria.token);
    await s.call('POST', '/api/pinn/users/create', { username: 'Visita', password: 'senha-membro-1', role: 'member' }, maria.token);
    const [rui, leo, guest] = [await account('Um', 'Rui', 'senha-membro-1'), await account('Um', 'Leo', 'senha-membro-1'), await account('Um', 'Visita', 'senha-membro-1')];
    await s.call('PATCH', '/api/collections/profiles/records/' + guest.record.id, { role: 'guest', member: '' }, await s.superuser());
    const load = async (u, size) => {
      const p = await b.page(size);
      await p.send('Page.navigate', { url: s.base + '/icon-192.png' }); await pause(300);
      await p.eval(`localStorage.setItem('pocketbase_auth', ${JSON.stringify(JSON.stringify({ token: u.token, record: u.record }))}); 0`);
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until(READY, 40000); await pause(1500);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click(); document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove()); 0"); return p;
    };
    // a child without an account and one with an account, both by birthday
    const pm = await load(maria, { width: 390, height: 844 });
    await pm.eval(`members = members.map(m => m.id === ${JSON.stringify(leo.record.member)} ? { ...m, birthday: '2015-03-02' } : m).concat({ id: 'rita0001', name: 'Rita', color: '#4A6A8A', birthday: '2019-05-05' }); saveMembers(); 0`);
    const get = (u, w = MON) => s.call('GET', '/api/pinn/habits/list?week=' + w, undefined, u.token), post = (u, a, body) => s.call('POST', '/api/pinn/habits/' + a, body, u.token);
    const who = async u => ((await get(u)).json.people || []).map(p => p.member).sort().join();
    for (let i = 0; i < 20 && !(await who(maria)).includes('rita0001'); i++) await pause(500);
    // --- server
    const M = maria.record.member, R = rui.record.member, L = leo.record.member;
    ok(await who(maria) === [M, L, 'rita0001'].sort().join() && await who(rui) === [R, L, 'rita0001'].sort().join(), 'os adultos veem-se a si e às crianças, não uns aos outros', [await who(maria), await who(rui)]);
    ok(await who(leo) === L, 'a criança só se vê a si', await who(leo));
    ok((await get(guest)).status === 403 && (await s.call('GET', '/api/pinn/habits/list?week=' + MON)).status === 401, 'convidado e sem sessão: recusado');
    const h = { id: id15(), new: true, member: R, name: 'SEGREDO creme', days: '1234567' };
    ok((await post(rui, 'save', h)).status === 200 && (await post(rui, 'save', h)).status === 200 && (await get(rui)).json.people[0].habits.length === 1, 'guardar; o mesmo envio repetido não cria outro');
    const st = { habit: h.id, day: TODAY, on: true }, stars = async () => (await get(rui)).json.people[0].stars[h.id];
    const both = await Promise.all([1, 2, 3, 4].map(() => post(rui, 'star', st)));
    ok(both.every(r => r.status === 200) && (await stars()).join() === TODAY, 'quatro toques ao mesmo tempo dão uma só estrela', both.map(r => r.text));
    for (const [t, d] of [['futuro', day(3)], ['há um mês', day(-30)], ['data inválida', '2026-02-30'], ['sem data', '']]) ok((await post(rui, 'star', { ...st, day: d })).status === 400, 'estrela recusada: ' + t);
    for (const [t, v] of [['sem nome', { name: ' ' }], ['sem dias', { days: '' }], ['pessoa desconhecida', { member: 'x' }], ['outro adulto', { member: M }]]) ok((await post(rui, 'save', { ...h, id: id15(), ...v })).status === 400, 'hábito recusado: ' + t);
    for (const [t, u] of [['a administradora', maria], ['a criança', leo], ['outra família', other]]) {
      const r = await Promise.all([get(u), post(u, 'star', { ...st, on: false }), post(u, 'save', { ...h, name: 'x' }), post(u, 'end', { id: h.id, day: TODAY }), post(u, 'delete', { id: h.id })]);
      ok(!r[0].text.includes('SEGREDO') && r.slice(1, 4).every(x => x.status === 400) && (await stars()).length === 1, t + ' não vê, não marca, não altera e não apaga', r.map(x => x.status));
    }
    const kid = { id: id15(), new: true, member: 'rita0001', name: 'Dentes da Rita', days: '1234567' };
    await post(rui, 'save', kid); await post(maria, 'star', { habit: kid.id, day: TODAY, on: true });
    ok((await get(rui)).json.people.find(p => p.member === 'rita0001').stars[kid.id].join() === TODAY && !(await get(leo)).text.includes('Rita'), 'hábitos de uma criança: os dois adultos marcam, o irmão não vê');
    for (const [t, u] of [['da administradora', maria], ['do principal', main]]) {
      const c = await s.call('GET', '/api/pinn/export/collection?name=habits&family=' + maria.record.family, undefined, u.token), e = await s.call('GET', '/api/pinn/export/collection?name=habit_stars&family=' + maria.record.family, undefined, u.token);
      ok(c.status === 200 && !c.text.includes('SEGREDO') && !e.text.includes(h.id) && (u !== maria || (c.text.includes('Dentes da Rita') && e.text.includes(kid.id))), 'exportação ' + t + ' sem os hábitos de outros adultos', c.text);
    }
    ok((await s.call('GET', '/api/pinn/export/collection?name=habits&family=' + maria.record.family, undefined, maria.token)).status === 200, 'a exportação responde');
    ok((await get(maria, 'lixo')).status === 400, 'semana inválida: recusada');
    await s.crash(); ok((await stars()).length === 1, 'as estrelas sobrevivem a uma falha do servidor');
    // --- app
    const photo = (p, t) => process.env.COMPARTIR_FOTO ? p.shot(process.env.COMPARTIR_FOTO + '-' + t + '.png') : 0, tap = (p, sel) => p.eval(`(e=>{if(!e)return false;e.click();return true})(document.querySelector(${JSON.stringify(sel)}))`);
    const fits = p => p.eval("document.documentElement.scrollWidth<=innerWidth && (e=>e.scrollWidth<=e.clientWidth)(document.querySelector('.hb-root'))"), rows = p => p.eval("[...document.querySelectorAll('.hb-name')].map(e=>e.textContent)");
    await Promise.all([[maria, pm, 'normal', M], [other, await load(other, { width: 300, height: 400 }), 'pequeno', other.record.member]].map(async ([u, p, name, me]) => {
      const t = x => name + ': ' + x, mine = async w => (await get(u, w)).json.people.find(x => x.member === me);
      ok(await p.eval("!!document.querySelector('#menuGrid [data-view=habits]')") && await p.until("(i=>i&&i.naturalWidth>0)(document.querySelector('#menuGrid [data-view=habits] img'))", 10000), t('botão no Menu com fotografia'));
      await tap(p, '#menuGrid [data-view=habits]'); await p.until("document.querySelector('.hb-none')", 8000);
      ok(await p.eval("document.querySelector('.hb-none').textContent.includes('Ainda não há hábitos')"), t('página vazia explica o que fazer'));
      await tap(p, '.hb-add'); ok(await p.eval("document.querySelectorAll('[data-hbidea]').length===6 && document.querySelectorAll('[data-hbday][aria-pressed=true]').length===7"), t('formulário com os seis exemplos e todos os dias'));
      await p.eval('hbSave();0'); await pause(100); ok(await p.eval("!hbErr.classList.contains('hidden') && hbErr.textContent.includes('nome')"), t('sem nome: avisa'));
      await tap(p, '[data-hbidea]'); await p.eval("document.querySelectorAll('[data-hbday]').forEach(b=>b.click());hbSave();0"); await pause(100); ok(await p.eval("hbErr.textContent.includes('dia')"), t('sem dias: avisa'));
      await photo(p, name + '-novo'); ok(await p.eval("(e=>e.scrollWidth<=e.clientWidth)(document.getElementById('fzModal2Body'))"), t('o formulário cabe'));
      await p.eval("document.querySelectorAll('[data-hbday]').forEach(b=>b.click());for(let i=0;i<3;i++)document.querySelector('#hbForm [type=submit]').click();0");
      await p.until("document.querySelector('.hb-row .hb-name')", 8000); ok((await rows(p)).join() === 'Lavar os dentes' && (await mine()).habits.length === 1, t('três toques em Guardar criam um só hábito'));
      const star = `[data-hb="star ${(await mine()).habits[0].id} ${TODAY}"]`, on = () => p.eval(`document.querySelector(${JSON.stringify(star)}).getAttribute('aria-pressed')==='true'`), idle = () => p.until('hbBusy.size===0', 15000);
      await tap(p, star); await idle(); ok(await on() && Object.values((await mine()).stars)[0].length === 1 && await p.eval("document.querySelector('.hb-score').textContent.includes('1 de 1')"), t('tocar na estrela marca e conta'));
      await tap(p, star); await idle(); ok(!(await on()) && !Object.values((await mine()).stars)[0].length, t('tocar outra vez desmarca'));
      await p.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await tap(p, star); await idle(); ok(!(await on()), t('sem internet: a estrela volta atrás, não engana'));
      await p.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      const own = (await mine()).habits[0].id, not = String((wd + 1) % 7 + 1);   // a habit for every day but tomorrow's weekday
      for (const [x, d] of [['Tomar banho', '1234567'], ['Lavar a cara', '1234567'], ['Pôr creme', '1234567'], ['Fazer a barba', '1234567'.replace(not, '')], ['Medicação <b>x</b>', '1234567']]) await post(u, 'save', { id: id15(), new: true, member: me, name: x, days: d });
      for (const x of (await mine()).habits.slice(0, 4)) for (let k = 0; k <= wd; k++) if (x.position !== 2 || k !== 1) await post(u, 'star', { habit: x.id, day: day(k - wd), on: true });
      await p.eval('hbLoad()'); await p.until("document.querySelectorAll('.hb-name').length===6", 8000);
      ok(await p.eval("document.querySelectorAll('.hb-box .is-next').length + [...document.querySelectorAll('.hb-box .hb-day>span')].length") === 6 * (6 - wd) && await p.eval("document.querySelectorAll('.hb-box button.hb-day').length") === 6 * (wd + 1), t('dias futuros não se marcam; um dia sem hábito tem traço'));
      ok(await p.eval("!document.querySelector('.hb-name b') && document.body.innerText.includes('Medicação <b>x</b>')"), t('um nome com código aparece como texto'));
      ok(await fits(p) && await p.eval("Math.min(...[...document.querySelectorAll('.hb-root button')].map(e=>e.offsetHeight))>=36 && Math.min(...[...document.querySelectorAll('.hb-box button.hb-day')].map(e=>e.offsetHeight))>=44"), t('cabe no ecrã e as estrelas têm 44 de altura'));
      ok(await p.eval(`(()=>{const f=document.querySelector('.hb-add').getBoundingClientRect();return innerWidth>=360||[...document.querySelectorAll('.hb-box button.hb-day')].every(e=>{const r=e.getBoundingClientRect();return r.top>=f.bottom||r.bottom<=f.top||r.right<=f.left})})()`), t('no ecrã pequeno o «+» não tapa estrelas'));
      ok(await p.eval("Math.min(...[...document.querySelectorAll('.hb-name')].map(e=>e.offsetWidth))>=100 && Math.max(...[...document.querySelectorAll('.hb-row')].slice(1,6).map(e=>e.offsetHeight))<90"), t('os nomes têm espaço para se lerem'));
      await p.eval("document.querySelectorAll('#finToast,[class*=toast]').forEach(e=>e.style.visibility='hidden');document.activeElement.blur();0"); await photo(p, name + '-semana'); await p.eval("document.documentElement.classList.add('dark');0"); await pause(300); await photo(p, name + '-escuro'); await p.eval("document.documentElement.classList.remove('dark');0");
      // an earlier week, put aside, follow again, delete
      await tap(p, '[data-hb="turn -7"]'); await p.until(`hbData.week===${JSON.stringify(day(-wd - 7))}`, 8000); await pause(200);
      ok(await p.eval("!document.querySelector('.hb-box button.hb-day') && !document.querySelector('[data-hb=\"turn 7\"]').disabled"), t('semanas anteriores são só para consultar'));
      await tap(p, '[data-hb="turn 7"]'); await p.until(`hbData.week===${JSON.stringify(MON)} && document.querySelector('.hb-name')`, 8000);
      await tap(p, `[data-hb="edit ${own}"]`); ok(await p.eval("document.getElementById('hbName').value==='Lavar os dentes' && !document.querySelector('[data-hbidea]')"), t('tocar no nome abre para editar'));
      await tap(p, '[data-hbdo=end]'); await p.until("document.querySelector('.hb-olds button')", 8000); ok((await rows(p)).length === 5 && Object.values((await mine()).stars).flat().length > 0 && (await mine()).stars[own].length === wd + 1, t('deixar de seguir guarda as estrelas'));
      await tap(p, '.hb-olds button'); await tap(p, '[data-hbdo=end]'); await p.until("document.querySelectorAll('.hb-name').length===6", 8000); ok(true, t('voltar a seguir'));
      await tap(p, `[data-hb="edit ${own}"]`); await tap(p, '[data-hbdo=delete]'); await pause(400); await photo(p, name + '-eliminar');
      ok((await mine()).habits.length === 6, t('eliminar pergunta primeiro'));
      await p.eval("[...document.querySelectorAll('button')].filter(e=>e.getClientRects().length && e.textContent.trim()==='Eliminar' && !e.dataset.hbdo).pop().click();0"); await p.until("document.querySelectorAll('.hb-name').length===5", 8000); ok((await mine()).habits.length === 5, t('eliminar, depois de confirmar'));
      // voice: the sentence is typed, the way behind it is the same
      await p.eval("vzOpen();vzRead('Novo hábito passear o cão à segunda e à quinta');0"); await pause(200); ok(await p.eval("document.getElementById('vzModal').innerText.includes('Passear o cão') && document.getElementById('vzModal').innerText.includes('seg')") && (await mine()).habits.length === 5, t('por voz: mostra e só guarda depois de confirmar')); await photo(p, name + '-voz');
      await tap(p, '#vzModal .vz-main'); await p.until("document.querySelectorAll('.hb-name').length===6", 10000); ok((await mine()).habits.some(x => x.name === 'Passear o cão' && x.days === '14'), t('por voz: guardado com os dias'), (await mine()).habits);
      if (u === maria) {
        await tap(p, '[data-hb="person rita0001"]'); ok((await rows(p)).join() === 'Dentes da Rita', t('separador da criança')); await photo(p, name + '-crianca');
      }
      ok(!p.errors.length, t('sem erros de programa'), p.errors);
    }));
    // --- person and family deleted
    const su = await s.superuser(), all = async c => (await s.call('GET', `/api/collections/${c}/records?perPage=500`, undefined, su)).text;
    await s.call('DELETE', '/api/collections/profiles/records/' + rui.record.id, undefined, su);
    ok(!(await all('habits')).includes('SEGREDO') && !(await all('habit_stars')).includes(h.id) && (await all('habits')).includes('Dentes da Rita'), 'conta apagada: os hábitos e as estrelas vão com ela, os dos outros ficam');
    await s.call('DELETE', '/api/collections/families/records/' + maria.record.family, undefined, su);
    ok(!(await all('habits')).includes(maria.record.family) && !(await all('habit_stars')).includes(maria.record.family), 'família apagada: nada fica');
  } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
