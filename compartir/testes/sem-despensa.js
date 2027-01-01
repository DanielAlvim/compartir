// Compartir - Pantry and Family are out of the Menu: nothing leads there, nothing stored is lost, Recipes and Shopping keep working,
// the emergency contacts are in Health and the profiles in Settings.
// node compartir/testes/sem-despensa.js <pocketbase>       Only invented data and numbers. COMPARTIR_FOTO=<path> keeps pictures.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 700))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8149)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Rita', adminPassword: 'senha-teste-1' }, main.token);
    const l = await s.login('Exemplo', 'Rita', 'senha-teste-1'), a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, l.token)).json;
    await s.call('POST', '/api/pinn/users/create', { username: 'Rui', password: 'senha-rui-1', role: 'member' }, a.token);
    const load = async (cfg) => {
      const p = await b.page(cfg);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))})` });
      await p.send('Page.navigate', { url: s.base + '/' }); if (!await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000)) throw new Error('a app não abriu'); await pause(2000);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());0"); return p;
    };
    const go = async (p, v) => { await p.eval(`setView('${v}');0`); await pause(350); };
    const shot = async (p, name) => { if (process.env.COMPARTIR_FOTO) { await pause(400); await p.shot(process.env.COMPARTIR_FOTO + '-' + name + '.png'); } };
    const p = await load({ width: 390, height: 844 });
    // Rice below its minimum, linked to a shop; an entry the Pantry had already put on the list; milk with the same name as a pantry item
    await p.eval(`(async()=>{const C=pantryCategories[0].id,L=pantryLocations[0].id,d=new Date();d.setDate(d.getDate()+1);shoppingLists=[{id:'l1',name:'Lidl',store:'lidl'}];
      pantryItems=[{id:'p1',name:'Arroz',qty:1,unit:'kg',minQty:3,category:C,location:L,stores:['l1'],note:'',bestBefore:isoDate(d),barcodes:[]},{id:'p2',name:'Leite',qty:2,unit:'pacotes',minQty:5,category:C,location:L,stores:['l1'],note:'',bestBefore:'',barcodes:[]}];
      shoppingItems=[{id:'i1',name:'Leite',qty:'3',listId:'l1',done:false,createdAt:1,pantryId:'p2',auto:true},{id:'i2',name:'Pão',qty:'1',listId:'l1',done:false,createdAt:2}];
      recipes=[{id:'r1',title:'Arroz de tomate',servings:'2',ingredients:['200 g de Arroz','2 tomates'],steps:['Cozer'],categories:[],tools:[]}];mealPlan=[{id:'m1',date:isoDate(new Date()),recipeId:'r1',title:'Arroz de tomate',type:'recipe'}];
      persistState();await flushOutbox()})()`); await pause(1200);
    const stock = await p.eval('JSON.stringify(pantryItems)');

    // ---- the Pantry is nowhere
    ok(await p.eval("![...document.querySelectorAll('#menuGrid .menu-tile')].some(e=>e.checkVisibility()&&/Despensa|Família/.test(e.textContent))"), 'o Menu não tem Despensa nem Família');
    await go(p, 'pantry'); ok(await p.eval("currentView==='overview'&&!document.getElementById('pantrySection').checkVisibility()"), 'um atalho antigo para a Despensa abre o Menu', await p.eval('currentView'));
    await p.eval("ntOpenLink('/?pantry=expiry');0"); await pause(300); ok(await p.eval("currentView!=='pantry'"), 'um aviso antigo também não abre a Despensa');
    const word = root => p.eval(`(e=>{const o=[];e.querySelectorAll('*').forEach(x=>{if(!x.children.length&&x.checkVisibility()&&/despensa|🥫/i.test(x.textContent+(x.title||'')+(x.getAttribute('aria-label')||'')))o.push(x.textContent.trim().slice(0,60))});return o})(${root})`);
    await go(p, 'recipes'); let w = await word('document.body'); ok(!w.length && !(await p.eval("openRecipeCookBtn.checkVisibility()||recipeCookSliderWrap.checkVisibility()")), 'Receitas: sem botões da Despensa', w); await shot(p, 'receitas');
    await p.eval("document.querySelector('#recipeList .item-main').click();0"); await pause(300); w = await word('document.body'); ok(!w.length, 'a receita aberta também não', w);
    ok(await p.eval("/Arroz/.test(recipeDetailView.innerText)&&/tomates/.test(recipeDetailView.innerText)"), 'a receita mostra os ingredientes');
    await go(p, 'lists'); await p.eval("shoppingWrittenBtn.click();0"); await pause(300); w = await word('document.body'); ok(!w.length, 'Compras: sem etiquetas da Despensa', w);
    await p.eval('openShoppingPlanView(SHOPPING_ALL);0'); await pause(300);
    const items = await p.eval("[...document.querySelectorAll('#shoppingListContent .task-title')].map(e=>e.textContent)");
    ok(['Leite', 'Pão', 'tomate'].every(x => items.some(i => i.toLowerCase().includes(x.toLowerCase()))), 'Compras: os produtos e os ingredientes da semana estão lá', items);
    await p.eval("[...document.querySelectorAll('#shoppingListContent .task-row')].find(e=>e.textContent.includes('Leite')).querySelector('.shop-bought').click();0"); await pause(900);
    ok(await p.eval("shoppingItems.find(i=>i.id==='i1').done===true&&shoppingItems.length===2"), 'riscar funciona e nada entra sozinho na lista');
    await p.eval("setView('lists');openShoppingCheckout('l1');finishShoppingCheckout(false);0"); await pause(900);
    ok(await p.eval("!shoppingItems.some(i=>i.id==='i1')&&shoppingItems.some(i=>i.id==='i2')"), 'fechar a compra tira os riscados', await p.eval('shoppingItems'));
    ok(await p.eval('JSON.stringify(pantryItems)') === stock, 'os artigos da Despensa ficam guardados tal como estavam', await p.eval('pantryItems'));
    ok(await p.eval("![...document.querySelectorAll('#settingsSection [data-set-part=pantry]')].length&&!pushOptPantry.checkVisibility()"), 'Definições: sem o aviso da Despensa');

    // ---- emergency contacts in Health
    await p.eval("document.querySelector('[data-menu=health]').click();0"); await pause(900);
    ok(await p.eval("pageTitle.textContent==='Saúde'&&famContacts.checkVisibility()&&!famTabs.checkVisibility()"), 'a Saúde tem os contactos de emergência e não mostra separadores da Família');
    ok(await p.eval("famContacts.querySelectorAll('.fam-contacts').length===members.length&&/Ainda sem contactos/.test(famContacts.innerText)"), 'uma parte por pessoa');
    await p.eval("[...famContacts.querySelectorAll('.fam-contacts')].find(e=>e.textContent.includes('Rui')).querySelector('[data-famedit]').click();0"); await pause(300);
    await p.eval("famF_phone.value='912 000 001';famModalBody.querySelector('[data-famadd=contact]').click();0"); await pause(200);
    await p.eval("[['cname','Avó Ana'],['crel','Avó'],['cphone','912 000 003']].forEach(([k,v])=>{famModalBody.querySelector('[data-'+k+'=\"0\"]').value=v});0"); await shot(p, 'editar');
    await p.eval("famModalBody.querySelector('[data-famact=savepass]').click();0"); await pause(1200);
    ok(await p.eval("(e=>/Avó Ana/.test(e.innerText)&&!!e.querySelector('a[href=\"tel:912000003\"]')&&!!e.querySelector('a[href=\"tel:912000001\"]'))(famContacts)"), 'o contacto novo aparece com botão para ligar', await p.eval('[famContacts.innerText,emergencyPasses]')); await shot(p, 'saude');
    await p.eval("[...document.querySelectorAll('[data-ghopen]')].find(e=>e.textContent.includes('Rui')).click();0"); await pause(500);
    await p.eval("document.querySelector('[data-ghact=pass-open]')?.click();0"); await pause(300);
    ok(await p.eval("/Avó Ana/.test(famPane.innerText)&&pageTitle.textContent==='Saúde'&&!famTabs.checkVisibility()"), 'a ficha de emergência abre dentro da Saúde', await p.eval('famPane.innerText.slice(0,300)'));
    ok(await p.eval("homeDoorBtn.innerText.includes('Voltar')&&document.querySelector('[data-famact=back]').getBoundingClientRect().width<=1"), 'dentro da pessoa só a porta volta atrás'); await p.eval("homeDoorBtn.click();0"); await pause(300); ok(await p.eval("!famDetailId&&famTab==='health'"), 'Voltar fica na Saúde');
    await go(p, 'overview'); await p.eval("document.querySelectorAll('#menuMembers [data-mid]')[1].click();0"); await pause(400); await shot(p, 'pessoa');
    await p.eval("document.querySelector('[data-ofs=profile]').click();0"); await pause(500); ok(await p.eval("currentView==='family'&&famTab==='health'&&pageTitle.textContent==='Saúde'&&/Rui/.test(famPane.innerText)"), 'tocar numa pessoa no Menu e em Saúde abre a saúde dela');

    // ---- profiles in Settings
    await go(p, 'settings'); await p.eval("renderSettingsMemberList();document.querySelectorAll('#settingsSection details').forEach(d=>d.open=true);0"); await pause(200);
    ok(await p.eval("settingsMemberList.querySelectorAll('.edit-settings-member').length===members.length&&settingsMemberList.querySelectorAll('.pass-settings-member').length===members.length&&!settingsAddMember.classList.contains('hidden')"), 'Definições: editar, ficha e juntar pessoas');
    await p.eval("settingsMemberList.querySelectorAll('.pass-settings-member')[1].click();0"); await pause(300); ok(await p.eval("famF_phone.checkVisibility()&&famF_phone.value==='912 000 001'"), 'os dados da pessoa editam-se nas Definições'); await p.eval('famCloseModal();0');
    await p.eval("settingsMemberList.querySelector('.edit-settings-member').click();0"); await pause(300); ok(await p.eval("newMemberName.checkVisibility()&&newMemberName.value.length>0"), 'o perfil também'); await p.eval("document.getElementById('memberModal').classList.add('hidden');0");
    ok(!p.errors.length, 'sem erros de programa', p.errors);

    // ---- the tiny phone, light and dark: what the server kept
    await p.eval('flushOutbox()'); const t = await load({ width: 300, height: 400 });
    ok(await t.until("pantryItems.length===2&&Object.keys(emergencyPasses).length===1", 9000) && await t.eval('JSON.stringify(pantryItems.map(p=>[p.id,p.qty]))') === '[["p1",1],["p2",2]]', 'noutro telemóvel estão os mesmos dados');
    for (const dark of [false, true]) {
      await t.eval(`document.documentElement.classList.toggle('dark',${dark});document.querySelector('[data-menu=health]')?.click();setView('family');famSetTab('health');0`); await pause(500);
      ok(await t.eval("document.documentElement.scrollWidth<=innerWidth&&famScroll.scrollWidth<=famScroll.clientWidth&&[...famContacts.querySelectorAll('a,button')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})"), 'a Saúde cabe em 300x400' + (dark ? ', escuro' : ''));
      await t.eval("famContacts.scrollIntoView();0"); await shot(t, 'saude-300' + (dark ? '-escuro' : ''));
    }
    await go(t, 'settings'); await t.eval("settingsMemberList.closest('details').open=true;settingsMemberList.scrollIntoView();0"); await shot(t, 'definicoes-300');
    ok(await t.eval("document.documentElement.scrollWidth<=innerWidth"), 'as Definições cabem em 300x400'); ok(!t.errors.length, 'sem erros de programa no ecrã pequeno', t.errors);
  } catch (e) { ok(false, 'erro no teste', String(e && e.stack || e)); } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})();
