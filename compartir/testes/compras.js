// Compartir - shopping: a menu with two choices; the written list shows the products of every stored list as one, without shops; Comprado, Anular, the pencil and the door.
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
    const menu = q => q.eval("[...document.querySelectorAll('#shoppingMenu .opt-card')].map(e=>e.innerText.replace(/\\s+/g,' ').trim()).join('|')");
    ok(await menu(p) === 'Lista escrita nada em falta ›|Foto das promoções Ainda não há fotografias ›', 'Compras abre com duas opções', await menu(p));
    await p.eval(`(async()=>{shoppingLists=[...shoppingWithBaseLists([{id:'l1',name:'Lidl',store:'lidl'}]),{id:'l2',name:'Farmácia',store:''},{id:'l3',name:'Vazia',store:''}];
      shoppingItems=[['i1','Leite','l1'],['i2','Pão','l1'],['i3','Creme','l2'],['i4','Sal',SHOPPING_MEAL_LIST_ID]].map(([id,name,listId])=>({id,name,qty:'1',listId,done:false,createdAt:Date.now()}));
      recipes=[{id:'r1',title:'Sopa',servings:'2',ingredients:['3 cenouras'],instructions:''}];mealPlan=[{id:'m1',date:isoDate(new Date()),recipeId:'r1',title:'Sopa',type:'recipe'}];
      persistState();await flushOutbox()})()`); await pause(1200); await p.eval('renderShoppingList();0');
    const names = q => q.eval("[...document.querySelectorAll('#shoppingListContent .task-title')].map(e=>e.textContent).join()");
    const tap = (q, name, c) => q.eval(`[...document.querySelectorAll('#shoppingListContent .task-row')].find(e=>e.querySelector('.task-title').textContent==='${name}').querySelector('.${c}').click();0`);
    const door = q => q.eval("homeDoorBtn.click();0"), at = q => q.eval("pageTitle.textContent+'|'+homeDoorBtn.querySelector('.hd-t').textContent+'|'+currentView");
    ok(/^Lista escrita 5 produtos/.test(await menu(p)), 'o menu diz quantos produtos faltam, com os das receitas', await menu(p));
    const before = await p.eval('JSON.stringify([shoppingItems,shoppingLists])');
    await p.eval('shoppingWrittenBtn.click();0'); await pause(300);
    ok(await names(p) === 'Leite,Pão,Creme,Sal,cenouras' && await at(p) === 'Lista escrita|Voltar|lists', 'uma só lista com os produtos de todas as lojas', [await names(p), await at(p)]);
    ok(await p.eval("!/Lidl|Aldi|Continente|Farmácia|undefined/.test(shoppingDetail.innerText)") && await p.eval("shoppingAddBar.getBoundingClientRect().bottom<=document.querySelector('#shoppingListContent .task-row').getBoundingClientRect().top"), 'sem lojas, com o campo para escrever em cima');
    ok(await p.eval('JSON.stringify([shoppingItems,shoppingLists])') === before, 'abrir a lista não muda nem duplica dados; as lojas antigas continuam guardadas');
    ok(await p.eval("(t=>/Leite/.test(t)&&/Creme/.test(t)&&!/==/.test(t))(buildShoppingListText(shoppingListFrom.value,shoppingListTo.value))"), 'copiar leva todos os produtos, sem lojas');
    await tap(p, 'Leite', 'shop-bought'); await pause(300);
    ok(!(await names(p)).includes('Leite') && await p.eval("/“Leite” comprado/.test(document.getElementById('undoToast').innerText)"), 'Comprado: sai logo da lista e há Anular', await names(p));
    await p.eval("document.querySelector('#undoToast button').click();0"); await pause(300); ok((await names(p)).startsWith('Leite') && await p.eval("!shoppingItems.some(i=>i.done)"), 'Anular: o produto volta');
    await tap(p, 'cenouras', 'shop-bought'); await pause(200); ok(!(await names(p)).includes('cenouras'), 'um ingrediente das receitas também sai');
    await tap(p, 'Creme', 'shop-bought'); await p.eval("shoppingItems.find(i=>i.id==='i3').doneAt-=2*36e5;0"); await tap(p, 'Pão', 'shop-bought'); await pause(200);
    ok(await p.eval("shoppingItems.map(i=>i.id+i.done).join()") === 'i1false,i2true,i4false', 'o que já foi comprado há mais de uma hora é eliminado de vez', await p.eval("shoppingItems.map(i=>i.id+i.done).join()"));
    await p.eval("shoppingAddInput.value='Arroz';shoppingAddBtn.click();0"); await pause(300);
    ok(await p.eval("!shoppingItemListSelect.checkVisibility()&&shoppingItemModal.checkVisibility()&&shoppingItemNameInput.value==='Arroz'"), 'adicionar já não pede a loja'); await p.eval("shoppingQtyInput.value='2 kg';confirmShoppingItemBtn.click();0"); await pause(300);
    ok((await names(p)).startsWith('Arroz') && await p.eval("/2 kg/.test(shoppingListContent.innerText)"), 'o produto novo aparece em cima, com a quantidade', await names(p));
    await tap(p, 'Sal', 'shop-edit'); await pause(300); await p.eval("shoppingItemNameInput.value='Sal grosso';confirmShoppingItemBtn.click();0"); await pause(300);
    ok((await names(p)).includes('Sal grosso') && await p.eval("shoppingItems.find(i=>i.id==='i4').listId===SHOPPING_MEAL_LIST_ID"), 'o lápis edita e mantém o resto');
    await p.eval("openShoppingList('l2');0"); ok(await at(p) === 'Lista escrita|Voltar|lists', 'uma ligação antiga para uma loja abre a lista escrita');
    await door(p); await pause(300); const up = await at(p); await door(p); await pause(300); ok(up === 'Compras|Menu|lists' && /overview$/.test(await at(p)), 'a porta recua da lista para Compras e depois para o Menu', [up, await at(p)]);
    await p.eval('flushOutbox()'); await pause(1500); ok(!p.errors.length, 'sem erros na página', p.errors);
    await Promise.all([['300x400', { width: 300, height: 400 }, 1], ['telemóvel', { width: 390, height: 844 }, 0], ['computador', { width: 1280, height: 800, mobile: false }, 1]].map(async ([name, cfg, dark]) => {
      const q = await load(cfg); if (dark) await q.eval("document.documentElement.classList.add('dark');0");
      ok(await q.until("shoppingItems.some(i=>i.name==='Arroz')&&shoppingItems.find(i=>i.id==='i2').done", 8000), name + ': noutro aparelho, a lista é a mesma');
      const fits = "document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('#shoppingSection button,#shoppingSection input')].filter(e=>e.checkVisibility()).every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})";
      ok(await q.eval(fits), name + ': o menu cabe'); if (process.env.COMPARTIR_FOTO) await q.shot(process.env.COMPARTIR_FOTO + '-compras-menu-' + cfg.width + '.png');
      await q.eval('shoppingWrittenBtn.click();0'); await pause(300);
      ok(await q.eval(fits), name + ': a lista cabe na largura');
      ok(await q.eval("(()=>{const e=[...document.querySelectorAll('#shoppingListContent .shop-bought')].at(-1);e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return r.height>=44&&e.contains(document.elementFromPoint(r.left+10,r.top+r.height/2))})()"), name + ': chega-se ao último produto');
      if (process.env.COMPARTIR_FOTO) { await q.eval("document.querySelector('#shoppingDetail .overflow-y-auto').scrollTop=0;0"); await q.shot(process.env.COMPARTIR_FOTO + '-compras-lista-' + cfg.width + '.png'); }
      ok(!q.errors.length, name + ': sem erros', q.errors);
    }));
  } finally { await b.close(); await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
