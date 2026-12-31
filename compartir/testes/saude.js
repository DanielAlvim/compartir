// Compartir - Health (point 9 of 2.5): whose health is chosen at the top; blood glucose, appointments and medicines of each person; sharing is read only and
// can be taken back; appointments stand in the calendar of the person; reminders; adding by voice shows name, dose and hour.
// node compartir/testes/saude.js <pocketbase>       Only invented data. COMPARTIR_FOTO=<path> keeps pictures.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador'), path = require('path');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 600))); };
const iso = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };

// ---- reminders: which ones are due (no server needed)
global.__hooks = path.join(__dirname, '../../pb_hooks'); global.$app = {};
const H = require('../../addons/health/pb_hooks/pinn-health.js'), rec = { id: 'r', getString: () => 'm' };
const due = (data, day, hour) => H.dueReminders(rec, data, H.remindSettings(data), { iso: day, min: hour * 60 }, 'pt-PT', {}).map(r => r.key);
const med = (more) => ({ meds: { list: [{ id: 'x', name: 'A', times: ['08:00'], ...more }], taken: {} } });   // 4 January 2027 is a Monday
ok(due(med(), '2027-01-04', 8).length === 1 && !due(med(), '2027-01-04', 7).length, 'medicamento: aviso à hora, ligado de origem');
ok(due(med({ days: '1' }), '2027-01-04', 8).length === 1 && !due(med({ days: '1' }), '2027-01-05', 8).length && due(med({ days: '7' }), '2027-01-10', 8).length === 1, 'só nos dias escolhidos');
ok(!due({ meds: { ...med().meds, taken: { '2027-01-04': ['x@08:00'] } } }, '2027-01-04', 8).length && !due({ meds: { ...med().meds, remind: { on: false } } }, '2027-01-04', 8).length, 'já tomado ou desligado: sem aviso');
const appt = { appointments: [{ id: 'c', who: 'Cardiologia', date: '2027-01-05', time: '10:00' }] };
ok(due(appt, '2027-01-04', 18).length === 1 && due(appt, '2027-01-05', 8).length === 1 && !due(appt, '2027-01-05', 9).length && !due(appt, '2027-01-03', 18).length, 'consulta: aviso na véspera às 18:00 e duas horas antes');
ok(due({ appointments: [{ ...appt.appointments[0], time: '' }] }, '2027-01-04', 18).length === 1 && !due({ appointments: [{ ...appt.appointments[0], time: '' }] }, '2027-01-05', 8).length, 'consulta sem hora: só na véspera');
// what the page no longer shows must not send notices nobody can switch off
const old = { drink: { remind: { on: true } }, hands: { remind: { on: true, times: ['10:00'] } }, sleep: { bed: '10:30', remind: { on: true } }, fruit: { remind: { on: true, times: ['10:00'] } }, checkup: { remind: { on: true } }, ...med({ times: ['10:00'], stock: { on: true, qty: 0, per: 1 } }) };
ok(due(old, '2027-01-04', 10).join().startsWith('m|') && due(old, '2027-01-04', 10).length === 1, 'o que saiu do ecrã não avisa; o medicamento sim', due(old, '2027-01-04', 10));
delete global.$app;

(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8151)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    const account = async (user, pw) => { const l = await s.login('Um', user, pw), r = (await s.call('POST', '/api/pinn/password', { oldPassword: pw, newPassword: pw + '-2' }, l.token)).json; return { token: r.token, record: r.record || l.user }; };
    await s.call('POST', '/api/pinn/families/create', { name: 'Um', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const maria = await account('Maria', 'senha-teste-1');
    await s.call('POST', '/api/pinn/users/create', { username: 'Rui', password: 'senha-membro-1', role: 'member' }, maria.token);
    const rui = await account('Rui', 'senha-membro-1');
    const health = async (u) => (await s.call('GET', '/api/pinn/health', undefined, u.token)).json, share = (u, to, on) => s.call('POST', '/api/pinn/glucose/share', { profile: to.record.id, on }, u.token);
    const me = { maria: (await health(maria)).me, rui: (await health(rui)).me };
    const load = async (u, size) => {
      const p = await b.page(size);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: u.token, record: u.record }))});localStorage.setItem('pinn.voiceInfo','1');window.confirm=()=>true;window.webkitSpeechRecognition=undefined;window.SpeechRecognition=undefined;` });
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(2000);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();setView('family');famSetTab('health');0"); await p.until("ghState.loaded&&hgNow()", 8000); await pause(300); await p.eval("document.getElementById('abBanner')?.remove();0"); return p;
    };
    const shot = (p, t) => process.env.COMPARTIR_FOTO ? p.shot(process.env.COMPARTIR_FOTO + '-' + t + '.png') : 0;
    const click = async (p, sel, wait = 400) => { await p.eval(`document.querySelector(${JSON.stringify(sel)}).click();0`); await pause(wait); };
    const fill = (p, v) => p.eval(`(()=>{const v=${JSON.stringify(v)};for(const k in v)document.getElementById(k).value=v[k]})()`);
    const pane = p => p.eval('famPane.innerText'), who = (p, name) => p.eval(`[...document.querySelectorAll('.hp-who button')].find(e=>e.textContent==='${name}').click();0`);
    const fits = p => p.eval("document.documentElement.scrollWidth<=innerWidth&&famScroll.scrollWidth<=famScroll.clientWidth&&[...famPane.querySelectorAll('.hp-who button,.hp-take,.hp-pen,.hg-btn')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height>=43&&e.scrollWidth<=e.clientWidth+1})");

    // data as 2.4 left it: the reminder is off because that was the default, there was no medicine yet
    await s.call('POST', '/api/pinn/health', { member: me.maria, data: { drink: { goal: 2000, log: {} }, meds: { list: [], taken: {}, remind: { on: false } } }, expected: (await health(maria)).people.find(x => x.member === me.maria).updated }, maria.token);
    const p = await load(maria, { width: 390, height: 844 });
    ok(await p.eval("[...document.querySelectorAll('.hp-who button')].map(e=>e.textContent+e.getAttribute('aria-pressed')).join()") === 'Mariatrue,Ruifalse', 'no topo escolhe-se a pessoa; abre na própria');
    ok(await p.eval("[...famPane.querySelectorAll('.hg-h')].map(e=>e.textContent).join()") === 'Glicemia,Consultas,Medicamentos', 'três partes: Glicemia, Consultas, Medicamentos'); await shot(p, 'vazia');
    // appointment
    await click(p, '[data-ghact=appt-new]'); await fill(p, { hpApWho: 'Cardiologia', hpApPlace: 'Hospital Novo', hpApDate: iso(0), hpApTime: '23:30', hpApNote: 'Levar <b>exames</b>' }); await shot(p, 'consulta'); await click(p, '[data-ghact=modal-save]', 900);
    ok(/Cardiologia[\s\S]*23:30[\s\S]*Hospital Novo[\s\S]*<b>exames/.test(await pane(p)), 'consulta: médico, data, hora, local e notas', await pane(p));
    // medicine
    await click(p, '[data-ghact=med-new]'); await fill(p, { hpMedName: 'Paracetamol', hpMedDose: '500 mg' }); await p.eval("(t=>{t[0].value='08:00';t[1].value='20:00'})(document.querySelectorAll('.hp-med-time'));0"); await shot(p, 'medicamento');
    ok(await p.eval("['hpMedKind','hpMedPrn','hpStockOn','hpMedCode'].every(i=>!document.getElementById(i).checkVisibility())"), 'o medicamento pede só nome, dose, horas e dias'); await click(p, '[data-ghact=modal-save]', 900);
    const other = String((new Date().getDay() || 7) % 7 + 1);   // tomorrow's day
    await click(p, '[data-ghact=med-new]'); await fill(p, { hpMedName: 'Vitamina D' }); await p.eval(`document.querySelectorAll('.hp-med-day').forEach(e=>{e.checked=e.value==='${other}'});0`); await click(p, '[data-ghact=modal-save]', 900);
    ok(await p.eval("document.querySelectorAll('.hp-take').length") === 2 && /Hoje não[\s\S]*Vitamina D/.test(await pane(p)), 'duas tomas hoje; o de outro dia aparece à parte', await pane(p));
    await click(p, '.hp-take', 900); ok(await p.eval("document.querySelector('.hp-take').getAttribute('aria-pressed')==='true'&&/✓ Tomado/.test(document.querySelector('.hp-take').textContent)"), 'botão Tomado');
    let h = (await health(maria)).people.find(x => x.member === me.maria).data;
    ok(h.meds.list.length === 2 && h.meds.list[1].days === other && h.meds.taken[iso(0)].length === 1 && h.meds.remind.on === true && h.appointments[0].place === 'Hospital Novo', 'tudo ficou no servidor, com o aviso ligado', h);
    await p.eval("[...document.querySelectorAll('[data-ghact=med-edit]')].pop().click();0"); await pause(300); await click(p, '[data-ghact=modal-del]', 900); ok(!/Vitamina D/.test(await pane(p)), 'eliminar um medicamento');
    await shot(p, 'cheia'); ok(await fits(p), '390: cabe e os botões são grandes');
    // calendar
    const cal = (q) => q.eval("events.filter(e=>/Consulta: Cardiologia/.test(e.title)).map(e=>({d:e.date,t:e.time,w:getAssignedMembersForEvent(e).map(m=>memberShortName(m)).join(),r:e.pinnHoliday}))");
    let e = await cal(p); ok(e.length === 1 && e[0].w === 'Maria' && e[0].t === '23:30' && e[0].d === iso(0), 'a consulta está no calendário da pessoa', e);
    await p.eval("setView('calendar');0"); await pause(700); await p.eval("document.querySelector('#calWho [data-who=\"'+members.find(m=>m.name==='Rui').id+'\"]').click();0"); await pause(500);
    ok(!(await p.eval("/Cardiologia/.test(calendarBody.innerText)")), 'no calendário do Rui não aparece'); await p.eval("document.querySelector('#calWho [data-who=\"\"]').click();0");

    // sharing
    await p.eval("setView('family');famSetTab('health');0"); await pause(300);
    const r = await load(rui, { width: 300, height: 400 });
    ok(!(await cal(r)).length && !JSON.stringify(await health(rui)).includes('Paracetamol'), 'sem partilha, o Rui não recebe nada');
    await who(r, 'Maria'); await pause(300); ok(/Maria ainda não partilhou/.test(await pane(r)) && !(await r.eval("!!document.querySelector('.hp-take,[data-ghact=med-new],[data-hgact=new]')")), 'na Maria diz que ainda não partilhou', await pane(r));
    await click(p, '[data-hgact=share]'); await click(p, `[data-hgshare="${rui.record.id}"]`, 800); await shot(p, 'partilhar'); await click(p, '[data-hgact=back]');
    ok(/Partilhado com Rui/.test(await pane(p)), 'a página diz com quem está partilhado');
    const mine = (await health(rui)).people.find(x => x.member === me.maria); ok(mine && mine.shared && Object.keys(mine.data).sort().join() === 'appointments,meds', 'o Rui recebe só consultas e medicamentos', mine);
    ok((await s.call('POST', '/api/pinn/health', { member: me.maria, data: { meds: {} } }, rui.token)).status === 403, 'mas o servidor não o deixa alterar');
    await r.eval('ghLoad()'); await r.eval('hgLoad()'); await pause(900);
    ok(/Paracetamol[\s\S]*Tomado/.test(await pane(r)) && await r.eval("[...document.querySelectorAll('.hp-take')].every(e=>e.disabled)&&!document.querySelector('[data-ghact=med-new],[data-ghact=med-edit],[data-ghact=appt-new],[data-ghact=appt-edit],[data-hgact=new]')"), 'vê se foi tomado, sem botões para mudar', await pane(r));
    e = await cal(r); ok(e.length === 1 && e[0].w === 'Maria', 'a consulta partilhada aparece no calendário, em nome da Maria', e);
    for (const dark of [false, true]) { await r.eval(`document.documentElement.classList.toggle('dark',${dark});0`); await who(r, 'Maria'); await pause(300); ok(await fits(r), '300x400 ' + (dark ? 'escuro' : 'claro') + ': cabe'); await shot(r, '300' + (dark ? '-escuro' : '')); await r.eval("document.querySelector('.hp-take').scrollIntoView();0"); await shot(r, '300-tomas' + (dark ? '-escuro' : '')); }
    await share(maria, rui, false); ok(!JSON.stringify(await health(rui)).includes('Paracetamol'), 'partilha retirada: deixa de receber');

    // voice (typed: this browser has no speech recognition)
    await who(r, 'Rui'); await pause(200);
    const say = async (t) => { await r.eval("vzOpen();0"); await pause(150); await r.eval(`(()=>{vzType.value=${JSON.stringify(t)};vzRead(vzType.value)})()`); await pause(200); };
    await say('tomar paracetamol 500 mg às 8 da manhã'); await shot(r, '300-ditado-escuro');
    ok(await r.eval("(l=>l.length===3&&l.map(e=>e.innerText).join('|')==='Paracetamol|500 mg|08:00'&&l.every(e=>parseFloat(getComputedStyle(e).fontSize)>=19&&e.getClientRects().length===1&&e.offsetHeight<30))([...document.querySelectorAll('.vz-big > b')])"), 'ditado: nome, dose e hora em letras grandes para confirmar', await r.eval("vzModal.innerText"));
    ok(!(await health(rui)).people[0].data.meds, 'antes de confirmar nada é guardado');
    await click(r, '#vzModal [data-vz=save]', 1500); h = (await health(rui)).people.find(x => x.member === me.rui).data; ok(h.meds.list.length === 1 && h.meds.list[0].dose === '500 mg' && h.meds.list[0].times.join() === '08:00', 'medicamento ditado, guardado', h.meds);
    await say('consulta de cardiologia dia 12 às 10 horas'); await click(r, '#vzModal [data-vz=save]', 1500); h = (await health(rui)).people.find(x => x.member === me.rui).data; ok(h.appointments.length === 1 && h.appointments[0].who === 'Cardiologia' && h.appointments[0].time === '10:00' && /-12$/.test(h.appointments[0].date), 'consulta ditada, guardada', h.appointments);
    const c = await load(maria, { width: 1280, height: 800, mobile: false }); ok(await fits(c) && /Cardiologia/.test(await pane(c)), 'computador: cabe e tem os dados'); await shot(c, 'computador');
    ok(!p.errors.length && !r.errors.length && !c.errors.length, 'sem erros de programa', [p.errors, r.errors, c.errors]);
    const su = await s.superuser(), log = (await Promise.all(['notices', 'error_log', 'family_data', 'family_areas', 'calendar_events'].map(x => s.call('GET', `/api/collections/${x}/records?perPage=500`, undefined, su)))).map(x => x.text).join();
    ok(!/Paracetamol|Cardiologia/.test(log), 'nada da saúde nos dados que toda a família recebe');
  } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
