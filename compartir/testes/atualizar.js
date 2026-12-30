// Compartir - from the published version to this one with data in every collection: nothing is lost, nothing is changed, and the pages open with it.
// COMPARTIR_RAIZ=<copy of the published version> node compartir/testes/atualizar.js <pocketbase>       Only invented data.
//   the copy: git archive origin/main | tar -x -C <folder>
'use strict';
const fs = require('fs'), path = require('path');
if (!process.env.COMPARTIR_RAIZ) { console.log('Falta COMPARTIR_RAIZ (cópia da versão publicada)'); process.exit(2); }
const { start } = require('./servidor'), { open } = require('./navegador'), NEW = path.join(__dirname, '..', '..');
// COMPARTIR_MODULOS_ANTIGOS=1: only the app is new - so it is between the deploy and the update of the add-ons
const ADDONS = process.env.COMPARTIR_MODULOS_ANTIGOS ? process.env.COMPARTIR_RAIZ : NEW;
// the app may add empty defaults to an area, but everything that was there stays as it was
const kept = (o, w) => o && typeof o === 'object' && !Array.isArray(o) && w && typeof w === 'object' ? Object.keys(o).every(k => kept(o[k], w[k])) : JSON.stringify(o) === JSON.stringify(w);
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 900))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8133)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Um', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const l = await s.login('Um', 'Maria', 'senha-teste-1'), a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, l.token)).json;
    const page = async () => { const p = await b.page({ width: 390, height: 844, scale: 1 });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))});window.__errs=[];addEventListener('error',e=>/ResizeObserver/.test(e.message)||__errs.push(e.message))` });
      await p.send('Page.navigate', { url: s.base + '/' }); if (!(await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 20000))) throw new Error('a app não ficou pronta em 20 s'); await pause(2500); return p; };
    // the family's data, written by the published app itself
    let p = await page();
    await p.eval(`(async()=>{const now=Date.now(),me=members[0].id;pantryItems=[{id:'p1',name:'Arroz',qty:2,unit:'kg',category:pantryCategories[0].id,location:pantryLocations[0].id,minQty:3,bestBefore:'',note:'',stores:[],barcodes:[],updatedAt:now}];
      recipes=[{id:'r1',title:'Caldo verde',categories:[activeCategories()[0]],ingredients:['200 g de couve'],steps:['Cozer'],prepTime:35,cookTime:0,servings:4,tools:[],image:null}];recipeFavorites=[{id:'r1',at:now}];
      shoppingItems=[{id:'s1',name:'Leite',qty:'1',listId:SHOPPING_MEAL_LIST_ID,done:false,createdAt:now}];persistState();pantryCommit();await flushOutbox()})()`); await pause(1500);
    const f = new FormData(); f.set('family', a.record.family); f.set('title', 'Contrato'); f.set('files', new Blob(['%PDF-1.4 teste'], { type: 'application/pdf' }), 'contrato.pdf');
    ok((await s.call('POST', '/api/collections/documents/records', f, a.token)).status === 200, 'versão publicada: dados da família e um documento guardados');
    // and one row in every other collection
    let su = await s.superuser(); const cols = async () => (await s.call('GET', '/api/collections?perPage=300', undefined, su)).json.items.filter(c => !c.system && c.type !== 'view');
    const rows = async c => (await s.call('GET', `/api/collections/${c.name}/records?perPage=200`, undefined, su)).json.items;
    const all = await cols(), refused = [];
    for (const c of all.filter(c => c.type === 'base')) { if ((await rows(c)).length) continue; const r = {};
      for (const x of c.fields) if (!x.system && !['autodate', 'file'].includes(x.type)) { const to = x.type === 'relation' ? (all.find(y => y.id === x.collectionId) || {}).name : ''; if (x.type === 'relation' && !['families', 'profiles'].includes(to)) continue; r[x.name] = to ? (to === 'families' ? a.record.family : a.record.id) : /^(family|familie)$/.test(x.name) ? a.record.family : /^(profile|user|profil)$/.test(x.name) ? a.record.id : { number: 7, bool: true, json: { teste: 1 }, date: '2026-12-01 10:00:00.000Z', select: (x.values || [])[0], email: 'x@example.com', url: 'https://example.com' }[x.type] || 't'; }
      const q = await s.call('POST', `/api/collections/${c.name}/records`, r, su); if (q.status !== 200) refused.push(c.name + ' ' + q.text.slice(0, 120)); }
    const before = {}; for (const c of all) before[c.name] = { fields: c.fields.map(x => x.name), items: await rows(c) };
    const filled = Object.values(before).filter(x => x.items.length).length; console.log(`        ${all.length} coleções, ${filled} com dados` + (refused.length ? ', sem linha: ' + refused.join(' | ').slice(0, 700) : ''));
    const area = "JSON.stringify([pantryItems,recipes,shoppingItems,recipeFavorites,members.map(m=>m.name)],(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort()):v)", was = await p.eval(area); ok(was.includes('Arroz') && was.includes('Caldo verde') && was.includes('Leite'), 'os dados estão na app publicada');

    await s.restart({}, () => { for (const d of ['pb_hooks', 'pb_public']) { fs.rmSync(path.join(s.dir, d), { recursive: true, force: true }); fs.cpSync(path.join(NEW, d), path.join(s.dir, d), { recursive: true }); }
      fs.mkdirSync(path.join(s.dir, 'pb_hooks/addons'), { recursive: true });
      for (const id of fs.readdirSync(path.join(ADDONS, 'addons'))) { const m = path.join(ADDONS, 'addons', id, 'addon.json'); if (!fs.existsSync(m)) continue; for (const d of ['pb_hooks', 'pb_public']) if (fs.existsSync(path.join(ADDONS, 'addons', id, d))) fs.cpSync(path.join(ADDONS, 'addons', id, d), path.join(s.dir, d), { recursive: true }); fs.copyFileSync(m, path.join(s.dir, 'pb_hooks/addons', id + '.json')); } });
    await pause(4000); su = await s.superuser(); const after = await cols(), names = after.map(c => c.name), gone = [], changed = [];
    for (const [name, x] of Object.entries(before)) { if (name === 'sessions') continue; // the devices in use: changes with every visit
      const c = after.find(y => y.name === name); if (!c) { gone.push(name); continue; } const lost = x.fields.filter(y => !c.fields.some(z => z.name === y)); if (lost.length) gone.push(name + '.' + lost);
      const now = await rows(c); for (const i of x.items) { const j = now.find(y => y.id === i.id); if (!j) changed.push(name + ' linha apagada'); else for (const k of x.fields) if (k !== 'updated' && !kept(i[k], j[k])) changed.push(`${name}.${k}: ${JSON.stringify(i[k])} -> ${JSON.stringify(j[k])}`.slice(0, 200)); } }
    ok(!gone.length, 'depois de atualizar: nenhuma tabela nem coluna desapareceu', gone); ok(!changed.length, 'nenhuma linha foi apagada nem alterada', changed);
    console.log('        tabelas novas: ' + (names.filter(x => !before[x]).join(', ') || 'nenhuma'));
    // a family with a dashboard device has to set a PIN first: that invented device goes, now that it was compared
    for (const x of await rows({ name: 'dashboard_devices' })) await s.call('DELETE', '/api/collections/dashboard_devices/records/' + x.id, undefined, su);
    p = await page(); const is = await p.eval(area); ok(is === was, 'a app nova mostra os mesmos artigos, receitas, compras e pessoas', [was, is]);
    const v = await p.eval("(async()=>{const o=[];for(const x of ['overview','calendar','tasks','lists','recipes','pantry','board','chat','home','vehicles','finance','family','settings']){setView(x);await new Promise(r=>setTimeout(r,350));if(currentView!==x)o.push(x+'→'+currentView)}return JSON.stringify([o,__errs])})()"); ok(v === '[[],[]]', 'as páginas abrem com esses dados, sem erros', v);
  } catch (e) { ok(false, 'erro no teste', String(e && e.stack || e)); } finally { await b.close(); await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})();
