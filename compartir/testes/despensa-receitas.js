// Compartir - the Despensa and Receitas pages on two phones: search beside "Filtrar", what runs out or expires on top, one plain row per article and
// recipe, "+ Artigo" and "+ Receita" at the bottom right, and nothing already saved changes by looking at it.
// node compartir/testes/despensa-receitas.js <pocketbase>       Only invented data. COMPARTIR_FOTOS=<folder> also saves pictures.
'use strict';
const path = require('path'), { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 700))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8131)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Um', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const l = await s.login('Um', 'Maria', 'senha-teste-1'), a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, l.token)).json;
    const load = async (w, h, dark) => {
      const p = await b.page({ width: w, height: h, scale: 2 });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))});window.__errs=[];addEventListener('error',e=>__errs.push(e.message))` });
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(2500);
      await p.eval(`document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());${dark ? "document.documentElement.classList.add('dark');" : ''}0`); return p;
    };
    const go = async (p, v) => { await p.eval(`setView('${v}');0`); await pause(400); };
    const shot = async (p, name) => { if (process.env.COMPARTIR_FOTOS) { await pause(500); await p.shot(path.join(process.env.COMPARTIR_FOTOS, name + '.png')); } };
    const click = async (p, sel) => { await p.eval(`document.querySelector(${JSON.stringify(sel)}).click();0`); await pause(250); };
    const names = (p, root) => p.eval(`[...document.querySelectorAll('${root} .item-row .task-title')].map(e=>e.textContent).join()`);
    const sees = (p, sel) => p.eval(`document.querySelector(${JSON.stringify(sel)}).checkVisibility()`);
    // everything to tap inside the screen and at least 40 px, texts not cut, the last row not under the round button
    const layout = (p, sec, scroll) => p.eval(`(()=>{const S=document.querySelector('${sec}'),out=[];S.querySelectorAll('button,select,input,[role=button]').forEach(e=>{if(!e.checkVisibility()||e.closest('[id$=Slider]'))return;const q=e.getBoundingClientRect();
      if(q.height<36||q.width<36||q.left<-1||q.right>innerWidth+1)out.push((e.id||e.className)+' '+Math.round(q.left)+'-'+Math.round(q.right)+' '+Math.round(q.width)+'x'+Math.round(q.height));if(e.tagName==='BUTTON'&&e.scrollWidth>e.clientWidth+1)out.push('cortado '+(e.id||e.className))});
      const L=document.querySelector('${scroll}');if(L.scrollWidth>L.clientWidth)out.push('desliza para o lado');L.scrollTop=1e6;const last=[...S.querySelectorAll('.item-row')].pop().getBoundingClientRect(),f=S.querySelector('.task-fab').getBoundingClientRect();if(last.bottom>f.top+1)out.push('última linha tapada');L.scrollTop=0;
      if(document.documentElement.scrollWidth>innerWidth)out.push('página larga');return out})()`);

    const m = await load(390, 844);
    // ---- Despensa
    await go(m, 'pantry');
    ok(/vazia/.test(await m.eval("document.getElementById('pantryEmpty').innerText")), 'despensa vazia: diz que está vazia'); await click(m, '#pantryEmpty button');
    ok(await sees(m, '#pantryItemModal'), 'o botão do meio abre um artigo novo'); await m.eval("document.getElementById('pantryItemModal').classList.add('hidden');0");
    await m.eval(`(async()=>{const d=n=>{const x=new Date();x.setDate(x.getDate()+n);return isoDate(x)},L=pantryLocations[0].id,L2=pantryLocations[1].id,C=pantryCategories.map(c=>c.id);
      pantryItems=[['Leite',1,'pacote',C[1],L2,'',d(1)],['Arroz',0.5,'kg',C[0],L,1,''],['Atum em lata',6,'latas',C[0],L,'',d(200)],['Azeite virgem extra da avó',2,'garrafas',C[0],L,'',''],['Massa',3,'pacotes',C[2],L2,'','']].map(([name,qty,unit,category,location,minQty,bestBefore],i)=>({id:'p'+i,name,qty,unit,category,location,minQty,bestBefore,note:'',stores:[],barcodes:[],updatedAt:Date.now()}));pantryCommit();renderPantry();
      const r=(id,title,cat,min,x)=>({id,title,categories:[cat],ingredients:['200 g de batata'],steps:['Cozer'],prepTime:min,cookTime:0,servings:4,tools:[],image:null,...x});window.__cats=activeCategories();
      recipes=[r('r1','Bacalhau à Brás',__cats[0],40),r('r2','Caldo verde',__cats[1],35),r('r3','Arroz de pato à moda da minha avó',__cats[0],90),r('r4','Mousse de chocolate',__cats[1],20,{image:'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'})];persistState();await flushOutbox()})()`); await pause(600);
    const heads = await m.eval("[...document.querySelectorAll('#pantryList .task-group')].map(e=>e.textContent).join('|')");
    ok(/^A acabar ou a vencer · 2\|/.test(heads) && (await names(m, '#pantryList')).startsWith('Leite,Arroz,'), 'primeiro o que acaba ou vence, depois os outros por grupos', [heads, await names(m, '#pantryList')]);
    ok(await m.eval("document.querySelectorAll('#pantryList .item-row').length") === 5, 'cada artigo aparece uma só vez');
    const late = await m.eval("[...document.querySelectorAll('#pantryList .is-late')].map(e=>e.textContent).join('|')"); ok(/amanhã/i.test(late) && /Abaixo do mínimo/.test(late), 'diz porquê', late);
    ok(!(await sees(m, '#pantryFilters')), 'os filtros estão fechados'); await shot(m, 'despensa');
    await click(m, '[data-id=p4] .pantry-plus'); ok(await m.eval("Number(pantryItems.find(p=>p.id==='p4').qty)") === 4, 'o + junta um'); await click(m, '[data-id=p4] .pantry-minus'); ok(await m.eval("Number(pantryItems.find(p=>p.id==='p4').qty)") === 3, 'o − tira um');
    await click(m, '[data-id=p4] .pantry-open'); ok(await sees(m, '#pantryItemModal'), 'tocar no nome abre o artigo'); await m.eval("document.getElementById('pantryItemModal').classList.add('hidden');0");
    await click(m, '#pantryFilterBtn'); ok(await sees(m, '#pantryLowToggle') && await sees(m, '#pantryLocationFilter'), 'Filtrar abre os filtros'); await click(m, '#pantryLowToggle');
    ok(await names(m, '#pantryList') === 'Arroz' && await m.eval("document.getElementById('pantryFilterBtn').textContent") === 'Filtrar (1)', 'A acabar: só o arroz, e o botão diz (1)', await names(m, '#pantryList')); await shot(m, 'despensa-filtro');
    await click(m, '#pantryFilterBtn'); ok(!(await sees(m, '#pantryFilters')) && (await names(m, '#pantryList')).split(',').length === 5, 'fechar volta a mostrar tudo');
    await click(m, '#pantryFilterBtn'); for (const g of ['location', 'alpha', 'expiry', 'category']) { await click(m, `[data-pgroup=${g}]`); ok(await m.eval("document.querySelectorAll('#pantryList .item-row').length") === 5, 'ordenar por ' + g + ' mostra os 5 artigos'); } await click(m, '#pantryFilterBtn');
    await m.eval("(e=>{e.value='atum';e.dispatchEvent(new Event('input'))})(document.getElementById('pantrySearchInput'));0"); ok(await names(m, '#pantryList') === 'Atum em lata', 'procurar'); await m.eval("(e=>{e.value='';e.dispatchEvent(new Event('input'))})(document.getElementById('pantrySearchInput'));0");
    await click(m, '#openPantryItemBtn'); ok(await sees(m, '#pantryItemModal'), '+ Artigo abre um artigo novo'); await m.eval("document.getElementById('pantryItemModal').classList.add('hidden');0");
    await click(m, '#openPantryCookBtn'); ok(await sees(m, '#pantryCookModal'), 'O que cozinhar? continua a abrir'); await m.eval('closePantryCook();0');

    // ---- Receitas
    await go(m, 'recipes');
    ok((await names(m, '#recipeList')).split(',').length === 4 && await sees(m, '#openRecipeModalBtn') && !(await sees(m, '#recipeFilters')), 'quatro receitas, + Receita à vista, filtros fechados', await names(m, '#recipeList'));
    ok(/35/.test(await m.eval("[...document.querySelectorAll('#recipeList .item-row')].find(e=>e.textContent.includes('Caldo')).querySelector('.task-sub').textContent")), 'categoria e tempo por baixo do nome'); await shot(m, 'receitas');
    await m.eval("[...document.querySelectorAll('#recipeList .item-row')].find(e=>e.textContent.includes('Caldo')).querySelector('.recipe-fav-btn').click();0"); await pause(200);
    ok(await m.eval("isRecipeFavorite('r2')") && await sees(m, '#recipeList'), 'o coração marca a favorita sem abrir a receita');
    await click(m, '#recipeFilterBtn'); await click(m, '#recipeFavoritesToggle'); ok(await names(m, '#recipeList') === 'Caldo verde' && await m.eval("document.getElementById('recipeFilterBtn').textContent") === 'Filtrar (1)', 'filtrar favoritas');
    await m.eval("(e=>{e.value='vegan';e.dispatchEvent(new Event('change'))})(document.getElementById('rpDietFilter'));0"); ok(await m.eval("document.getElementById('recipeFilterBtn').textContent") === 'Filtrar (2)', 'a dieta também conta'); await shot(m, 'receitas-filtro');
    await click(m, '#recipeFilterBtn'); ok((await names(m, '#recipeList')).split(',').length === 4, 'fechar volta a mostrar todas');
    await click(m, '[data-source=public]'); ok(await m.until("/pública|partilh/i.test(document.getElementById('emptyRecipes').innerText)", 5000), 'as receitas públicas continuam a um toque', await m.eval("document.getElementById('emptyRecipes').innerText")); await click(m, '[data-source=own]');
    await m.eval("document.querySelector('#recipeList .item-main').click();0"); await pause(300);
    ok(await sees(m, '#recipeDetailView') && !(await sees(m, '#openRecipeModalBtn')) && await sees(m, '#recipeDetailEditBtn') && await sees(m, '#recipeDetailPlanBtn') && await sees(m, '#recipeDetailDeleteBtn'), 'dentro da receita: Planear, Editar e Eliminar, sem o botão + Receita'); await click(m, '#recipeDetailBackBtn');
    ok(await sees(m, '#openRecipeModalBtn'), 'voltar traz o + Receita'); await click(m, '#openRecipeModalBtn'); ok(await sees(m, '#recipeModal'), '+ Receita abre uma receita nova'); await m.eval("document.getElementById('recipeModal').classList.add('hidden');0");
    await go(m, 'tasks'); ok(!(await sees(m, '#openRecipeModalBtn')), 'o + Receita não aparece noutras páginas');

    // ---- the tiny phone, light and dark: also what the server kept
    await m.eval('flushOutbox()'); const t = await load(300, 400); ok(await t.until("pantryItems.length===5&&recipes.length===4", 9000), 'noutro telemóvel estão os mesmos 5 artigos e 4 receitas');
    for (const [p, w] of [[m, '390x844'], [t, '300x400']]) for (const [v, sec, scroll, btn] of [['pantry', '#pantrySection', '#pantrySection .task-scroll', '#pantryFilterBtn'], ['recipes', '#recipeSection', '#recipeListContainer', '#recipeFilterBtn']]) {
      await go(p, v); let x = await layout(p, sec, scroll); ok(!x.length, `${v} ${w}: tudo cabe, nada tapado`, x); if (p === t) await shot(p, v + '-pequeno');
      await click(p, btn); x = await layout(p, sec, scroll); ok(!x.length, `${v} ${w}: com os filtros abertos também`, x); if (p === t) await shot(p, v + '-pequeno-filtro'); await click(p, btn);
    }
    await m.eval("document.documentElement.classList.add('dark');0"); for (const v of ['pantry', 'recipes']) { await go(m, v); await shot(m, v + '-escuro'); }
    const e = [await m.eval('__errs'), await t.eval('__errs')].flat(); ok(!e.length, 'sem erros na página', e);
  } catch (e) { ok(false, 'erro no teste', String(e && e.stack || e)); } finally { await b.close(); await s.stop(); }
  console.log(`\n${n - bad}/${n}`); process.exit(bad ? 1 : 0);
})();
