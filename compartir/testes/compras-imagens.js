// Compartir - pictures on the shopping lists: who sees and deletes them (server), published several at once or pasted into the gallery,
// failures and repeats, still there after a restart and on another device; the products are never touched.
// node compartir/testes/compras-imagens.js <pocketbase>       Only invented data. COMPARTIR_FOTO=<path> keeps pictures.
'use strict';
const { start } = require('./servidor'), { open, purple } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 700))); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8173)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword), who = {}, U = '/api/pinn/shopping/images';
    const account = async (fam, u, pw) => { const l = await s.login(fam, u, pw), j = (await s.call('POST', '/api/pinn/password', { oldPassword: pw, newPassword: pw + '-2' }, l.token)).json; who[u] = { token: j.token, record: j.record }; };
    for (const [fam, adm] of [['Exemplo', 'Ana'], ['Outra', 'Zé']]) { await s.call('POST', '/api/pinn/families/create', { name: fam, adminName: adm, adminPassword: 'senha-teste-1' }, main.token); await account(fam, adm, 'senha-teste-1'); }
    for (const u of ['Rui', 'Bia']) { await s.call('POST', '/api/pinn/users/create', { username: u, password: 'senha-membro-1', role: 'member' }, who.Ana.token); await account('Exemplo', u, 'senha-membro-1'); }
    const add = (u, list, client, data = PNG) => { const d = new FormData(); d.append('list', list); d.append('client', client); if (data) d.append('image', new Blob([data], { type: 'image/png' }), 'a.png'); return s.call('POST', U, d, who[u] && who[u].token); };
    const list = async u => (await s.call('GET', U, undefined, who[u].token)).json.images, del = (u, id) => s.call('POST', U + '/delete', { id }, who[u].token), file = (u, id) => s.call('GET', U + '/file?id=' + id, undefined, u && who[u].token);
    const one = (await add('Rui', 'store-lidl', 'imagem-rui-1')).json.image;
    ok(one && one.canDelete && (await add('Rui', 'store-lidl', 'imagem-rui-1')).json.image.id === one.id && (await list('Ana')).length === 1, 'a imagem fica guardada; repetir o envio não a duplica');
    ok((await add('Rui', 'store-lidl', 'imagem-falsa', Buffer.from('<svg/>'))).status === 400 && (await add('Rui', 'store-lidl', 'imagem-vazia', null)).status === 400 && (await add('Rui', '../x', 'imagem-lista')).status === 400, 'recusado: ficheiro que não é imagem, sem ficheiro, lista inválida');
    ok((await file('Bia', one.id)).status === 200 && (await file('Zé', one.id)).status === 404 && (await file(null, one.id)).status === 401 && !(await list('Zé')).length, 'só a família abre a imagem');
    ok((await del('Bia', one.id)).status === 403 && (await del('Zé', one.id)).status === 404 && (await list('Ana'))[0].canDelete && !(await list('Bia'))[0].canDelete, 'só quem a pôs ou um administrador a elimina');
    const load = async (u, cfg) => {
      const p = await b.page(cfg);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify(who[u]))});window.confirm=()=>true` });
      await p.send('Page.navigate', { url: s.base + '/' }); if (!await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000)) throw new Error('a app não abriu'); await pause(2000);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());setView('lists');0"); await pause(600); return p;
    };
    const p = await load('Ana', { width: 390, height: 844 }), strip = (q = p) => q.eval("[...document.querySelectorAll('#shoppingImages li')].map(e=>e.innerText.trim()).join()");
    await p.eval("shoppingItems=[{id:'i1',name:'Leite',qty:'1',listId:'store-aldi',done:false,createdAt:Date.now()}];persistState();renderShoppingList();0");
    ok(await p.until("/Foto das promoções\\s*1 fotografia/.test(shoppingMenu.innerText)", 8000), 'o menu das Compras diz quantas fotografias há', await p.eval('shoppingMenu.innerText'));
    await p.eval("shoppingPhotosBtn.click();0");
    ok(await p.until("[...document.querySelectorAll('#shoppingImages img')].some(i=>i.naturalWidth>0)", 8000) && await strip() === 'Hoje · Rui' && await p.eval("pageTitle.textContent==='Foto das promoções'&&homeDoorBtn.innerText.includes('Voltar')"), 'a galeria mostra a fotografia com o dia e a pessoa, sem loja', await strip());
    ok(await p.eval("document.querySelector('.si-add').getBoundingClientRect().bottom<=document.querySelector('.si-grid').getBoundingClientRect().top&&!shoppingAddBar.checkVisibility()"), 'Adicionar fotografias está em cima');
    const FILE = "new Promise(r=>{const c=document.createElement('canvas');c.width=2000;c.height=1000;const x=c.getContext('2d');x.fillStyle='#3b7';x.fillRect(0,0,2000,1000);c.toBlob(b=>r(new File([b],'captura.png',{type:'image/png'})),'image/png')})";
    const two = `(async()=>siPreview([await ${FILE},await ${FILE}]))()`;
    await p.eval(two); await p.until("!!document.getElementById('siSend')", 8000);
    ok(await p.eval("document.querySelectorAll('.si-pre .si-big').length===2&&document.querySelector('.si-big').naturalWidth===1600&&!document.querySelector('#fzModal2Body select')&&/Publicar/.test(siSend.textContent)"), 'várias de uma vez: pré-visualização e Publicar, sem escolher loja'); const lilac = await p.eval(purple('fzModal2Body')); ok(!lilac.length, 'sem roxo ao anexar', lilac); if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-imagem-prever.png');
    await p.eval("siCancel.click();0"); await pause(200); ok((await list('Ana')).length === 1, 'Cancelar não publica');
    await p.eval(two); await p.until("!!document.getElementById('siSend')", 8000); await p.eval("__f=apiFetch;__n=0;apiFetch=async(...a)=>{if(++__n>1)throw new TypeError('offline');return __f(...a)};siSend.click();0"); await p.until("!siErr.classList.contains('hidden')", 8000);
    ok(await p.eval("/Sem ligação/.test(siErr.textContent)&&!siSend.disabled&&shoppingItems.length===1&&document.querySelectorAll('.si-pre .si-big').length===1") && (await list('Ana')).length === 2, 'sem ligação a meio: a primeira ficou, a outra espera por nova tentativa'); await p.eval("apiFetch=__f;siSend.click();siSend.click();0"); await p.until("document.getElementById('fzModal2').classList.contains('hidden')", 8000); await pause(300);
    ok((await list('Ana')).length === 3 && (await strip()) === 'Hoje · Ana,Hoje · Ana,Hoje · Rui', 'cada uma publicada uma só vez', await strip());
    await p.eval("siPreview([new File(['x'],'x.png',{type:'image/png'})]);0"); await pause(400); ok(await p.eval("document.getElementById('fzModal2').classList.contains('hidden')"), 'uma imagem estragada é recusada');
    await p.eval(`(async()=>{const d=new DataTransfer();d.items.add(await ${FILE});document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true,cancelable:true}))})();0`); ok(await p.until("!!document.getElementById('siSend')", 5000), 'colar abre a pré-visualização'); await p.eval("siCancel.click();0");
    await p.eval('flushOutbox()'); await pause(800); await s.restart(); await pause(1500);
    await Promise.all([['300x400', { width: 300, height: 400 }, 1], ['computador', { width: 1280, height: 800, mobile: false }, 0]].map(async ([name, cfg, dark]) => {
      const q = await load('Bia', cfg); if (dark) await q.eval("document.documentElement.classList.add('dark');0"); await q.eval("shoppingPhotosBtn.click();0");
      ok(await q.until("document.querySelectorAll('#shoppingImages li').length===3&&[...document.querySelectorAll('#shoppingImages img')].every(i=>i.naturalWidth>0)", 9000), name + ': depois de reiniciar e noutro aparelho estão lá todas', await strip(q)); ok(await q.eval("shoppingItems.length===1&&shoppingItems[0].name==='Leite'"), name + ': os produtos continuam');
      await q.eval("document.querySelector('#shoppingImages [data-si]').click();0"); await q.until("document.querySelector('.si-big')?.naturalWidth>0", 5000); ok(await q.eval("!document.getElementById('siDel')"), name + ': a Bia não tem Eliminar');
      await q.eval("document.querySelector('.pic-big').click();0"); ok(await q.until("document.querySelector('.pic-view img')?.naturalWidth>0", 5000), name + ': tocar amplia'); await q.eval("document.querySelector('.pic-close').click();fzCloseModal2();0");
      ok(await q.eval("document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('#shoppingImages button')].every(e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.left>=0&&r.right<=innerWidth})"), name + ': cabe na largura, botões com 44'); if (process.env.COMPARTIR_FOTO) await q.shot(process.env.COMPARTIR_FOTO + '-galeria-' + cfg.width + '.png');
      ok(!q.errors.length, name + ': sem erros', q.errors);
    }));
    await p.eval(`siOpen(${JSON.stringify(one.id)});siDel.click();0`); await pause(900); ok((await list('Ana')).length === 2 && (await file('Ana', one.id)).status === 404 && await p.eval("shoppingItems.length===1"), 'a administradora elimina a imagem; os produtos ficam');
    ok(!p.errors.length, 'sem erros na página', p.errors);
  } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
