// Compartir - the calendar per person: Daniel | Pai | Todos in every view, appointments at the same time side by side, colours, for whom.
// node compartir/testes/calendario.js <pocketbase>       Only invented data. COMPARTIR_FOTO=<path> keeps pictures.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const READY = "typeof ntStarted !== 'undefined' && ntStarted === true", pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 700))); };
const T = ['Dentista Daniel', 'Cardiologia Pai', 'Almoço de todos', 'Sem pessoa'], D = new Date(), DAY = [D.getFullYear(), D.getMonth() + 1, D.getDate()].map(x => String(x).padStart(2, '0')).join('-');
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8146)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Daniel', adminPassword: 'senha-teste-1' }, main.token);
    const l = await s.login('Exemplo', 'Daniel', 'senha-teste-1'), a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, l.token)).json;
    await s.call('POST', '/api/pinn/users/create', { username: 'Joaquim', password: 'senha-membro-1', role: 'member' }, a.token);
    const areas = (await s.call('POST', '/api/pinn/areas', { state: {} }, a.token)).json, area = areas.areas.find(x => x.data && Array.isArray(x.data.members));
    const [md, mp] = ['Daniel', 'Joaquim'].map(x => area.data.members.find(m => m.name === x));
    Object.assign(md, { name: 'Daniel Exemplo', color: '#2F4B41' }); Object.assign(mp, { name: 'Joaquim Exemplo', role: 'Pai', color: '#B9842E' });   // as in the real app: long names, "Pai" is the role
    await s.call('POST', '/api/pinn/areas/save', { area: area.name, expectedUpdated: area.updated, data: area.data }, a.token);
    const own = (await s.call('GET', '/api/pinn/calendar/own', undefined, a.token)).json, cal = (own.calendars || own.list)[0];
    for (const [title, time, notes, on = DAY] of [['Consulta do Pai', '09:00', 'Atribuído: Joaquim Exemplo', DAY.slice(0, 4) + '-06-15'], [T[0], '10:00', 'Atribuído: Daniel Exemplo'], [T[1], '10:00', 'Atribuído: Joaquim Exemplo'], [T[2], '13:00', 'Atribuído: Daniel Exemplo, Joaquim Exemplo'], [T[3], '10:30', '']])
      if ((await s.call('POST', '/api/create-calendar-event', { title, notes, calendarName: 'pinn:' + cal.id, startDate: on, endDate: on, startTime: time, endTime: time.replace(/^\d+/, h => +h + 1) }, a.token)).status !== 200) throw new Error('evento');
    const load = async (cfg) => {
      const p = await b.page(cfg);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))})` });
      await p.send('Page.navigate', { url: s.base + '/' }); if (!await p.until(READY, 40000)) throw new Error('a app não abriu'); await pause(2500);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());setView('calendar');0"); await p.until('events.length>=5', 10000); return p;
    };
    const press = (p, name) => p.eval(`[...document.querySelectorAll('#calWho button')].find(x=>x.textContent===${JSON.stringify(name)}).click();0`);
    const shown = p => p.eval(`(()=>{const t=calendarBody.innerText+[...calendarBody.querySelectorAll('.cal-ev-txt')].map(e=>e.textContent);return ${JSON.stringify(T)}.map(x=>t.includes(x)?1:0).join('')})()`);
    await Promise.all([['telemóvel', { width: 390, height: 844 }], ['ecrã 300x400', { width: 300, height: 400 }], ['computador', { width: 1280, height: 800, mobile: false }]].map(async ([name, cfg]) => {
      const p = await load(cfg), t = x => name + ': ' + x;
      ok(await p.eval("[...document.querySelectorAll('#calWho button')].map(e=>e.textContent).join('|')") === 'Daniel|Pai|Todos', t('três botões: Daniel, Pai e Todos'), await p.eval('calWho.innerText'));
      ok(await p.eval("[...calWho.children].every(e=>{const r=e.getBoundingClientRect();return r.right<=innerWidth&&r.height>=44})&&calWho.scrollWidth<=calWho.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth"), t('os botões cabem'));
      for (const mode of ['day', 'week', 'month']) for (const kind of ['timeline', 'list', 'rows', 'split']) {
        await p.eval(`calendarMode='${mode}';dayViewDisplayMode='${kind}';renderCalendar();0`); const got = {};
        for (const who of ['Daniel', 'Pai', 'Todos']) { await press(p, who); await pause(60); got[who] = await shown(p); }
        // the cell of a month shows three titles and "+1"
        const all = mode === 'month' && (kind === 'timeline' || kind === 'list') ? ['1110', '1101', '1011', '0111'] : ['1111'];
        ok(got.Daniel === '1011' && got.Pai === '0111' && all.includes(got.Todos), t(`${mode}/${kind}: cada botão mostra só os certos`), got);
        ok(!await p.eval("calendarBody.querySelector('.opacity-30,.is-dim')"), t(`${mode}/${kind}: nada esbatido`));
      }
      // year: a day of the other person only has no dot
      const dot = () => p.eval(`(()=>{const e=[...document.querySelectorAll('.year-day[data-day="${DAY.slice(0, 4)}-06-15"]')].find(x=>x.className.includes('70'));return !!e.querySelector('span')})()`);
      await p.eval(`calendarMode='year';0`);
      await press(p, 'Pai'); const y1 = await dot(); await press(p, 'Daniel'); const y2 = await dot(); await press(p, 'Todos'); const y3 = await dot(); ok(y1 && !y2 && y3, t('ano: o ponto segue o botão'), [y1, y2, y3, await p.eval("[calPerson,events.length,calWho.innerText]")]);
      // side by side
      for (const kind of cfg.width > 1000 ? ['day', 'week'] : ['day']) for (const dark of [false, true]) {
        await p.eval(`document.documentElement.classList.toggle('dark',${dark});calendarMode='${kind}';dayViewDisplayMode='timeline';renderCalendar();0`); await press(p, 'Todos'); await pause(300);
        const g = await p.eval(`(()=>{const L=[...calendarBody.querySelectorAll('.cal-ev-txt')].map(e=>({t:e.textContent,r:e.parentNode.getBoundingClientRect(),x:e.getBoundingClientRect(),c:getComputedStyle(e.parentNode).backgroundColor,w:e.scrollWidth-e.clientWidth}));
          const hit=[];L.forEach((a,i)=>L.slice(i+1).forEach(b=>{if(a.r.left<b.r.right-1&&b.r.left<a.r.right-1&&a.r.top<b.r.bottom-1&&b.r.top<a.r.bottom-1)hit.push(a.t+' / '+b.t)}));
          const two=L.filter(e=>/Dentista|Cardio/.test(e.t));return {n:L.length,hit,same:Math.abs(two[0].r.top-two[1].r.top)<1.5,read:two.every(e=>e.w<=1&&e.x.bottom<=e.r.bottom+1),h:two.map(e=>[e.r.height,e.x.height]),colors:new Set(two.map(e=>e.c)).size}})()`);
        ok(g.n === 4 && !g.hit.length && g.same, t(`${kind}${dark ? ' escuro' : ''}: à mesma hora ficam lado a lado, nada por cima de nada`), g);
        ok(g.read, t(`${kind}${dark ? ' escuro' : ''}: em Todos leem-se os dois`), g);
        ok(await p.eval("(()=>{const e=[...calendarBody.querySelectorAll('.cal-ev-txt')].find(x=>/Cardio/.test(x.textContent));e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return e.parentNode.contains(document.elementFromPoint(r.left+5,r.top+5))})()"), t(`${kind}: chega-se ao evento, nada o tapa`));
        ok(g.colors === 2, t('cada pessoa tem a sua cor'), g);
        if (process.env.COMPARTIR_FOTO) await p.shot(`${process.env.COMPARTIR_FOTO}-cal-${kind}-${cfg.width}${dark ? '-escuro' : ''}.png`);
      }
      await p.eval("document.documentElement.classList.remove('dark');0");
      // new: for the person of the button, can be changed
      await press(p, 'Pai'); await p.eval("calendarMode='day';renderCalendar();openAddEventModalBtn.click();0"); await pause(300);
      const on = () => p.eval("[...document.querySelectorAll('#eventAssigneeChips [aria-pressed=true]')].map(e=>e.textContent).join()"), chip = x => p.eval(`[...document.querySelectorAll('#eventAssigneeChips button')].find(e=>e.textContent==='${x}').click();0`);
      const first = await on(); if (process.env.COMPARTIR_FOTO) await p.shot(`${process.env.COMPARTIR_FOTO}-cal-novo-${cfg.width}.png`);
      await chip('Todos'); const all = await on(); await chip('Daniel'); ok(first === 'Pai' && all === 'Todos' && await on() === 'Daniel', t('novo: já vem para o Pai, e escolhe-se outra pessoa ou todos'), [first, all, await on()]);
      await p.eval("addEventModal.classList.add('hidden');0");
      // by voice with the button chosen
      if (name === 'telemóvel') {
        await p.eval("vz={page:'calendar',heard:'',items:[]};vzRead('dentista amanhã às 15 horas');0"); await pause(300);
        ok(/Pai/.test(await p.eval('vzModal.innerText')), 'ditar com Pai escolhido: fica para o Pai', await p.eval('vzModal.innerText'));
        await p.eval("document.querySelector('#vzModal [data-vz=save]').click();0"); await p.until("events.some(e=>e.title==='Dentista'&&e.pinnHref&&!String(e.pinnHref).startsWith(OFFLINE_EVENT_PREFIX))", 10000);
        ok(await p.eval("(e=>!!e&&getAssignedMembersForEvent(e).map(memberShortName).join()==='Pai')(events.find(e=>e.title==='Dentista'))"), 'e é guardado para o Pai', await p.eval("events.filter(e=>e.title==='Dentista')"));
        await press(p, 'Daniel'); await p.eval("dayOffset=1;renderCalendar();0"); ok(!await p.eval("calendarBody.innerText.includes('Dentista')"), 'com Daniel escolhido esse não aparece');
        await p.eval("setView('tasks');0"); ok(await p.eval('activeMemberFilter.size') === 0, 'o botão do calendário não filtra as Tarefas');
      }
      ok(!p.errors.length, t('sem erros de programa'), p.errors);
    }));
  } finally { await b.close(); await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
