// Compartir - the Menu (14 fixed buttons that never scroll, log out) and the month of the calendar on a phone (390 x 844), a small screen (300 x 400) and a computer.
// node compartir/testes/menu.js <pocketbase>       Only invented data.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const READY = "typeof ntStarted !== 'undefined' && ntStarted === true", pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 600))); };
const FIXED = ['calendar', 'tasks', 'board', 'lists', 'finance', 'chat', 'health', 'habits', 'mental', 'home', 'alarm', 'vehicles', 'recipes', 'sos'];
const ORDER = "[...document.querySelectorAll('#menuGrid .menu-tile')].filter(b=>b.offsetWidth).map(b=>b.dataset.menu||b.dataset.view||'sos')";
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8129)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const f = await s.login('Exemplo', 'Maria', 'senha-teste-1');
    const a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, f.token)).json;
    const own = (await s.call('GET', '/api/pinn/calendar/own', undefined, a.token)).json, cal = (own.calendars || own.list)[0];
    const now = new Date(), month = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    for (const [day, list] of [['10', ['Reunião na escola', 'Natação', 'Jantar com os avós']], ['11', ['Um', 'Dois', 'Três', 'Quatro', 'Cinco']]])
      for (const [i, title] of list.entries()) {
        const D = month + '-' + day, r = await s.call('POST', '/api/create-calendar-event', { title, calendarName: 'pinn:' + cal.id, startDate: D, endDate: D, startTime: `1${i}:00`, endTime: `1${i}:30` }, a.token);
        if (r.status !== 200) throw new Error('event: ' + r.text);
      }
    await s.call('POST', '/api/pinn/tasks/save', { id: 'tarefamenu00001', new: true, title: 'Levar o lixo', dueDate: '2026-01-01' }, a.token);
    const go = async (p) => { await p.send('Page.navigate', { url: s.base + '/' }); if (!await p.until(READY, 40000)) throw new Error('a app não abriu'); await pause(3000); await p.eval("document.getElementById('hlpTour')?.remove();0"); };
    const load = async (cfg) => {
      const p = await b.page(cfg);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `try{if(!sessionStorage.OUT)localStorage.setItem('pocketbase_auth', ${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))})}catch(e){}` });
      await go(p); return p;
    };
    const click = (p, q) => p.eval(`document.querySelector(${JSON.stringify(q)}).click();0`);
    await Promise.all([['telemóvel', { width: 390, height: 844 }], ['ecrã 300x400', { width: 300, height: 400 }], ['computador', { width: 1280, height: 800, mobile: false }]].map(async ([name, cfg]) => {
      const p = await load(cfg), t = x => name + ': ' + x;
      const list = await p.eval(ORDER);
      ok(list.join() === FIXED.join(), t('os 14 botões, na ordem fixa'), list);
      if (name === 'telemóvel') for (const [w, h] of [[300, 400], [360, 640], [396, 760], [396, 858], [844, 390], [1280, 800]]) for (const dark of [false, true]) {
        await p.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 1000 }); await p.eval(`document.documentElement.classList.toggle('dark',${dark});0`); await pause(400);
        const g = await p.eval(`(()=>{const V=menuView,R=e=>e.getBoundingClientRect(),tiles=[...document.querySelectorAll('#menuGrid .menu-tile')].filter(b=>b.offsetWidth),cols=new Set(tiles.map(b=>Math.round(R(b).left))).size;
          const bad=tiles.filter(b=>{const l=b.querySelector('.nav-label,.pa-nav-label'),a=R(l),c=R(b);return !l.offsetHeight||l.scrollHeight>l.clientHeight+1||l.scrollWidth>l.clientWidth+1||a.top<c.top-1||a.bottom>c.bottom+1||a.left<c.left||a.right>c.right||parseFloat(getComputedStyle(l).fontSize)<13||a.bottom>innerHeight||c.height<40}).map(b=>b.innerText);
          const over=[...appHeader.children].filter(e=>e.offsetWidth&&R(e).right>innerWidth+0.5).map(e=>e.id),nm=R(document.querySelector('.nt-famname')),fam=lastNameDisplay.parentNode;
          return {n:tiles.length,cols,scroll:V.scrollHeight-V.clientHeight,bad,over,wide:document.documentElement.scrollWidth-innerWidth,fam:nm.width>=55&&fam.scrollHeight<=fam.clientHeight+1&&fam.scrollWidth<=fam.clientWidth+1,out:menuLogoutBtn.offsetWidth>=40}})()`);
        ok(g.n === 14 && g.cols === (w > h ? 5 : 3) && g.scroll <= 0 && !g.bad.length && g.wide <= 0, `Menu ${w}x${h}${dark ? ' escuro' : ''}: cabe tudo sem scroll e com os nomes`, g);
        ok(!g.over.length && g.out && g.fam, `cabeçalho ${w}x${h}${dark ? ' escuro' : ''}: cabem os botões e o nome da família`, g);
        if (process.env.COMPARTIR_FOTO) await p.shot(`${process.env.COMPARTIR_FOTO}-menu-${w}x${h}${dark ? '-escuro' : ''}.png`);
      }
      if (name === 'telemóvel') { await p.send('Emulation.setDeviceMetricsOverride', { width: cfg.width, height: cfg.height, deviceScaleFactor: 1, mobile: true }); await p.eval("document.documentElement.classList.remove('dark');0"); await pause(300); }
      ok(await p.until("[...document.querySelectorAll('#menuGrid img')].every(i=>i.naturalWidth>0)", 10000), t('todas as fotografias abrem'));
      ok(await p.eval("document.documentElement.scrollWidth<=innerWidth"), t('nada sai do ecrã'));
      const cut = await p.eval("[...document.querySelectorAll('#menuGrid .nav-label,#menuGrid .pa-nav-label')].filter(e=>e.offsetWidth&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)).map(e=>e.textContent)");
      ok(!cut.length, t('nenhum nome cortado'), cut);
      ok(await p.eval("document.querySelector('[data-view=tasks] .pw-nav-badge').textContent") === '1', t('número de tarefas por fazer'));
      ok(!(await p.eval("document.querySelector('#sidebar,#menuBar,.nb-bar')")), t('sem menu lateral nem barra em baixo'));
      for (const v of list.slice(0, -1)) {
        const e = p.errors.length; await click(p, `#menuGrid [data-menu="${v}"],#menuGrid [data-view="${v}"]`); await pause(300);
        const at = await p.eval("({v:currentView,t:pageTitle.textContent,say:homeDoorBtn.querySelector('.hd-t').textContent,door:homeDoorBtn.offsetWidth>0&&!menuLogoutBtn.offsetWidth,over:document.documentElement.scrollWidth>innerWidth})");
        ok(at.v !== 'overview' && at.t && at.door && at.say === 'Menu' && !at.over && p.errors.length === e, t('abre ' + v), [at, p.errors.slice(e)]);
        await click(p, '#homeDoorBtn'); await pause(120);
        if (await p.eval('currentView') !== 'overview') ok(false, t('a porta volta ao Menu a partir de ' + v));
      }
      // one level at a time: page inside a page, and a level inside a page
      for (const v of ['diary', 'wins']) { await p.eval(`setView('${v}');0`); await pause(300); const say = await p.eval("homeDoorBtn.querySelector('.hd-t').textContent"); await click(p, '#homeDoorBtn'); await pause(250); const up = await p.eval('currentView'); await click(p, '#homeDoorBtn'); await pause(250); ok(say === 'Voltar' && up === 'mental' && await p.eval('currentView') === 'overview', t(v + ': a porta volta à Saúde Mental e depois ao Menu'), [say, up]); }
      // month
      await click(p, '#menuGrid [data-view="calendar"]'); await pause(600);
      ok(await p.eval("calendarMode==='month'&&document.querySelectorAll('.month-cell').length>27&&!!document.querySelector('.month-cell[data-day=\"'+isoDate(new Date())+'\"]')"), t('o Calendário abre em Mês, no mês atual'));
      await click(p, '#calendarModeToggle [data-mode="week"]'); await pause(300); await p.eval("dispatchEvent(new Event('resize'));setView('calendar');0"); await pause(300);
      ok(await p.eval("calendarMode==='week'"), t('redimensionar e sincronizar não muda a Semana para Mês'), await p.eval('calendarMode'));
      await p.eval("monthOffset=2;0"); await click(p, '#homeDoorBtn'); await pause(200); await click(p, '#menuGrid [data-view="calendar"]'); await pause(600);
      ok(await p.eval("calendarMode==='month'&&!!document.querySelector('.month-cell[data-day=\"'+isoDate(new Date())+'\"]')"), t('voltar a entrar pelo Menu abre outra vez em Mês, no mês atual'));
      const cell = d => p.eval(`(()=>{const c=document.querySelector('.month-cell[data-day="${month}-${d}"]'),r=c.getBoundingClientRect();return {n:[...c.querySelectorAll('i')].filter(i=>i.offsetHeight>=15&&i.getBoundingClientRect().bottom<=r.bottom+1).length,more:(c.querySelector('em')||{}).textContent||'',size:parseFloat(getComputedStyle(c.querySelector('i')).fontSize)}})()`);
      const c3 = await cell('10'), c5 = await cell('11');
      ok(c3.n === 3 && !c3.more && c3.size >= 12, t('mês: 3 acontecimentos visíveis no mesmo dia'), c3);
      ok(c5.n === 3 && /2/.test(c5.more), t('mês: com 5 mostra 3 e «+2 mais»'), c5);
      ok(await p.eval("(()=>{calendarSection.scrollTop=calendarBody.scrollTop=1e5;return [...document.querySelectorAll('.month-cell')].pop().getBoundingClientRect().bottom<=innerHeight+1})()"), t('mês: chega-se à última semana'));
      ok(!p.errors.length, t('sem erros de programa'), p.errors);
      if (name !== 'telemóvel') return;
      // back key, SOS, order
      ok(await p.eval("getComputedStyle(document.querySelector('#homeDoorBtn .hd-leaf')).animationDuration") === '1.5s', 'a porta abre e fecha em 1,5 s');
      await p.eval('history.back();0'); await pause(500);
      ok(await p.eval('currentView') === 'overview', 'o botão Voltar do telemóvel volta ao Menu', await p.eval('currentView'));
      await click(p, '#menuSosBtn'); await pause(300);
      ok(await p.eval("!!document.getElementById('sosAskYes')&&fzModal2.checkVisibility()"), 'SOS: um toque pergunta se confirma');
      await click(p, '#sosAskNo'); await pause(1500);
      ok(await p.eval("fzModal2.classList.contains('hidden')&&!sosActiveFor(currentUser().id)"), 'SOS: Não fecha a pergunta e nada é enviado');
      for (let i = 0; i < 3; i++) { await click(p, '#menuGrid [data-view="recipes"]'); await pause(100); await click(p, '#homeDoorBtn'); await pause(100); }
      await go(p); ok((await p.eval(ORDER)).join() === FIXED.join(), 'a ordem nunca muda, mesmo com páginas mais usadas', await p.eval(ORDER));
      // log out: moves, stands still on request, asks first
      const anim = () => p.eval("getComputedStyle(document.querySelector('#menuLogoutBtn .hd-leaf')).animationName");
      ok(await anim() === 'homeDoor' && await p.eval("menuLogoutBtn.getAttribute('aria-label')==='Terminar sessão'&&menuLogoutBtn.querySelector('.hd').innerHTML===homeDoorBtn.querySelector('.hd').innerHTML"), 'Terminar sessão: a porta da app, animada, com o nome certo');
      await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); ok(await anim() === 'none', 'Terminar sessão: parado com «reduzir movimento»');
      await p.eval("window.__q=[];window.confirm=t=>{__q.push(t);return false};menuLogoutBtn.click();0"); await pause(500);
      ok(await p.eval("__q.join()==='Terminar sessão?'&&!!currentUser()&&currentView==='overview'"), 'Terminar sessão: pergunta, e «Cancelar» não sai', await p.eval('__q'));
      await p.eval("window.confirm=()=>true;sessionStorage.OUT=1;menuLogoutBtn.click();0"); ok(await p.until("typeof loginScreen!=='undefined'&&!loginScreen.classList.contains('hidden')&&!localStorage.pocketbase_auth", 20000), 'Terminar sessão: depois de confirmar volta ao ecrã de entrada');
    }));
  } finally { await b.close(); await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas\nMENU: ${bad ? 'FALHOU' : 'OK'}`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
