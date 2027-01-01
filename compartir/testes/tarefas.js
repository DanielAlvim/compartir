// Compartir - the Tarefas page on two phones: groups, Editar in sight on every task (Eliminar only in the form), priority and colour, "Feita" that deletes with Anular, filter by person, a new task that only asks
// for the essentials, and "X concluiu uma tarefa" on the phones of the others (app closed), once and never on one's own.
// node compartir/testes/tarefas.js <pocketbase>       Only invented data. COMPARTIR_FOTOS=<folder> also saves pictures.
'use strict';
const http = require('http'), path = require('path');
const { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 500))); };
(async () => {
  const port = Number(process.env.COMPARTIR_PORT || 8128), wakes = [];
  const service = http.createServer((q, r) => { wakes.push(q.url); r.statusCode = 201; r.end(); }).listen(port + 1000, '127.0.0.1');
  const s = await start(process.argv[2], port), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword), who = {};
    const account = async (u, pw) => { const l = await s.login('Um', u, pw), j = (await s.call('POST', '/api/pinn/password', { oldPassword: pw, newPassword: pw + '-2' }, l.token)).json; who[u] = { token: j.token, record: j.record || l.user }; };
    await s.call('POST', '/api/pinn/families/create', { name: 'Um', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token); await account('Maria', 'senha-teste-1');
    for (const u of ['Rui', 'Bia']) { await s.call('POST', '/api/pinn/users/create', { username: u, password: 'senha-membro-1', role: 'member' }, who.Maria.token); await account(u, 'senha-membro-1'); }
    const areas = (await s.call('POST', '/api/pinn/areas', { state: {} }, who.Maria.token)).json, area = areas.areas.find(a => a.data && Array.isArray(a.data.members));
    area.data.members.find(m => m.name === 'Bia').birthday = (new Date().getFullYear() - 10) + '-01-01'; area.data.members.find(m => m.name === 'Bia').role = 'Kind';
    ok((await s.call('POST', '/api/pinn/areas/save', { area: area.name, expectedUpdated: area.updated, data: area.data }, who.Maria.token)).status === 200, 'família: Maria, Rui e a Bia, que é criança');
    const load = async (w, h, u) => {
      const p = await b.page({ width: w, height: h, scale: 2 });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify(who[u]))})` });
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(2500);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());setView('tasks');0"); await pause(500); return p;
    };
    const shot = async (p, name) => { if (process.env.COMPARTIR_FOTOS) { await pause(500); await p.shot(path.join(process.env.COMPARTIR_FOTOS, name + '.png')); } };
    const m = await load(390, 844, 'Maria');
    const row = t => `[...document.querySelectorAll('.task-row')].find(e=>e.querySelector('.task-title').textContent===${JSON.stringify(t)})`;

    ok(await m.eval("!document.querySelector('#emptyTasks').classList.contains('hidden')"), 'sem tarefas: diz que ainda não há');
    // new task: only the essentials in sight
    await m.eval("document.getElementById('openTaskModalBtn').click();0"); await pause(400);
    const seen = await m.eval("[...document.querySelectorAll('#taskModal :is(input,textarea):not([type=checkbox])')].filter(e=>e.checkVisibility()).map(e=>e.id).join()");
    ok(seen === 'taskTitleInput,taskDueDate', 'nova tarefa pede só o nome, para quem e para quando', seen);
    ok(await m.eval("!document.getElementById('taskMore').open"), 'o resto está fechado em Mais opções'); await shot(m, 'tarefas-nova');
    await m.eval("(()=>{document.getElementById('taskTitleInput').value='Cortar a relva';[...document.querySelectorAll('#taskAssigneeList label')].find(l=>l.textContent.includes('Eu')).querySelector('input').click();document.getElementById('taskMore').open=true;document.getElementById('taskNotesInput').value='Junto ao muro';document.getElementById('saveTask').click()})()");
    ok(await m.until(`!!(${row('Cortar a relva')})`, 5000), 'a tarefa aparece na lista');
    await m.eval(`(async()=>{const id=n=>members.find(x=>x.name===n).id,d=n=>{const x=new Date();x.setDate(x.getDate()+n);return isoDate(x)};
      for(const [t,due,w] of [['Pagar a renda',-1,[id('Rui')]],['Levar o lixo',0,[TASK_ALL]],['Regar as plantas da varanda e do quintal da avó',2,[id('Bia')]],['Mudar a lâmpada',5,[]],['Dar de comer ao gato',0,[id('Rui')]]]) queueTaskSave({id:newRecordId(),title:t,notes:buildAssignedNotes('',w),dueDate:d(due),fromTime:'',toTime:'',remindAt:''},true);
      rebuildTaskRecords();renderTasks();await flushOutbox();})()`);
    const groups = "[...document.querySelectorAll('.task-group')].map(e=>e.textContent).join()";
    ok(await m.eval(groups) === 'Atrasadas,Hoje,Depois', 'grupos Atrasadas, Hoje e Depois', await m.eval(groups));
    const r = await load(300, 400, 'Rui');
    ok(await r.until(`!!(${row('Pagar a renda')})`, 8000), 'o Rui vê as tarefas no telemóvel dele');
    // every task: both buttons in sight, labelled, big enough, inside the screen
    const buttons = `(()=>{const bad=[];document.querySelectorAll('.task-row').forEach(e=>['edit-task','task-toggle-done'].forEach(c=>{const x=e.querySelector('.'+c),q=x.getBoundingClientRect();if(!x.checkVisibility()||q.width<44||q.height<44||q.left<0||q.right>innerWidth)bad.push(c+Math.round(q.width)+'x'+Math.round(q.height))}));const f=document.querySelector('.edit-task'),b=document.getElementById('openTaskModalBtn').getBoundingClientRect();return {bad,t:f.getAttribute('aria-label').split(':')[0]+(document.querySelector('.del-task')?',Eliminar':''),fab:b.right<=innerWidth&&b.bottom<=innerHeight,wide:document.documentElement.scrollWidth>innerWidth}})()`;
    for (const [p, w] of [[m, '390x844'], [r, '300x400']]) { const x = await p.eval(buttons); ok(!x.bad.length && x.t === 'Editar' && x.fab && !x.wide, 'só Editar à vista em cada tarefa, com 44 de altura, sem sair do ecrã (' + w + ')', x); }
    // at the end of the list the last task is not under "+ Tarefa"
    ok(await r.eval("(()=>{const l=document.querySelector('#taskSection .task-scroll');l.scrollTop=1e6;return [...document.querySelectorAll('.edit-task')].pop().getBoundingClientRect().bottom<=innerHeight&&document.getElementById('openTaskModalBtn').getBoundingClientRect().bottom<=l.getBoundingClientRect().top+1})()"), 'o botão + Tarefa está em cima e nada tapa a última tarefa'); await r.eval("document.querySelector('.task-scroll').scrollTop=0;0");
    await shot(m, 'tarefas-lista'); await shot(r, 'tarefas-pequeno');
    // edit
    await m.eval(`(${row('Cortar a relva')}).querySelector('.edit-task').click();0`); await pause(300);
    ok(await m.eval("document.getElementById('taskMore').open&&document.getElementById('taskNotesInput').value==='Junto ao muro'"), 'ao editar, Mais opções abre quando há lá alguma coisa guardada');
    await m.eval("document.getElementById('cancelTask').click();0");
    // filter
    await m.eval("document.getElementById('taskFilterBtn').click();0"); ok(await m.eval("document.getElementById('memberChipsTasks').checkVisibility()"), 'Filtrar mostra as pessoas');
    await m.eval("[...document.querySelectorAll('#memberChipsTasks button')].find(e=>e.textContent.includes('Rui')).click();0"); await pause(300);
    const titles = await m.eval("[...document.querySelectorAll('.task-title')].map(e=>e.textContent).join()");
    ok(titles.includes('Pagar a renda') && titles.includes('Levar o lixo') && !titles.includes('Cortar') && !titles.includes('Regar'), 'só as tarefas do Rui e as de todos', titles); await shot(m, 'tarefas-filtro');
    await m.eval("document.getElementById('taskFilterBtn').click();0"); ok((await m.eval("document.querySelectorAll('.task-row').length")) === 6, 'fechar o filtro volta a mostrar todas');
    // delete asks first
    await m.eval(`window.__q='';window.confirm=t=>{window.__q=t;return false};(${row('Mudar a lâmpada')}).querySelector('.edit-task').click();document.getElementById('taskDeleteBtn').click();0`); await pause(300);
    ok((await m.eval('__q')).includes('Mudar a lâmpada') && await m.eval(`!!(${row('Mudar a lâmpada')})`), 'Eliminar pergunta primeiro; ao dizer não, a tarefa fica');
    await m.eval(`window.confirm=()=>true;document.getElementById('taskDeleteBtn').click();0`); ok(await m.until(`!(${row('Mudar a lâmpada')})`, 3000), 'ao dizer sim, desaparece');
    // Casa stays reachable
    await m.eval("document.querySelector('#taskKindTabsMain [data-task-kind=household]').click();0"); ok(await m.eval("currentView==='household'"), 'a página Casa continua a um toque'); await m.eval("setView('tasks');0");

    // notifications with the app closed: a registered phone for each (address put in by the superuser, the app only takes https)
    const su = await s.superuser(), at = u => `http://127.0.0.1:${port + 1000}/${u}`;
    for (const u of Object.keys(who)) await s.call('POST', '/api/pinn/push/subscription', { endpoint: 'https://push.invalid/' + u, device: 'Teste' }, who[u].token);
    for (const x of (await s.call('GET', '/api/collections/push_subscriptions/records', undefined, su)).json.items) await s.call('PATCH', '/api/collections/push_subscriptions/records/' + x.id, { endpoint: at(x.endpoint.split('/').pop()) }, su);
    const take = async u => { const x = (await s.call('POST', '/api/pinn/push/fetch', { endpoint: at(u) })).json; return x && x.notification; };
    const tick = async (p, t) => { wakes.length = 0; if (!await p.until(`!!(${row(t)})`, 5000)) console.log('        ', await p.eval("JSON.stringify([currentView,isMobile(),taskRecordsLoaded,taskRecords.length,document.getElementById('taskList').innerText.slice(0,300),[...activeMemberFilter]])")); await p.eval(`(${row(t)}).querySelector('.task-toggle-done').click();0`); await pause(500); };
    // sent 10 seconds after the tick; one more second shows that no second message follows
    const arrived = async () => { for (let i = 0; i < 140 && !wakes.length; i++) await pause(100); await pause(1000); };
    const undo = p => p.eval("document.querySelector('#undoToast button').click();0");
    await tick(m, 'Cortar a relva'); ok(await m.eval(`!(${row('Cortar a relva')})&&/“Cortar a relva” eliminada/.test(document.getElementById('undoToast').innerText)`), 'Feita: a tarefa sai logo da lista e há Anular', await m.eval("document.getElementById('undoToast').innerText")); await shot(m, 'tarefas-feita');
    await undo(m); ok(await m.until(`!!(${row('Cortar a relva')})`, 3000), 'Anular: a tarefa volta'); await pause(17000);
    ok(!wakes.length && await m.eval(`!!(${row('Cortar a relva')})`), 'anular logo a seguir: ninguém é avisado e a tarefa não é eliminada', wakes);
    await tick(m, 'Cortar a relva'); await arrived();
    const list = async () => ((await s.call('GET', '/api/collections/tasks/records?perPage=200', undefined, su)).json.items || []).map(x => x.title);
    const note = await take('Rui');
    ok(note && note.title === 'Maria concluiu uma tarefa ✅' && note.text === 'Cortar a relva', 'o Rui recebe: Maria concluiu uma tarefa, Cortar a relva', note);
    ok(wakes.join() === '/Rui', 'uma vez só; a Maria não se avisa a si própria e a criança só é avisada das tarefas dela', wakes);
    const bell = (await s.call('GET', '/api/collections/notices/records?perPage=200', undefined, su)).json.items || [];
    ok(bell.some(x => x.kind === 'task-done') && !bell.some(x => String(x.target).startsWith('task-done-')), 'no sino aparece uma vez só', bell.map(x => x.kind + ':' + x.target));
    await tick(r, 'Dar de comer ao gato'); await arrived();
    ok(wakes.join() === '/Maria' && ((await take('Maria')) || {}).text === 'Dar de comer ao gato', 'quando é o Rui a concluir, avisa a Maria', wakes);
    await s.call('POST', '/api/pinn/push/settings', { settings: { taskDone: false } }, who.Rui.token);
    await tick(m, 'Regar as plantas da varanda e do quintal da avó'); await arrived();
    ok(wakes.filter(u => u === '/Rui').length === 1 && !wakes.includes('/Maria'), 'a tarefa de uma criança dá um só aviso', wakes);
    await tick(m, 'Pagar a renda'); await pause(13000); ok(!wakes.length, 'quem desligar o aviso nas Definições não o recebe', wakes);
    await pause(5500); const left = await list(); ok(left.join() === 'Levar o lixo', 'as feitas foram eliminadas de vez no servidor, também as do Rui', left);
    ok(!/Conclu/.test(await m.eval(groups)) && await m.eval("document.querySelectorAll('.task-row').length") === 1, 'não há grupo de concluídas'); await shot(m, 'tarefas-fim');
    if (process.env.COMPARTIR_FOTOS) { await m.eval("document.documentElement.classList.add('dark');0"); await shot(m, 'tarefas-escuro'); }
    // priority and colour: on their own, and a change of the title keeps them
    await m.eval(`(${row('Levar o lixo')}).querySelector('.edit-task').click();0`); await pause(200);
    ok(await m.eval("[...taskPriority.options].map(o=>o.textContent).join()") === 'Sem prioridade,Baixa,Média,Alta' && await m.eval("taskPriority.value") === '', 'prioridade: quatro escolhas; uma tarefa antiga fica Sem prioridade');
    ok(await m.eval("document.querySelectorAll('#taskColor .pastel').length===5&&!document.querySelector('#taskModal [type=color]')"), 'cinco cores e nenhum seletor livre');
    const order = await m.eval("[...document.querySelectorAll('.task-title')].map(e=>e.textContent).join()");
    await m.eval("(()=>{taskMore.open=true;taskPriority.value='high';document.querySelector('#taskColor [data-pastel=\"#FFF2CC\"]').click();saveTask.click()})();0"); await pause(900);
    const look = async p => p.eval(`(e=>e?[getComputedStyle(e.querySelector('.task-card')||e).backgroundColor,/Alta/.test(e.textContent+[...e.querySelectorAll('[aria-label]')].map(x=>x.ariaLabel).join())]:0)(${row('Levar o lixo')})`);
    const yellow = x => x && JSON.stringify(x).includes('255, 242, 204') && x[1];
    ok(yellow(await look(m)), 'a tarefa fica amarela e diz Alta', await look(m));
    ok(await m.eval("[...document.querySelectorAll('.task-title')].map(e=>e.textContent).join()") === order, 'a prioridade não muda a ordem');
    await m.eval(`(${row('Levar o lixo')}).querySelector('.edit-task').click();taskTitleInput.value='Levar o lixo';taskNotesInput.value='Azul';saveTask.click();0`); await pause(900);
    ok(yellow(await look(m)), 'mudar só outra coisa mantém a cor e a prioridade', await look(m));
    await r.eval('loadTaskRecords();0');
    ok(await r.until(`(e=>e&&/255, 242, 204/.test(getComputedStyle(e.querySelector('.task-card')||e).backgroundColor))(${row('Levar o lixo')})`, 9000), 'o Rui vê a mesma cor no telemóvel dele', await look(r));
    // ticked and the app closed right away: deleted at the next start. Tasks that were done before 2.7 stay stored, just out of sight
    await s.call('POST', '/api/pinn/tasks/save', { id: 'antigaconcluida', new: true, title: 'Antiga', dueDate: '2026-01-01' }, who.Maria.token); await s.call('POST', '/api/pinn/tasks/done', { id: 'antigaconcluida', done: true }, who.Maria.token);
    await tick(m, 'Levar o lixo'); await pause(1500); await m.send('Page.navigate', { url: s.base + '/icon-192.png' }); await s.restart(); await pause(15000);
    await m.send('Page.navigate', { url: s.base + '/' }); await m.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(3000); await m.eval("setView('tasks');0"); await pause(500);
    const end = ((await s.call('GET', '/api/collections/tasks/records?perPage=200', undefined, await s.superuser())).json.items || []).map(x => x.title);
    ok(end.join() === 'Antiga' && await m.eval("!document.querySelector('.task-row')"), 'fechar a app não deixa nada por eliminar; as concluídas antigas ficam guardadas e escondidas', end);
    const errors = [...m.errors, ...r.errors]; ok(!errors.length, 'sem erros na consola', errors);
  } finally { await b.close(); await s.stop(); service.close(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
