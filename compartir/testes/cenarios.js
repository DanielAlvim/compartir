// Compartir - everyday scenarios and things that go wrong, on a real server with invented data.
// node compartir/testes/cenarios.js <pocketbase program>
'use strict';
const { start } = require('./servidor');
let bad = 0, n = 0;
const ok = (c, t, x) => { n++; if (!c) { bad++; console.log('  FALHOU: ' + t + (x ? ' -> ' + String(x).slice(0, 300) : '')); } };
const id15 = () => Array.from({ length: 15 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8099)), P = (u, b, t, h) => s.call('POST', u, b, t, h), G = (u, t) => s.call('GET', u, undefined, t);
  const today = new Date().toISOString().slice(0, 10);
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await P('/api/pinn/families/create', { name: 'Exemplo', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    let r = await P('/api/pinn/families/create', { name: 'exemplo', adminName: 'X', adminPassword: 'senha-teste-1' }, main.token); ok(r.status === 400, 'nome de família repetido é recusado', r.text);
    r = await P('/api/pinn/families/create', { name: 'Curta', adminName: 'X', adminPassword: '123' }, main.token); ok(r.status === 400, 'palavra-passe curta é recusada', r.text);
    const m = await s.login('Exemplo', 'Maria', 'senha-teste-1'), t = m.token;
    // --- sign-in
    r = await P('/api/pinn/login', { family: 'Exemplo', username: 'Maria', password: 'errada' }); ok(r.status === 400, 'palavra-passe errada', r.text);
    const same = [await P('/api/pinn/login', { family: 'Exemplo', username: 'NaoExiste', password: 'x' })]; ok(same[0].json.error === r.json.error, 'a mensagem não revela se o perfil existe', same[0].text);
    ok((await G('/api/pinn/tasks', t + 'x')).status === 401, 'sessão inválida é recusada');
    await P('/api/pinn/users/create', { username: 'Rui', password: 'senha-rui-1', role: 'member' }, t);
    const rui = await s.login('Exemplo', 'Rui', 'senha-rui-1');
    ok((await P('/api/pinn/users/set-role', { id: rui.user.id, role: 'admin' }, rui.token)).status === 403, 'um membro não se torna administrador');
    ok((await P('/api/pinn/users/set-role', { id: m.user.id, role: 'member' }, t)).status === 400, 'o último administrador não se despromove');
    // --- tasks: sent twice (double tap, lost answer), finished, deleted
    const id = id15(), task = { id, new: true, title: 'Comprar pão', dueDate: today };
    const twice = await Promise.all([P('/api/pinn/tasks/save', task, t), P('/api/pinn/tasks/save', task, t)]); await P('/api/pinn/tasks/save', task, t);
    let list = (await G('/api/pinn/tasks', t)).json.tasks; ok(list.filter(x => x.id === id).length === 1, 'a mesma tarefa enviada três vezes fica uma só', twice.map(x => x.text));
    ok((await G('/api/pinn/tasks', rui.token)).json.tasks.some(x => x.id === id), 'o outro membro vê a tarefa');
    r = await P('/api/pinn/tasks/done', { id, done: true }, rui.token); ok(r.json && !r.json.error, 'concluir tarefa', r.text);
    r = await P('/api/pinn/tasks/delete', { id }, t); ok(r.json && !r.json.error, 'apagar tarefa', r.text);
    r = await P('/api/pinn/tasks/delete', { id }, t); ok(r.status < 500, 'apagar duas vezes não dá erro do servidor', r.text);
    // --- shopping, meals, notes: two phones change the same area at the same time
    const areas = (await P('/api/pinn/areas', {}, t)).json.areas; ok(Array.isArray(areas) && areas.length > 8, 'as áreas da família carregam');
    for (const [area, a, b] of [['shopping', { shoppingItems: [{ id: 'a', name: 'Leite' }] }, { shoppingItems: [{ id: 'b', name: 'Ovos' }] }], ['meal_plan', { mealPlan: { [today]: { lunch: 'Sopa' } } }, { mealPlan: { [today]: { dinner: 'Arroz' } } }], ['lists', { familyLists: [{ id: 'n1', title: 'Notas' }] }, { familyLists: [{ id: 'n2', title: 'Outra' }] }]]) {
      const was = (areas.find(x => x.name === area) || {}).updated || '';
      const two = await Promise.all([P('/api/pinn/areas/save', { area, expectedUpdated: was, data: a }, t), P('/api/pinn/areas/save', { area, expectedUpdated: was, data: b }, rui.token)]);
      const st = two.map(x => x.status).sort().join();
      ok(st === '200,409', area + ': a segunda alteração simultânea é avisada em vez de apagar a primeira', st + ' ' + two.map(x => x.text.slice(0, 90)));
      const lost = two.find(x => x.status === 409); ok(lost && lost.json.data, area + ': com o conflito vem o estado atual');
    }
    // --- calendar
    const cal = ((await G('/api/pinn/calendar/own', t)).json.calendars || [])[0], name = 'pinn:' + cal.id;
    r = await P('/api/create-calendar-event', { title: 'Consulta', calendarName: name, startDate: today, endDate: today, startTime: '10:00', endTime: '11:00', clientUid: 'pinn-teste-uid-1' }, t); ok(r.json && !r.json.error, 'criar evento', r.text);
    await P('/api/create-calendar-event', { title: 'Consulta', calendarName: name, startDate: today, endDate: today, startTime: '10:00', endTime: '11:00', clientUid: 'pinn-teste-uid-1' }, t);
    let ics = (await G('/api/pinn/calendar', t)).text; ok(ics.split('SUMMARY:Consulta').length === 2, 'o mesmo evento enviado duas vezes fica um só', ics.split('SUMMARY:Consulta').length - 1);
    r = await P('/api/create-calendar-event', { title: 'Todas as semanas', calendarName: name, startDate: today, endDate: today, recurrence: { freq: 'weekdays' }, clientUid: 'pinn-teste-uid-2' }, t); ok(r.json && !r.json.error, 'evento que se repete', r.text);
    r = await P('/api/create-calendar-event', { title: 'x' }, t); ok(r.status === 400, 'evento sem data é recusado', r.text);
    // --- money
    await P('/api/pinn/funds', { revision: {} }, t);
    const e = { id: id15(), amount: 12.5, date: today, category: 'other', title: 'Padaria' };
    await Promise.all([P('/api/pinn/finance/save', e, t), P('/api/pinn/finance/save', e, t)]);
    const exp = (await G('/api/pinn/finance', t)); ok((exp.text.match(/Padaria/g) || []).length === 1, 'a mesma despesa enviada duas vezes conta uma vez', exp.text);
    for (const amount of ['abc', null, 0, 1e9, 'NaN']) { r = await P('/api/pinn/finance/save', { ...e, id: id15(), amount }, t); ok(r.json && r.json.error, 'valor inválido recusado: ' + amount, r.text); }
    // --- private things
    r = await P('/api/pinn/wins/save', { text: 'x'.repeat(5000), date: today, category: '' }, t); ok(r.status < 500, 'texto muito comprido não parte o servidor', r.status);
    r = await P('/api/pinn/wins/save', { text: 'futuro', date: '2099-01-01', category: '' }, t); ok(r.status === 400, 'vitória no futuro é recusada', r.text);
    r = await P('/api/pinn/alarm/save', { time: '25:99', days: [1] }, t); ok(r.status === 400, 'hora impossível é recusada', r.text);
    r = await P('/api/pinn/library/save', { kind: 'video', data: { title: 'x', url: 'javascript:alert(1)' } }, t); ok(r.status === 400, 'endereço perigoso é recusado', r.text);
    // --- nothing, nonsense, wrong types: never an error of the server
    for (const u of ['/api/pinn/tasks/save', '/api/pinn/tasks/done', '/api/pinn/finance/save', '/api/pinn/areas/save', '/api/pinn/funds/save', '/api/pinn/calendar/own/save', '/api/pinn/health', '/api/pinn/wins/save', '/api/pinn/alarm/save', '/api/pinn/library/save', '/api/create-calendar-event', '/api/update-calendar-event', '/api/delete-calendar-event'])
      for (const b of [{}, { id: null, title: null, data: null }, { id: { a: 1 }, title: ['x'], data: 'texto', area: 5, amount: {} }, { title: '<img src=x onerror=alert(1)>'.repeat(200) }]) { r = await P(u, b, t); ok(r.status && r.status < 500, u + ' com dados sem sentido', r.status + ' ' + r.text); }
    // --- maps: open address, but not without limit
    let last = 0; for (let i = 0; i < 1995; i += 35) last = Math.max(last, ...(await Promise.all(Array.from({ length: 35 }, () => G('/api/pinn/map/tile/99/0/0')))).map(x => x.status)); ok(last === 429, 'o mapa sem sessão tem um limite por hora', last);
    // --- power cut right after saving
    const kept = id15(); r = await P('/api/pinn/tasks/save', { id: kept, new: true, title: 'Antes da falha', dueDate: today }, t);
    const half = Array.from({ length: 20 }, () => P('/api/pinn/tasks/save', { id: id15(), new: true, title: 'A meio', dueDate: today }, t));
    await s.crash(); await Promise.all(half);
    list = (await G('/api/pinn/tasks', t)).json.tasks; ok(list.some(x => x.id === kept), 'o que foi guardado sobrevive a uma falha brusca'); ok(list.every(x => x.title && x.dueDate), 'nenhuma tarefa ficou a meio');
    ok((await G('/api/pinn/finance', t)).text.includes('Padaria'), 'as despesas sobrevivem à falha');
    // --- leaving
    r = await P('/api/pinn/account/delete', { password: 'senha-teste-1' }, t); ok(r.status === 400, 'o único administrador tem de confirmar que apaga a família', r.text);
    r = await P('/api/pinn/account/delete', { password: 'senha-rui-1' }, rui.token); ok(r.json && r.json.success, 'um membro elimina a própria conta', r.text);
    ok((await G('/api/pinn/tasks', rui.token)).status === 401, 'depois disso a sessão deixa de servir'); ok((await G('/api/pinn/tasks', t)).status === 200, 'a família continua');
  } finally { await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas\nCENÁRIOS: ${bad ? 'FALHOU' : 'OK'}`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
