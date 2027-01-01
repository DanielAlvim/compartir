// Compartir - Dinheiro: one budget, the expenses of the month, one box for both without asking. What the page no longer shows (savings, pocket
// money, contracts) and what lives inside the finance data (vehicles, home) stays stored.
// node compartir/testes/dinheiro.js <pocketbase>       Only invented data. COMPARTIR_FOTOS=<folder> also saves pictures.
'use strict';
const path = require('path'), { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 600))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8149)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    const enter = async (fam, name, pw) => { const l = await s.login(fam, name, pw); const r = (await s.call('POST', '/api/pinn/password', { oldPassword: pw, newPassword: pw + 'x' }, l.token)).json; return { token: r.token, record: r.record || l.user }; };
    await s.call('POST', '/api/pinn/families/create', { name: 'Um', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const a = await enter('Um', 'Maria', 'senha-teste-1');
    const made = await s.call('POST', '/api/pinn/users/create', { username: 'Rui', password: 'senha-teste-2', role: 'admin' }, a.token);
    const r = await enter('Um', 'Rui', 'senha-teste-2'); ok(!!r && !!r.token, 'há duas pessoas na família', made.text);
    const load = async (who, w, h, dark) => {
      const p = await b.page({ width: w, height: h, scale: 2 });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: who.token, record: who.record }))});` });
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(2500);
      await p.eval(`document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());${dark ? "document.documentElement.classList.add('dark');" : ''}setView('finance');0`); await pause(700); return p;
    };
    const shot = async (p, name) => { if (process.env.COMPARTIR_FOTOS) { await pause(350); await p.shot(path.join(process.env.COMPARTIR_FOTOS, name + '.png')); } };
    const text = p => p.eval("document.getElementById('financeSection').innerText");
    const p = await load(a, 390, 844);

    let x = await text(p);
    ok(await p.eval("/Despesas/.test(pageTitle.textContent)&&!/Dinheiro/.test(document.body.innerText)") && /Orçamento do mês/.test(x) && /Despesas do mês/.test(x), 'abre logo no orçamento e nas despesas', x);
    ok(!/caixa/i.test(x) && await p.eval("!!activeFund()&&!document.getElementById('openExpenseModalBtn').classList.contains('hidden')"), 'não pede para criar uma caixa', x);
    ok(!/Poupança|Mesada|Contratos|Semana|Lançamento/.test(x) && await p.eval("[...document.querySelectorAll('.fin-tab-btn,.fin-period-btn,#openFinanceSettingsBtn,#bimpOpenBtn,#fundPillFin')].every(e=>!e.checkVisibility())"), 'poupança, mesada, contratos e o resto saíram do ecrã', x);

    // ---- budget
    await p.eval("document.getElementById('finSetBudgetBtn').click();0"); await p.eval("document.getElementById('finBudgetValue').value='abc';document.querySelector('#finBudgetForm [type=submit]').click();0");
    ok(await p.eval("!document.getElementById('finBudgetError').classList.contains('hidden')&&!finance.budgetAdjust"), 'um orçamento sem número não é aceite');
    await p.eval("document.getElementById('finBudgetValue').value='400';renderFinance();0"); ok(await p.eval("document.getElementById('finBudgetValue').value") === '400', 'uma atualização não apaga o que se está a escrever');
    await shot(p, 'dinheiro-orcamento'); await p.eval("document.querySelector('#finBudgetForm [type=submit]').click();0"); await pause(300);

    // ---- expense, by hand
    ok(await p.eval("(b=>{const r=b.getBoundingClientRect(),c=getComputedStyle(b);return Math.abs(r.left+r.width/2-innerWidth/2)<12&&r.top<160&&c.backgroundColor==='rgb(196, 40, 31)'&&c.animationName==='finAdd'&&b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})(openExpenseModalBtn)"), 'botão Despesa: vermelho, animado, ao centro e em cima, sem nada por cima');
    await p.eval("document.getElementById('openExpenseModalBtn').click();0"); await pause(300); await shot(p, 'dinheiro-nova');
    ok(await p.eval("['expenseCategoryPicker','expenseRepeatWrap','expensePaidBySelect','expenseSignBtn','expenseStoreInput','expenseDocsWrap'].every(i=>!document.getElementById(i).checkVisibility())&&['expenseAmountInput','expenseTitleInput','expenseDateInput','expenseNoteInput'].every(i=>document.getElementById(i).checkVisibility())"), 'uma despesa só pede valor, onde, data e nota');
    await p.eval("document.getElementById('expenseAmountInput').value='5';document.getElementById('expenseTitleInput').value='Lidl';document.getElementById('saveExpenseBtn').click();0"); await pause(500);
    x = await text(p); ok(/Lidl/.test(x) && /400,00/.test(x) && /395,00/.test(x) && /Já gasto/.test(x), 'mostra o orçamento, o gasto e o que falta', x); await shot(p, 'dinheiro');
    ok(await p.eval("expenses.length===1&&expenses[0].date===finTodayIso()"), 'com a data de hoje');

    // ---- by voice
    ok(await p.eval("vzCan('expense')"), 'o ditado pode registar despesas sem se criar nada');
    await p.eval("VZ_SAVE.expense({title:'Padaria',amount:'2,50',date:finTodayIso()},[]);0"); await pause(500);
    ok(await p.eval("expenses.some(e=>e.title==='Padaria'&&Number(e.amount)===2.5)") && /392,50/.test(await text(p)), 'uma despesa ditada entra na lista', await text(p));

    // ---- edit and delete
    await p.eval("[...document.querySelectorAll('.fin-entry')].find(e=>/Lidl/.test(e.innerText)).click();0"); await pause(300);
    await p.eval("document.getElementById('expenseAmountInput').value='405';document.getElementById('saveExpenseBtn').click();0"); await pause(500);
    x = await text(p); ok(/Gasto a mais/.test(x) && /7,50/.test(x) && await p.eval('expenses.length===2'), 'editar muda a mesma despesa e avisa quando se passa o orçamento', x); await shot(p, 'dinheiro-a-mais');
    await p.eval("window.confirm=()=>true;[...document.querySelectorAll('.fin-entry')].find(e=>/Padaria/.test(e.innerText)).click();0"); await pause(300);
    await p.eval("document.getElementById('deleteExpenseBtn').click();0"); await pause(500); ok(!/Padaria/.test(await text(p)), 'eliminar tira-a da lista');

    // ---- what is stored inside the finance data, and old fields of an expense
    await p.eval(`finance.vehicles=[{id:'v1',name:'Clio',kind:'car'}];finance.vehicleLog=[{id:'l1',vehicle:'v1',type:'km',date:finTodayIso(),odo:1000}];finance.homeLog=[{id:'h1',home:'c1',type:'invoice',title:'Sofá',date:'2026-01-02',amount:10}];finance.depots=[{id:'d1',name:'Poupança',type:'normal'}];
      finance=normalizeFinance(finance);persistState();finQueueSave({id:newRecordId(),amount:20,date:finTodayIso(),category:'children',title:'Livros',store:'Bertrand',note:'',paidBy:'',link:'',items:[],split:[]});renderFinance();0`); await pause(2500);
    await p.eval("[...document.querySelectorAll('.fin-entry')].find(e=>/Livros/.test(e.innerText)).click();0"); await pause(300);
    ok(await p.eval("document.getElementById('expenseStoreInput').checkVisibility()"), 'uma despesa antiga com loja mostra a loja');
    await p.eval("document.getElementById('expenseAmountInput').value='21';document.getElementById('saveExpenseBtn').click();0"); await pause(1500);
    ok(await p.eval("(e=>e.category==='children'&&e.store==='Bertrand'&&Number(e.amount)===21)(expenses.find(e=>e.title==='Livros'))"), 'editar mantém a categoria e a loja que já tinha');
    for (const tab of ['savings', 'contracts', 'allowance']) await p.eval(`finSetTab('${tab}');0`);
    ok(/Despesas do mês/.test(await text(p)), 'um atalho antigo para Contratos ou Poupança abre as despesas');
    ok(!p.errors.length, 'sem erros na página', p.errors);

    // ---- the other person sees the same box; small and dark
    const q = await load(r, 300, 400, true); await pause(800); x = await text(q);
    ok(/Lidl/.test(x) && /400,00/.test(x), 'a outra pessoa vê o mesmo orçamento e as mesmas despesas', x); await shot(q, 'dinheiro-pequeno');
    ok(await q.eval("finance.vehicles.length===1&&finance.vehicleLog.length===1&&finance.homeLog.length===1&&finance.depots.length===1"), 'veículos, registos da casa e poupança continuam guardados', await q.eval("JSON.stringify(finance).slice(0,500)"));
    await q.eval("document.getElementById('openExpenseModalBtn').click();0"); await pause(300); ok(await q.eval("document.getElementById('expenseModal').firstElementChild.scrollWidth<=300"), 'a janela cabe em 300 de largura'); await shot(q, 'dinheiro-pequeno-nova'); await q.eval("closeExpenseModal();0");
    ok(await q.eval("document.getElementById('financeSection').scrollWidth<=300&&document.getElementById('financeScroll').scrollWidth<=document.getElementById('financeScroll').clientWidth"), 'nada sai do ecrã em 300x400');
    await q.eval("setView('vehicles');0"); await pause(700); ok(/Clio/.test(await q.eval('document.body.innerText')), 'a página Veículos mostra o carro');
    await q.eval("fzOpenLogModal({vehicleId:'v1',type:'refuel'});0"); await pause(300); await q.eval("document.getElementById('fzlAmount').value='60';document.getElementById('fzlSave').click();0"); await pause(1500);
    ok(await q.eval("finance.vehicleLog.length===2"), 'e regista um abastecimento'); await q.eval("setView('finance');0"); await pause(700); ok(/60,00/.test(await text(q)), 'que aparece nas despesas do mês', await text(q));

    // ---- a shared box made later: the vehicles do not vanish
    await s.call('POST', '/api/pinn/funds/settings', { name: 'Nova', all: true, split: false, members: [a.record.id, r.record.id] }, a.token);
    await q.eval("localStorage.removeItem('pinn.funds');0"); const z = await load(r, 1280, 800); ok(await z.eval("finance.vehicles.length===1&&/Lidl/.test(document.getElementById('financeSection').innerText)"), 'criar outra caixa não esconde os veículos nem as despesas'); await shot(z, 'dinheiro-computador');
    ok(!q.errors.length && !z.errors.length, 'sem erros no ecrã pequeno e no computador', [q.errors, z.errors]);
  } catch (e) { ok(false, 'o teste parou: ' + (e.stack || e)); } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})();
