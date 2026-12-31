// Compartir - shopping: "Todas as lojas" shows the products of every list by shop; ticking there ticks in the list of the shop, nothing is stored twice.
// node compartir/testes/compras.js <pocketbase>       Only invented data. COMPARTIR_FOTO=<path> keeps pictures.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 700))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8147)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Rita', adminPassword: 'senha-teste-1' }, main.token);
    const l = await s.login('Exemplo', 'Rita', 'senha-teste-1'), a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, l.token)).json;
    const load = async (cfg) => {
      const p = await b.page(cfg);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))})` });
      await p.send('Page.navigate', { url: s.base + '/' }); if (!await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000)) throw new Error('a app não abriu'); await pause(2000);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());setView('lists');0"); await pause(300); return p;
    };
    const p = await load({ width: 390, height: 844 });
    ok(await p.eval("shoppingAllBtn.classList.contains('hidden')"), 'sem lojas, o botão não aparece');
    await p.eval(`(async()=>{shoppingLists=[{id:'l1',name:'Lidl',store:'lidl'},{id:'l2',name:'Farmácia',store:''},{id:'l3',name:'Vazia',store:''}];
      shoppingItems=[['i1','Leite','l1'],['i2','Pão','l1'],['i3','Creme','l2'],['i4','Sal',SHOPPING_MEAL_LIST_ID]].map(([id,name,listId])=>({id,name,qty:'1',listId,done:false,createdAt:Date.now()}));
      recipes=[{id:'r1',title:'Sopa',servings:'2',ingredients:['3 cenouras'],instructions:''}];mealPlan=[{id:'m1',date:isoDate(new Date()),recipeId:'r1',title:'Sopa',type:'recipe'}];
      persistState();await flushOutbox()})()`); await pause(1200); await p.eval('renderShoppingList();0');
    const sections = q => q.eval("[...document.querySelectorAll('#shoppingListContent .shopping-combined-section')].map(e=>e.querySelector('.font-head').textContent+':'+[...e.querySelectorAll('.shop-name')].map(x=>x.textContent).join('+')).join('|')");
    const tap = (q, name) => q.eval(`[...document.querySelectorAll('#shoppingListContent .shop-row-main')].find(e=>e.textContent.includes('${name}')).click();0`);
    ok(await p.eval("shoppingAllBtn.checkVisibility()&&shoppingAllBtn.textContent.trim().startsWith('Todas as lojas')"), 'botão Todas as lojas');
    const before = await p.eval('JSON.stringify([shoppingItems,shoppingLists])');
    await p.eval('shoppingAllBtn.click();0'); await pause(200);
    const seen = await sections(p);
    ok(/Lidl:(Leite\+Pão|Pão\+Leite)/.test(seen) && /Farmácia:Creme/.test(seen) && /Sal/.test(seen) && !/Vazia/.test(seen), 'produtos de todas as listas, por loja; uma lista vazia não ocupa espaço', seen);
    ok(await p.eval("shoppingDetailTitle.textContent==='Todas as lojas'&&!/undefined|\\*all/.test(shoppingDetail.innerText)"), 'título e textos certos');
    ok(await p.eval('JSON.stringify([shoppingItems,shoppingLists])') === before, 'abrir a vista não muda nem duplica dados');
    ok(await p.eval("(t=>/== Lidl ==/.test(t)&&/Creme/.test(t)&&!/Vazia/.test(t))(buildShoppingListText())"), 'copiar leva todas as lojas');
    await tap(p, 'Leite'); await pause(900);
    ok(await p.eval("shoppingItems.length===4&&shoppingItems.find(i=>i.id==='i1').done===true&&shoppingItems.filter(i=>i.done).length===1"), 'riscar aqui risca o mesmo produto');
    await p.eval("[...document.querySelectorAll('.shopping-section-open')].find(b=>b.dataset.listId==='l1').click();0"); await pause(200);
    ok(await p.eval("shoppingDetailTitle.textContent==='Lidl'&&!!document.querySelector('#shoppingListContent .is-done')&&/Leite/.test(document.querySelector('#shoppingListContent .is-done').textContent)"), 'na lista da loja também está riscado');
    await p.eval('shoppingBackBtn.click();0'); await pause(200); ok(await p.eval("shoppingDetailTitle.textContent==='Todas as lojas'&&currentShoppingPlanTaskId===SHOPPING_ALL"), 'Voltar regressa a Todas as lojas');
    await tap(p, 'Leite'); await pause(300); ok(await p.eval("!shoppingItems.some(i=>i.done)"), 'tocar outra vez volta a pôr em falta');
    await tap(p, 'Creme');
    // recipe ingredients shown on the meal list and mirrored to the main shop come only once
    await p.eval("shoppingMealTarget={listId:'l1',mode:'mirror'};renderShoppingList();0"); await pause(100);
    const once = await sections(p), dup = await p.eval("computeShoppingList(shoppingRangeValues().from,shoppingRangeValues().to).items.length");
    ok(dup === 1 && (once.match(/cenoura/gi) || []).length === 1, 'um ingrediente das receitas aparece uma só vez', [once, dup]);
    await p.eval("shoppingMealTarget=normalizeShoppingMealTarget(null);renderShoppingList();0"); await p.eval('flushOutbox()'); await pause(1500);
    await p.eval('shoppingBackBtn.click();0'); await pause(100); ok(await p.eval("shoppingAllBtn.checkVisibility()"), 'Voltar mostra as listas');
    ok(!p.errors.length, 'sem erros na página', p.errors);
    await Promise.all([['300x400', { width: 300, height: 400 }, 1], ['telemóvel', { width: 390, height: 844 }, 0], ['computador', { width: 1280, height: 800, mobile: false }, 1]].map(async ([name, cfg, dark]) => {
      const q = await load(cfg); if (dark) await q.eval("document.documentElement.classList.add('dark');0");
      ok(await q.until("shoppingItems.length===4&&shoppingItems.find(i=>i.id==='i3').done", 8000), name + ': noutro aparelho, o riscado chegou');
      ok(await q.eval("(r=>r.height>=44&&r.left>=0&&r.right<=innerWidth)(shoppingAllBtn.getBoundingClientRect())"), name + ': o botão cabe');
      if (process.env.COMPARTIR_FOTO) await q.shot(process.env.COMPARTIR_FOTO + '-compras-listas-' + cfg.width + '.png');
      await q.eval('shoppingAllBtn.click();0'); await pause(300);
      ok(await q.eval("document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('#shoppingListContent .shop-row,#shoppingListContent .shopping-combined-head *')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})"), name + ': a vista cabe na largura');
      ok(await q.eval("(()=>{const e=[...document.querySelectorAll('#shoppingListContent .shop-row-main')].at(-1);e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.left+30,r.top+r.height/2))})()"), name + ': chega-se ao último produto');
      if (process.env.COMPARTIR_FOTO) { await q.eval("document.querySelector('#shoppingDetail .overflow-y-auto').scrollTop=0;0"); await q.shot(process.env.COMPARTIR_FOTO + '-compras-todas-' + cfg.width + '.png'); }
      ok(!q.errors.length, name + ': sem erros', q.errors);
    }));
  } finally { await b.close(); await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
