// Compartir - every page of the app in a real browser: accessibility (axe-core), width, tap size, script errors, requests.
// node compartir/testes/ecra.js <pocketbase> <axe.min.js> [folder for pictures and result.json]
// Profiles: 1 = 67 years, text at 200 %; 2 = small screen; 3 = large letters and dark mode; 4 = computer. Only invented data.
'use strict';
const fs = require('fs'), path = require('path');
const { start } = require('./servidor'), { open } = require('./navegador');
const [, , PB, AXE, OUT] = process.argv, ONLY = process.env.COMPARTIR_SO || '';   // COMPARTIR_SO=velocidade | minuto | paginas
const VIEWS = ['overview', 'calendar', 'tasks', 'lists', 'recipes', 'household', 'finance', 'family', 'settings', 'board', 'chat', 'habits', 'wins', 'alarm', 'library', 'home', 'vehicles', 'mental', 'diary'];
const PROFILES = {
  'letra200': { width: 412, height: 915, font: 200 },
  'ecra-pequeno': { width: 320, height: 640 },
  'escuro-letra-grande': { width: 390, height: 844, font: 130, dark: true },
  'computador': { width: 1366, height: 768, mobile: false },
};
const READY = "typeof ntStarted !== 'undefined' && ntStarted === true";   // the last step of the start (js/appstart.js)
const pause = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const s = await start(PB, Number(process.env.COMPARTIR_PORT || 8098)), b = await open(), axe = fs.readFileSync(AXE, 'utf8'), out = { profiles: {} };
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const first = await s.login('Exemplo', 'Maria', 'senha-teste-1');
    const auth = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, first.token)).json;
    const T = auth.token, day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    for (let i = 0; i < 6; i++) {
      await s.call('POST', '/api/pinn/tasks/save', { id: ('tarefa' + i + '0'.repeat(15)).slice(0, 15), new: true, title: ['Comprar pão', 'Levar o lixo', 'Ligar à escola', 'Pagar a luz', 'Regar as plantas', 'Uma tarefa com um nome mesmo muito comprido para ver se o texto cabe'][i], dueDate: day(i - 1) }, T);
      await s.call('POST', '/api/pinn/wins/save', { text: 'Vitória ' + i, date: day(-i), category: '' }, T);
    }
    await s.call('POST', '/api/pinn/alarm/save', { time: '07:30', days: [1, 2, 3], label: 'Acordar' }, T);
    const load = async (cfg) => {
      const p = await b.page({ width: cfg.width, height: cfg.height, mobile: cfg.mobile !== false, cpu: cfg.cpu || 1 });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('pocketbase_auth', ${JSON.stringify(JSON.stringify({ token: T, record: auth.record }))});${cfg.dark ? "document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>{try{setDarkMode(true)}catch(e){}},2500));" : ''}}catch(e){}` });
      const t0 = Date.now();
      await p.send('Page.navigate', { url: s.base + '/' });
      p.ready = await p.until(READY);
      p.ms = Date.now() - t0;
      return p;
    };
    const clean = "document.querySelectorAll('[id*=our][class*=fixed],.hlp-tour,#hlpTour').forEach(e=>e.remove()); try{ if(typeof hlpTourEnd==='function') hlpTourEnd(); }catch(e){}";
    const run = async (name, cfg) => {
      const p = await load(cfg), r = out.profiles[name] = { ready: p.ready, views: {} };
      await pause(3000);
      if (cfg.font) await p.eval(`document.documentElement.style.fontSize='${cfg.font}%'`);
      await p.eval(axe + ';0');
      for (const v of VIEWS) {
        await p.eval(`${clean}; setView('${v}'); 0`); await pause(500);
        const res = await p.eval(`(async () => {
          const r = await axe.run(document, { runOnly: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'], resultTypes: ['violations'] });
          const small = [...document.querySelectorAll('button,a[href],input:not([type=hidden]),select,[role=button]')].filter(e => { const b = e.getBoundingClientRect(); return b.width && b.height && getComputedStyle(e).visibility !== 'hidden' && (b.width < 24 || b.height < 24) && !(e.type === 'checkbox' && e.closest('label')); });
          const wide = document.documentElement.scrollWidth - innerWidth;
          return { shown: currentView, wide, small: small.slice(0, 6).map(e => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height)), smallN: small.length,
            axe: r.violations.map(x => ({ id: x.id, impact: x.impact, n: x.nodes.length, ex: x.nodes.slice(0, 4).map(n => n.html.slice(0, 170) + ' | ' + (n.any[0] ? n.any[0].message.slice(0, 190) : '')) })) }; })()`);
        r.views[v] = res;
        if (OUT && ['overview', 'tasks', 'settings', 'finance'].includes(v)) await p.shot(path.join(OUT, name + '-' + v + '.png'));
      }
      r.errors = [...new Set(p.errors)].slice(0, 10);
      r.bad = [...new Set(p.requests.filter(q => q.status >= 400).map(q => q.status + ' ' + q.url.replace(s.base, '').split('?')[0]))].slice(0, 12);
    };
    // start on a slow computer (processor slowed down 4 times): three times with an empty device, once more with everything already there,
    // then a quiet, visible minute after everything has settled
    const speed = async () => {
      const runs = [];
      let p;
      for (let i = 0; i < 3; i++) {
        p = await load({ width: 1366, height: 768, mobile: false, cpu: 4 });
        runs.push({ ready: p.ready, ms: p.ms, dcl: await p.eval("Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd)"), fcp: await p.eval("Math.round((performance.getEntriesByName('first-contentful-paint')[0]||{}).startTime||0)") });
      }
      await pause(6000);
      out.start = { runs, ...sum(p.requests), outside: [...new Set(p.requests.map(q => q.url).filter(u => !u.startsWith(s.base) && /^http/.test(u)))], heapMB: Math.round((await p.eval('performance.memory.usedJSHeapSize')) / 1048576) };
      const n = p.requests.length, t0 = Date.now();
      await p.send('Page.reload'); await pause(500);
      out.again = { ready: await p.until(READY), ms: Date.now() - t0 }; await pause(5000);
      out.again = { ...out.again, network: sum(p.requests.slice(n).filter(q => !q.worker)) };
    };
    // a visible minute without anybody touching the app, after everything has settled
    const sum = l => ({ requests: l.length, api: l.filter(q => /\/api\//.test(q.url)).length, kB: Math.round(l.reduce((n, q) => n + q.bytes, 0) / 1024) });
    const minute = async () => {
      const p = await load({ width: 390, height: 844 });
      await pause(15000);
      const n = p.requests.length; await pause(61000);
      const l = p.requests.slice(n), c = {}; l.forEach(q => { const u = q.url.replace(s.base, '').split('?')[0].slice(0, 60); c[u] = (c[u] || 0) + 1; }); out.minute = { ...sum(l), paths: c };
    };
    if (!ONLY || ONLY === 'velocidade') await speed();
    if (!ONLY || ONLY === 'minuto') await minute();
    if (!ONLY || ONLY === 'paginas') await Promise.all(Object.entries(PROFILES).map(([n, c]) => run(n, c)));
  } finally { await b.close(); await s.stop(); }
  if (OUT) fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify(out, null, 1));
  let bad = 0; const total = {};
  for (const [n, r] of Object.entries(out.profiles)) {
    const wide = Object.entries(r.views).filter(([, v]) => v.wide > 1).map(([k, v]) => k + '+' + v.wide), notShown = Object.entries(r.views).filter(([k, v]) => v.shown !== k).map(([k]) => k);
    Object.values(r.views).forEach(v => v.axe.forEach(a => { const t = total[a.id] = total[a.id] || { impact: a.impact, n: 0, ex: new Set() }; t.n += a.n; a.ex.forEach(x => t.ex.size < 7 && t.ex.add(x)); }));
    bad += wide.length + r.errors.length;
    console.log(`${n}: pronto=${r.ready}; mais largo que o ecrã: ${wide.join(', ') || 'nenhuma'}; não abriu: ${notShown.join(', ') || 'nenhuma'}; alvos < 24 px: ${Object.entries(r.views).filter(([, v]) => v.smallN).map(([k, v]) => k + ' ' + v.smallN).join(', ') || 'nenhum'}\n   erros: ${r.errors.join(' || ').slice(0, 700) || 'nenhum'}\n   respostas 4xx/5xx: ${r.bad.join(', ') || 'nenhuma'}`);
  }
  for (const [k, t] of Object.entries(total)) { bad++; console.log(`axe ${k} (${t.impact}): ${t.n}\n   ` + [...t.ex].join('\n   ')); }
  console.log('arranque', JSON.stringify(out.start)); console.log('segundo arranque', JSON.stringify(out.again)); console.log('um minuto visível', JSON.stringify(out.minute));
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
