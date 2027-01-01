// Compartir - the five pastel colours: the same samples in events, tasks and settings, an event keeps its colour in every view and on another
// device, older colours stay until they are changed, and "Restaurar cores predefinidas" only touches the own theme.
// node compartir/testes/cores.js <pocketbase>       Only invented data. COMPARTIR_FOTO=<path> keeps pictures.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 700))); };
const HEX = '#DCEEFF,#DDF3E4,#E9DFFC,#FCE0E8,#FFF2CC';
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8172)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword), who = {};
    const account = async (u, pw) => { const l = await s.login('Exemplo', u, pw), j = (await s.call('POST', '/api/pinn/password', { oldPassword: pw, newPassword: pw + '-2' }, l.token)).json; who[u] = { token: j.token, record: j.record }; };
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Ana', adminPassword: 'senha-teste-1' }, main.token); await account('Ana', 'senha-teste-1');
    await s.call('POST', '/api/pinn/users/create', { username: 'Rui', password: 'senha-membro-1', role: 'member' }, who.Ana.token); await account('Rui', 'senha-membro-1');
    const own = (await s.call('GET', '/api/pinn/calendar/own', undefined, who.Ana.token)).json, cal = (own.calendars || own.list).find(c => c.shared) || (own.calendars || own.list)[0], day = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const make = (title, color) => s.call('POST', '/api/create-calendar-event', { title, calendarName: 'pinn:' + cal.id, startDate: day, endDate: day, startTime: '10:00', endTime: '11:00', ...(color ? { color } : {}) }, who.Ana.token);
    await make('Antigo'); await make('Amarelo', '#FFF2CC'); await make('Estranho', 'red;}');
    const load = async (u, cfg) => {
      const p = await b.page(cfg);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify(who[u]))});window.__asked=[];window.__yes=true;window.confirm=t=>{__asked.push(t);return __yes}` });
      await p.send('Page.navigate', { url: s.base + '/' }); if (!await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000)) throw new Error('a app não abriu'); await pause(2200);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());setView('calendar');0"); return p;
    };
    const p = await load('Ana', { width: 390, height: 844 }); await p.until("events.filter(e=>/Antigo|Amarelo|Estranho/.test(e.title)).length===3", 10000);
    ok(await p.eval("(f=>!f('Antigo').color&&f('Amarelo').color==='#FFF2CC'&&!f('Estranho').color)(t=>events.find(e=>e.title===t))"), 'sem cor fica a predefinida; uma cor inválida não entra', await p.eval("JSON.stringify(events.map(e=>[e.title,e.color]))"));
    const hex = sel => `[...document.querySelectorAll('${sel} .pastel')].map(e=>e.dataset.pastel).join()`;
    await p.eval("openAddEventModal();0"); await pause(300);
    ok(await p.eval(hex('#eventColor')) === HEX && await p.eval("!document.querySelector('#addEventModal [type=color]')&&[...document.querySelectorAll('#eventColor .pastel')].every(e=>/pastel/i.test(e.ariaLabel))"), 'evento: as cinco cores, com nome, e mais nenhuma', await p.eval(hex('#eventColor')));
    await p.eval("closeAddEventModal();0");
    // change through the form, every view
    await p.eval("openEditEventModal(events.find(e=>e.title==='Amarelo'));0"); await p.until("eventTitleInput.value==='Amarelo'", 8000); await pause(300);
    ok(await p.eval("document.querySelector('#eventColor [data-pastel=\"#FFF2CC\"]').getAttribute('aria-pressed')==='true'"), 'ao editar, a cor guardada vem escolhida');
    await p.eval("document.querySelector('#eventColor [data-pastel=\"#E9DFFC\"]').click();0"); ok(await p.eval("/233, 223, 252/.test(getComputedStyle(document.querySelector('#eventColor .pastel-preview')).backgroundColor)"), 'pré-visualização com a cor nova');
    await p.eval("saveAddEvent.click();0"); ok(await p.until("(events.find(e=>e.title==='Amarelo')||{}).color==='#E9DFFC'", 12000), 'a cor nova fica guardada', await p.eval("JSON.stringify(events.map(e=>[e.title,e.color]))"));
    for (const dark of [0, 1]) { await p.eval(`document.documentElement.classList.toggle('dark',${!!dark});0`);
      for (const mode of ['day', 'week', 'month']) for (const kind of ['timeline', 'list', 'rows', 'split']) {
        await p.eval(`calendarMode='${mode}';dayViewDisplayMode='${kind}';renderCalendar();0`); await pause(80);
        const c = await p.eval(`(()=>{const t=[...calendarBody.querySelectorAll('*')].filter(e=>/Amarelo/.test(e.textContent)&&!e.children.length).pop();if(!t)return 'sem evento';let e=t;while(e&&e!==calendarBody){const bg=getComputedStyle(e).backgroundColor;if(/233, 223, 252|98, 64, 176/.test(bg))return 'ok '+getComputedStyle(t).color;e=e.parentElement}const d=[...(t.closest('.month-cell,button,li,div[class]')||t).querySelectorAll('*')].some(x=>/233, 223, 252|98, 64, 176/.test(getComputedStyle(x).backgroundColor));return d?'ok ponto':'sem cor'})()`);
        ok(/^ok/.test(c), `cor do evento em ${mode}/${kind}${dark ? ', escuro' : ''}`, c);
        if (/^ok rgb/.test(c)) ok(/27, 42, 51|255, 255, 255/.test(c), `texto legível em ${mode}/${kind}${dark ? ', escuro' : ''}`, c);
        if (process.env.COMPARTIR_FOTO && kind === 'timeline') await p.shot(`${process.env.COMPARTIR_FOTO}-cor-${mode}${dark ? '-escuro' : ''}.png`);
      } }
    await p.eval("document.documentElement.classList.remove('dark');0");
    const r = await load('Rui', { width: 1280, height: 800, mobile: false }); ok(await r.until("(events.find(e=>e.title==='Amarelo')||{}).color==='#E9DFFC'", 15000), 'o Rui vê a mesma cor no computador dele', [cal.shared, await r.eval("JSON.stringify(events.map(e=>[e.title,e.color]))")]);
    await p.eval("openEditEventModal(events.find(e=>e.title==='Amarelo'));0"); await p.until("eventTitleInput.value==='Amarelo'", 8000); await pause(300); await p.eval("document.querySelector('#eventColor .pastel-reset').click();saveAddEvent.click();0");
    ok(await p.until("(e=>e&&!e.color)(events.find(e=>e.title==='Amarelo'))", 12000), 'retirar a cor volta à predefinida, sem uma sexta amostra');
    // settings: theme
    for (const q of [p, r]) { await q.eval("setView('settings');0"); await pause(300); }
    for (const id of ['#colorPaper', '#colorPine', '#colorMustard']) ok(await p.eval(hex(id)) === HEX.replace('#E9DFFC,', ''), 'Definições ' + id + ': as mesmas cores, sem o lilás', await p.eval(hex(id)));
    await p.eval("renderDashBgControls();0"); ok(await p.eval(hex('#dashBgColorList')) === HEX.replace('#E9DFFC,', ''), 'fundo do painel: também sem o lilás');
    const css = (q, v) => q.eval(`getComputedStyle(document.documentElement).getPropertyValue('--c-${v}').trim().toUpperCase()`), before = [await css(p, 'paper'), await css(p, 'pine'), await css(p, 'mustard')], rui = [await css(r, 'paper'), await css(r, 'pine')];
    await p.eval("document.querySelector('#colorPaper [data-pastel=\"#DDF3E4\"]').click();document.querySelector('#colorPine [data-pastel=\"#DCEEFF\"]').click();setDarkMode(true);0"); await pause(1500);
    ok(await css(p, 'paper') === '#DDF3E4' && await css(p, 'pine') === '#1F5F99', 'o fundo fica verde e o destaque azul forte, para se ler', [await css(p, 'paper'), await css(p, 'pine')]);
    const q = await load('Ana', { width: 300, height: 400 }); ok(await css(q, 'paper') === '#DDF3E4' && await q.eval("document.documentElement.classList.contains('dark')"), 'noutro aparelho da Ana, as mesmas cores');
    await p.eval("__asked=[];__yes=false;resetThemeColorsBtn.click();0"); ok(await css(p, 'paper') === '#DDF3E4' && /cores dos eventos e das tarefas/.test(await p.eval("__asked.join()")), 'restaurar pergunta e explica; Cancelar não muda nada', await p.eval("__asked"));
    await p.eval("__yes=true;resetThemeColorsBtn.click();0"); await pause(1500); ok([await css(p, 'paper'), await css(p, 'pine'), await css(p, 'mustard')].join() === before.join() && await p.eval("document.documentElement.classList.contains('dark')"), 'restaurar repõe logo as cores da app e mantém o modo escuro');
    await p.send('Page.reload'); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(2200); ok(await css(p, 'paper') === before[0] && await css(p, 'pine') === before[1], 'depois de reiniciar continuam repostas');
    ok(rui.join() === [await css(r, 'paper'), await css(r, 'pine')].join() && !await r.eval("document.documentElement.classList.contains('dark')"), 'as escolhas do Rui não mudaram');
    // settings: a person with an older colour keeps it
    await p.eval("members[0].color='#B9842E';openMemberModal(members[0].id);0"); await pause(300); ok(await p.eval(hex('#colorPicker')) === HEX && await p.eval("selectedMemberColor==='#B9842E'&&/Cor atual/.test(colorPicker.innerText)&&!document.querySelector('#memberModal [type=color]')"), 'pessoa: as cinco cores; a antiga fica até se escolher outra', await p.eval('colorPicker.innerText'));
    await p.eval("document.getElementById('memberModal').classList.add('hidden');openRoomModal();0"); ok(await p.eval(hex('#roomColorPicker')) === HEX, 'divisão da casa: as cinco cores'); await p.eval("document.getElementById('roomModal').classList.add('hidden');openFinanceSettings();0"); await pause(300);
    ok(await p.eval("(r=>r.length>0&&r.every(e=>e.querySelectorAll('.pastel').length===5))([...document.querySelectorAll('.fin-cat-edit')])&&!document.querySelector('#finCategoryEditor [type=color]')"), 'categorias das Despesas: as cinco cores');
    await p.eval("document.querySelectorAll('.fixed.inset-0').forEach(e=>e.classList.add('hidden'));openPinnCalModal(null,{source:''});0"); await pause(300); ok(await p.eval(hex('#pinnCalColors')) === HEX, 'calendário próprio: as cinco cores', await p.eval(hex('#pinnCalColors')));
    await q.eval("setView('settings');0"); await pause(300); await q.eval("setmOpenTarget(colorPaper);0"); await pause(500); await q.eval("colorPaper.scrollIntoView({block:'center'});0");
    ok(await q.eval("[...document.querySelectorAll('#colorPaper .pastel,#resetThemeColorsBtn')].every(e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.right<=innerWidth&&r.left>=0})"), 'em 300x400 as amostras e o botão cabem'); if (process.env.COMPARTIR_FOTO) await q.shot(process.env.COMPARTIR_FOTO + '-cores-300.png');
    for (const x of [p, r, q]) ok(!x.errors.length, 'sem erros na página', x.errors);
  } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
