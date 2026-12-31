// Compartir - Casa: only the maintenance, with suggestions for a house with 1 hectare. Each one is accepted, changed or refused; nothing is stored
// before that. The other tabs are gone from the screen, their data is not.
// node compartir/testes/casa.js <pocketbase>       Only invented data. COMPARTIR_FOTOS=<folder> also saves pictures.
'use strict';
const path = require('path'), { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 600))); };

// ---- next date on the server (no server needed)
global.__hooks = path.join(__dirname, '../../pb_hooks'); global.$app = {};
const T = require('../../pb_hooks/pinn-tasks.js'), grass = { months: 1, season: [3, 10], next: '2027-03-01', nextSet: '2026-12-31' };
ok(T.maintNextDue(grass, '', '2027-01-05') === '2027-03-01' && T.maintNextDue(grass, '2027-05-10', '2027-05-10') === '2027-06-10', 'relva: começa em março e repete todos os meses');
ok(T.maintNextDue(grass, '2027-10-20', '2027-10-20') === '2028-03-01' && T.maintNextDue(grass, '2027-01-10', '2027-01-10') === '2027-03-01', 'depois de outubro só volta em março');
ok(T.maintNextDue({ months: 1 }, '2027-10-20', '2027-10-20') === '2027-11-20', 'as outras repetem o ano inteiro');
delete global.$app;

(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8153)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Um', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const l = await s.login('Um', 'Maria', 'senha-teste-1'), a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, l.token)).json;
    const load = async (w, h, dark) => {
      const p = await b.page({ width: w, height: h, scale: 2 });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))})` });
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(2500);
      await p.eval(`document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());window.confirm=()=>true;${dark ? "document.documentElement.classList.add('dark');" : ''}setView('home');0`); await pause(800); return p;
    };
    const shot = async (p, name) => { if (process.env.COMPARTIR_FOTOS) { await pause(400); await p.shot(path.join(process.env.COMPARTIR_FOTOS, name + '.png')); } };
    const p = await load(390, 844), text = q => q.eval("document.getElementById('houseSection').innerText"), tap = async (act, id) => { await p.eval(`document.querySelector('[data-hsact=plan-${act}]${id ? `[data-id=${id}]` : ''}').click();0`); await pause(400); };

    let x = await text(p); await shot(p, 'casa');
    ok(/Plano de manutenção/i.test(x) && /Sugestões/i.test(x) && await p.eval("!document.getElementById('hsTabs').checkVisibility()&&!document.getElementById('fundPillHs').checkVisibility()"), 'abre logo na Manutenção, sem os outros separadores', x);
    const want = ['Limpar mato à volta da casa e do terreno', 'Cortar relva e ervas', 'Podar árvores e arbustos', 'Rever a rega', 'Rever vedações, portões e caminhos', 'Limpar caleiras e valetas', 'Ver o telhado', 'Limpar a chaminé', 'Revisão do esquentador ou da caldeira', 'Testar detetores de fumo', 'Ver a validade dos extintores', 'Rever máquinas do jardim', 'Furo ou poço: ver a bomba e analisar a água', 'Fossa: verificar'];
    ok(want.every(t => x.includes(t)) && await p.eval("document.querySelectorAll('.hs-plan').length===14"), 'propõe as 14 tarefas', want.filter(t => !x.includes(t)));
    ok(/Todos os meses, de março a outubro/.test(x) && /Todos os anos, se houver/.test(x) && x.includes('Confirma o prazo legal deste ano na Câmara Municipal ou na GNR.'), 'com a repetição e a nota do mato');
    ok(await p.eval("houseMaintenance.length===0&&!taskRecords.length"), 'nada entra sem confirmação');
    ok(await p.eval("['2026-12-31','2027-07-01'].map(d=>hsPlanFirst(HS_PLAN[1],d)+' '+hsPlanFirst(HS_PLAN[4],d)+' '+hsPlanFirst(HS_PLAN[9],d)).join()") === '2027-03-01 2027-03-15 2027-01-01,2027-07-01 2027-09-15 2027-08-01', 'a primeira data respeita a época', await p.eval("hsPlanFirst(HS_PLAN[1],'2026-12-31')"));

    // ---- accept, change, refuse
    await tap('ok', 'p_brush'); ok(await p.eval("houseMaintenance.length===1&&houseMaintenance[0].months===12&&/GNR/.test(houseMaintenance[0].note)&&/-03-01$/.test(houseMaintenance[0].next)&&document.querySelectorAll('.hs-plan').length===13"), 'Aceitar põe-na no plano, com a nota', await p.eval('houseMaintenance'));
    await tap('ok', 'p_grass'); ok(/Só de março a outubro/.test(await text(p)), 'a relva mostra os meses em que se faz', await text(p));
    await tap('edit', 'p_roof'); ok(await p.eval("houseMaintenance.length===2&&document.getElementById('hswTitle').value==='Ver o telhado'"), 'Mudar abre a tarefa preenchida, sem a guardar'); await shot(p, 'casa-mudar');
    await p.eval("document.getElementById('hswMonths').value='24';document.getElementById('hsMaintSave').click();0"); await pause(400); ok(await p.eval("houseMaintenance.some(m=>m.id==='w_p_roof'&&m.months===24)&&!document.querySelector('[data-id=p_roof]')"), 'guarda o que se mudou');
    await tap('no', 'p_septic'); await tap('no', 'p_well'); x = await text(p); ok(!/Fossa|Furo/.test(x) && /recusadas \(2\)/.test(x) && await p.eval('hsMaintItems().length===3'), 'Recusar tira-as da lista', x);
    await shot(p, 'casa-plano');
    await p.eval(`document.querySelector('[data-hsact=maint-edit][data-id=w_p_grass]').click();0`); await pause(300); await p.eval("document.getElementById('hswNote').value='Atrás da casa';document.getElementById('hsMaintSave').click();0"); await pause(300);
    ok(await p.eval("(m=>m.note==='Atrás da casa'&&m.season.join()==='3,10')(houseMaintenance.find(m=>m.id==='w_p_grass'))&&houseMaintenance.filter(m=>m.refused).length===2"), 'mudar uma tarefa mantém a época e as recusadas');

    // ---- due today: the server makes the task
    await p.eval("houseMaintenance=houseMaintenance.map(m=>m.id==='w_p_brush'?{...m,next:finTodayIso(),nextSet:finTodayIso()}:m);hsMaintChanged();0");
    ok(await p.until("taskRecords.some(t=>/Limpar mato/.test(t.title)&&/GNR/.test(t.notes||''))", 15000), 'no dia certo aparece nas Tarefas, com a nota', await p.eval('taskRecords'));
    ok(!(await p.eval("taskRecords.some(t=>/telhado|Fossa|\\(2\\)/.test(t.title))")), 'só essa');

    // ---- data of the tabs that left
    await p.eval("finance.homes=[{id:'c1',name:'Casa',mode:'owned',type:'house',rent:{},own:{loan:{}}}];finance.homeLog=[{id:'l1',home:'c1',type:'invoice',title:'Sofá',date:'2026-01-02',amount:10}];finance.homeMeters=[{id:'m1',home:'c1',type:'water',name:'Água'}];persistState();0"); await pause(2500);
    for (const t of ['overview', 'costs', 'meters', 'defects', 'garden']) await p.eval(`hsOpen('${t}');0`);
    ok(/Plano de manutenção/i.test(await text(p)), 'um atalho antigo abre a Manutenção'); ok(!p.errors.length, 'sem erros na página', p.errors);

    const q = await load(300, 400, true); x = await text(q); await shot(q, 'casa-pequeno'); await q.eval("document.querySelector('.hs-plan').scrollIntoView();0"); await shot(q, 'casa-pequeno-2');
    ok(await q.eval("houseMaintenance.length===5&&finance.homes.length===1&&finance.homeLog.length===1&&finance.homeMeters.length===1") && !/Fossa/.test(x), 'ao voltar a abrir está tudo guardado, também os dados dos separadores antigos', await q.eval('[houseMaintenance,finance.homeLog]'));
    ok(await q.eval("(e=>e.scrollWidth<=e.clientWidth)(document.getElementById('hsScroll'))&&document.documentElement.scrollWidth<=300"), 'nada sai do ecrã em 300x400');
    await q.eval("document.querySelector('[data-hsact=plan-again]').click();0"); await pause(300); ok(/Fossa/.test(await text(q)) && await q.eval("!houseMaintenance.some(m=>m.refused)"), 'as recusadas podem voltar a ser vistas');
    const z = await load(1280, 800); await shot(z, 'casa-computador'); ok(!q.errors.length && !z.errors.length, 'sem erros no ecrã pequeno e no computador', [q.errors, z.errors]);
  } catch (e) { ok(false, 'o teste parou: ' + (e.stack || e)); } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})();
