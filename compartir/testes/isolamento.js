// Compartir - can one family reach the data of another one? node compartir/testes/isolamento.js <pocketbase program>
// Two invented families. Family A gets marked data in every collection; then family B (admin), a guest of A and somebody without
// sign-in try everything: every record by its ID (read, change, delete) and every route of the app with the IDs of A.
// Fails if a mark of A shows up in an answer or if anything of A has changed afterwards.
'use strict';
const { start, routes } = require('./servidor');
const MARK = 'SEGREDOA';
let bad = 0, checks = 0;
const ok = (cond, text) => { checks++; if (!cond) { bad++; console.log('  FALHOU: ' + text); } };
const id15 = () => Array.from({ length: 15 }, () => 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 36)]).join('');
async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) await fn(list[i++]); })); }

(async () => {
  // the server cleans up files once a day, at minute 0, 10, 20 …: if that happened during the test, the clean-up asked for in part 5 would do nothing
  const left = 600 - (Date.now() / 1000) % 600; if (left < 150) await new Promise(r => setTimeout(r, (left + 2) * 1000));
  const s = await start(process.argv[2]);
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    const today = new Date().toISOString().slice(0, 10);
    const people = {};
    for (const F of ['A', 'B']) {
      const r = await s.call('POST', '/api/pinn/families/create', { name: 'Familia ' + F, adminName: 'Admin' + F, adminPassword: 'senha-teste-' + F }, main.token);
      ok(r.json && r.json.success, 'criar família ' + F + ': ' + r.text);
      const a = await s.login('Familia ' + F, 'Admin' + F, 'senha-teste-' + F);
      await s.call('POST', '/api/pinn/users/create', { username: 'Membro' + F, password: 'senha-membro-' + F, role: 'member' }, a.token);
      people[F] = { fam: r.json.id, admin: a, member: await s.login('Familia ' + F, 'Membro' + F, 'senha-membro-' + F) };
    }
    const A = people.A, B = people.B, t = A.admin.token;
    // --- data of family A through the real routes
    const must = async (what, url, body, tok) => { const r = await s.call('POST', url, body, tok || t); ok(r.status === 200 && r.json && !r.json.error, 'criar ' + what + ': ' + r.status + ' ' + r.text.slice(0, 160)); return r.json || {}; };
    await must('tarefa', '/api/pinn/tasks/save', { id: id15(), new: true, title: MARK + ' tarefa', dueDate: today });
    await s.call('POST', '/api/pinn/funds', { revision: {} }, t);   // the first visit creates the shared fund
    await must('despesa', '/api/pinn/finance/save', { id: id15(), amount: 12.5, date: today, category: 'other', title: MARK + ' despesa' });
    await must('vitória', '/api/pinn/wins/save', { text: MARK + ' vitoria', date: today, category: '' });
    const hab = id15(); await must('hábito', '/api/pinn/habits/save', { id: hab, new: true, member: A.admin.user.member, name: MARK, days: '1234567' }); await must('estrela', '/api/pinn/habits/star', { habit: hab, day: today, on: true });
    await must('alarme', '/api/pinn/alarm/save', { time: '07:00', days: [1], label: MARK });
    await must('biblioteca', '/api/pinn/library/save', { kind: 'prompt', private: false, data: { title: MARK, text: MARK } });
    const mine = (await s.call('GET', '/api/pinn/health', undefined, t)).json;
    ok(!!mine.me, 'a saúde conhece a própria pessoa: ' + JSON.stringify(mine).slice(0, 200));
    await must('saúde (fictícia)', '/api/pinn/health', { member: mine.me, data: { note: MARK } });
    const cals = (await s.call('GET', '/api/pinn/calendar/own', undefined, t)).json;
    const cal = ((cals && (cals.calendars || cals.list)) || [])[0];
    ok(!!cal, 'a família nova tem um calendário: ' + JSON.stringify(cals).slice(0, 200));
    if (cal) await must('compromisso', '/api/create-calendar-event', { title: MARK + ' consulta', calendarName: 'pinn:' + cal.id, startDate: today, endDate: today, allDay: true });
    const doc = new FormData();
    for (const [k, v] of Object.entries({ family: A.fam, created_by: A.admin.user.id, title: MARK, category: 'other', size: '4' })) doc.append(k, v);
    const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\n% ' + MARK + '\n%%EOF';
    doc.append('files', new Blob([pdf], { type: 'application/pdf' }), 'ficticio.pdf');
    const d = await s.call('POST', '/api/collections/documents/records', doc, t);
    ok(d.status === 200, 'criar documento: ' + d.status + ' ' + d.text.slice(0, 200));

    // --- everything else: marked records straight into the database
    const su = await s.superuser();
    const cols = (await s.call('GET', '/api/collections?perPage=200', undefined, su)).json.items.filter(c => c.type !== 'view' && !c.name.startsWith('_'));
    let seeded = 0;
    for (const c of cols) {
      const fam = c.fields.find(f => f.name === 'family');
      if (!fam || c.name === 'profiles' || c.name === 'public_recipes') continue;   // public recipes are shared with everybody on purpose
      const have = (await s.call('GET', `/api/collections/${c.name}/records?perPage=1&filter=${encodeURIComponent(`family='${A.fam}'`)}`, undefined, su)).json;
      if (have && have.totalItems) continue;
      const rec = {};
      for (const f of c.fields) {
        if (f.system || f.type === 'autodate' || f.type === 'file') continue;
        if (f.name === 'family') rec.family = A.fam;
        else if (f.type === 'relation') rec[f.name] = A.admin.user.id;
        else if (['owner', 'profile', 'sender', 'created_by'].includes(f.name)) rec[f.name] = A.admin.user.id;
        else if (f.type === 'text' || f.type === 'editor') rec[f.name] = f.pattern ? '' : MARK;
        else if (f.type === 'json') rec[f.name] = { note: MARK };
        else if (f.type === 'number') rec[f.name] = 1;
        else if (f.type === 'date') rec[f.name] = today + ' 12:00:00.000Z';
        else if (f.type === 'select') rec[f.name] = f.values[0];
      }
      if ((await s.call('POST', `/api/collections/${c.name}/records`, rec, su)).status === 200) seeded++;
      else console.log('  (sem dados de teste em ' + c.name + ')');
    }
    await s.call('POST', '/api/crons/pinnShifts', {}, su);   // the schedule tidies the invented shift plan now, not in the middle of the test
    await new Promise(r => setTimeout(r, 1000));
    // state of family A as the database sees it; times that a visit may move are left out
    const snapshot = async () => {
      const out = {};
      for (const c of cols) {
        const by = c.name === 'families' ? `id='${A.fam}'` : c.fields.some(f => f.name === 'family') ? `family='${A.fam}'` : '';
        if (!by) continue;
        const r = (await s.call('GET', `/api/collections/${c.name}/records?perPage=500&filter=${encodeURIComponent(by)}`, undefined, su)).json;
        for (const x of (r && r.items) || []) { const y = { ...x }; delete y.updated; delete y.last_seen; out[c.name + '/' + x.id] = JSON.stringify(y); }
      }
      return out;
    };
    const before = await snapshot(), keys = Object.keys(before);
    console.log(`Família A: ${keys.length} registos em ${new Set(keys.map(k => k.split('/')[0])).size} coleções (${seeded} preenchidas diretamente)`);

    const guestName = 'VisitaA';
    await s.call('POST', '/api/pinn/users/create-guest', { username: guestName }, t);
    const intruders = [['família B (admin)', B.admin.token], ['família B (membro)', B.member.token], ['sem sessão', '']];
    // --- 1) every record by its ID
    for (const [who, tok] of intruders) {
      await pool(keys, 8, async (k) => {
        const [c, id] = k.split('/'), url = `/api/collections/${c}/records`;
        const r = await s.call('GET', `${url}/${id}`, undefined, tok);
        ok(r.status !== 200, `${who} lê ${k}`);
        ok((await s.call('PATCH', `${url}/${id}`, { family: B.fam, title: 'x' }, tok)).status !== 200, `${who} altera ${k}`);
        ok(((await s.call('DELETE', `${url}/${id}`, undefined, tok)).status + '')[0] !== '2', `${who} apaga ${k}`);
      });
      for (const c of cols) {
        const r = await s.call('GET', `/api/collections/${c.name}/records?perPage=500`, undefined, tok);
        ok(!r.text.includes(MARK) && !r.text.includes(A.fam), `${who} vê a família A na lista ${c.name}`);
        if (c.fields.some(f => f.name === 'family')) ok((await s.call('POST', `/api/collections/${c.name}/records`, { family: A.fam, title: 'x', username: 'intruso', password: 'intruso-123', passwordConfirm: 'intruso-123' }, tok)).status !== 200, `${who} cria em ${c.name} da família A`);
      }
    }
    if (d.json && d.json.files) {
      const own = (await s.call('POST', '/api/files/token', {}, t)).json.token, other = (await s.call('POST', '/api/files/token', {}, B.admin.token)).json.token;
      const f = `/api/files/documents/${d.json.id}/${d.json.files[0]}`;
      ok((await s.call('GET', f + '?token=' + own)).text.includes(MARK), 'o dono abre o próprio documento');
      ok(!(await s.call('GET', f + '?token=' + other)).text.includes(MARK), 'a família B abre o documento de A');
      ok(!(await s.call('GET', f)).text.includes(MARK), 'sem sessão abre o documento de A');
    }
    // --- 2) every route with the IDs of family A (not: what ends the own session, restarts the server or asks other servers)
    const skip = /\/(login|password|passwort|account\/delete|restart|neustart|restore|wiederherstellen|update|aktualisieren|backup|sichern|logout|abmelden|logout-all|alle-abmelden|search|suche|refresh|caldav|apple|ai|ki|tile|kachel|quotes|kurse|test|weather|wetter|travel-weather|reisewetter|weather-day|wetter-tag|sync-calendar-now|barcode|address|adresse|holidays|ferien|osmand|file|datei|private|privat|auto)(\/|$)/;
    const all = routes(), tried = all.filter(([, p]) => !skip.test(p) || /funds|kassen|export|chat/.test(p));
    // one record of every collection; a former (German) address has the same handler as its new one and gets a sample
    const one = {}; keys.forEach(k => { const [c, id] = k.split('/'); one[c] = one[c] || id; });
    const ids = Object.values(one).concat(mine.me ? [mine.me] : []);
    const jobs = [];
    tried.forEach(([m, p, former]) => (former ? [ids[0], one.funds, one.tasks] : ids).forEach(id => jobs.push([m, p, id])));
    let n = 0, slow = 0;
    const leaks = new Set();
    const attack = async ([m, p, id], who, tok) => {
      const u = p.replace(/\{action\}/, 'delete').replace(/\{[^}]*\}/g, id), pinnCal = cal ? 'pinn:' + cal.id : 'x';
      const body = { id, family: A.fam, familyId: A.fam, member: mine.me, profile: A.admin.user.id, fund: id, room: 'familie', calendar: id, calendarName: pinnCal, href: pinnCal + '/' + id, uid: id, key: id, ids: [id], title: 'invasao', name: 'invasao', data: { note: 'invasao' }, done: true, password: 'invasao-123', role: 'admin', area: 'lists', minutes: 0, text: 'invasao', date: today, dueDate: today, amount: 1, time: '08:00', days: [1], kind: 'prompt' };
      const q = '?id=' + id + '&family=' + A.fam + '&member=' + mine.me + '&room=familie&collection=tasks&name=tasks&fund=' + id;
      const r = await s.call(m, u + (m === 'GET' ? q : ''), body, tok); n++;
      if (r.status === 0) slow++;
      if (r.text.includes(MARK) && !leaks.has(who + m + p)) { leaks.add(who + m + p); ok(false, `${who}: ${m} ${u} mostra dados da família A`); }
    };
    await pool(jobs, 24, j => attack(j, 'família B (admin)', B.admin.token));
    await pool(tried.map(([m, p]) => [m, p, A.fam]), 16, j => attack(j, 'sem sessão', ''));
    // --- 3) nothing of family A has moved
    const after = await snapshot();
    for (const k of keys) ok(after[k] === before[k], `${k} mudou depois das tentativas\n     antes:  ${String(before[k]).slice(0, 220)}\n     depois: ${String(after[k]).slice(0, 900)}`);
    const added = Object.keys(after).filter(k => !before[k] && !/^(profiles|error_log|notices|push_messages|sessions)\//.test(k));
    ok(!added.length, 'apareceram registos novos na família A: ' + added.join(', '));
    // --- 4) inside the family: private things stay private
    for (const u of ['/api/pinn/habits/list?week=' + today, '/api/pinn/wins/list', '/api/pinn/alarm/list', '/api/pinn/health', '/api/pinn/export/overview'])
      ok(!(await s.call('GET', u, undefined, A.member.token)).text.includes(MARK), 'outro membro da família vê o que é pessoal: ' + u);
    // --- 5) files that came back after a crash without their record go again, everything else stays
    if (d.json && d.json.id) {
      const fs = require('fs'), path = require('path'), base = path.join(s.dir, 'pb_data', 'storage', d.json.collectionId), old = new Date(Date.now() - 3 * 864e5);
      const lost = (id, days) => { fs.mkdirSync(path.join(base, id)); const f = path.join(base, id, 'x.pdf'); fs.writeFileSync(f, 'x'); if (days) fs.utimesSync(f, old, old); return () => fs.existsSync(f); };
      const orphan = lost('orfao0000000000', true), fresh = lost('orfao1111111111', false), real = path.join(base, d.json.id, d.json.files[0]);
      fs.utimesSync(real, old, old); fs.mkdirSync(path.join(base, '..', 'desconhecida')); 
      await s.call('POST', '/api/crons/pinnOrphans', {}, su); await new Promise(r => setTimeout(r, 1500));
      ok(!orphan(), 'ficheiro sem registo continua guardado'); ok(fresh(), 'um envio recente foi apagado'); ok(fs.existsSync(real), 'um documento existente foi apagado');
    }
    // --- 6) deleting the account removes the data
    for (let i = 0; i < 5; i++) await s.call('POST', '/api/pinn/account/delete', { password: 'errada-' + i }, A.member.token);
    ok((await s.call('POST', '/api/pinn/account/delete', { password: 'senha-membro-A' }, A.member.token)).status === 429, 'cinco palavras-passe erradas bloqueiam novas tentativas');
    const del = await s.call('POST', '/api/pinn/account/delete', { password: 'senha-teste-A', family: true }, t);
    ok(del.json && del.json.success, 'eliminar a conta e a família: ' + del.text);
    const rest = Object.keys(await snapshot());
    ok(!rest.length, 'ficaram dados depois de eliminar a família: ' + rest.join(', '));
    const fs = require('fs'), path = require('path');
    if (d.json && d.json.id) ok(!fs.readdirSync(path.join(s.dir, 'pb_data', 'storage'), { recursive: true }).some(x => String(x).includes(d.json.id)), 'o ficheiro do documento ficou no disco');
    const okB = await s.call('GET', '/api/pinn/tasks', undefined, B.admin.token);
    ok(okB.status === 200, 'a família B continua a funcionar: ' + okB.status);
    const panic = s.log().split('\n').filter(l => /panic|goroutine/i.test(l));
    ok(!panic.length, 'erros graves no servidor: ' + (panic.length ? s.log().slice(s.log().search(/PANIC|panic/) - 300).slice(0, 3500) : ''));
    console.log(`${all.length} rotas conhecidas, ${tried.length} atacadas, ${n} pedidos (${slow} sem resposta em 20 s); ${checks} verificações, ${bad} falhas`);
  } finally { await s.stop(); }
  console.log(bad ? 'ISOLAMENTO: FALHOU' : 'ISOLAMENTO: OK');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
