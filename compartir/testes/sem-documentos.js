// Compartir - the page Documents was removed: every page still works, receipts still open, stored documents are kept.
// node compartir/testes/sem-documentos.js <pocketbase>       Only invented data.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const READY = "typeof ntStarted !== 'undefined' && ntStarted === true", pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 600))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8128)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const f = await s.login('Exemplo', 'Maria', 'senha-teste-1');
    const a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, f.token)).json, fam = a.record.family;
    const d = new FormData();   // a document from the time when the page existed
    for (const [k, v] of Object.entries({ family: fam, created_by: a.record.id, title: 'Guardado antes', category: 'other', size: '4' })) d.append(k, v);
    d.append('files', new Blob(['%PDF-1.4 antigo'], { type: 'application/pdf' }), 'antigo.pdf');
    const doc = (await s.call('POST', '/api/collections/documents/records', d, a.token)).json;
    const load = async (cfg, url = '/') => {
      const p = await b.page(cfg);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('pocketbase_auth', ${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))});localStorage.setItem('pinn.documents','[]')}catch(e){}` });
      await p.send('Page.navigate', { url: s.base + url }); ok(await p.until(READY), 'a app abre em ' + url); await pause(2500); return p;
    };
    const p = await load({ width: 390, height: 844 });
    ok(!(await p.eval("document.querySelector('[data-view=\"documents\"],#documentsSection')")), 'não há página nem botão Documentos');
    const views = await p.eval("[...new Set([...document.querySelectorAll('.nav-item[data-view]')].map(e=>e.dataset.view))]");
    for (const v of views) { const e = p.errors.length; await p.eval(`setView('${v}');0`); await pause(350); ok(p.errors.length === e, 'abre sem erros: ' + v, p.errors.slice(e)); }
    await p.eval("setView('documents');0"); await pause(300);
    ok(views.includes(await p.eval('currentView')), 'um atalho antigo para Documentos abre outra página', await p.eval('currentView'));
    // Home and vehicles with links from before
    await p.eval(`finance.homes=[{id:'h1',name:'Casa',mode:'rent',docLinks:['${doc.id}']}];finance.homeLog=[{id:'l1',home:'h1',type:'invoice',title:'Sofá',date:'2026-01-02',amount:10,docLinks:['${doc.id}']}];finance.homeDefects=[{id:'d1',home:'h1',title:'Torneira',docLinks:['${doc.id}']}];finance.vehicles=[{id:'v1',name:'Carro',kind:'car',docLinks:['${doc.id}']}];0`);
    for (const [t, c] of Object.entries({
      'Casa, todos os separadores': "setView('home');for(const t of ['overview','defects','costs','meters','maintenance','garden']){hsTab=t;renderHouse();}",
      'editar casa': "hsOpenHomeModal('h1')", 'editar fatura': "hsOpenLogModal('l1')", 'editar avaria': "hsOpenDefectModal('d1')", 'nova avaria': 'hsOpenDefectModal()',
      'ver viatura': "setView('vehicles');fzOpenVehicle('v1')", 'editar viatura': "fzOpenVehicleModal('v1')", 'novo registo da viatura': "fzOpenLogModal({vehicleId:'v1'})",
    })) { const e = p.errors.length; let x = ''; try { await p.eval(c + ';0'); } catch (er) { x = er.message; } await pause(350); ok(!x && p.errors.length === e, t + ' sem erros', [x, p.errors.slice(e)]); }
    ok(await p.eval("(()=>{hsOpenDefectModal('d1');hsSaveDefect();return JSON.stringify(finance.homeDefects[0].docLinks)})()") === JSON.stringify([doc.id]), 'guardar uma avaria antiga não apaga a ligação ao documento');
    // a receipt in Finance
    await p.eval("setView('finance');0"); await pause(300);
    const up = await p.eval(`(async()=>{const c=document.createElement('canvas');c.width=c.height=20;const blob=await new Promise(r=>c.toBlob(r,'image/png'));await finUploadDoc(new File([blob],'talao.png',{type:'image/png'}),'expense:e1','invoice');await loadFinDocs(true);const d=finDocsFor('expense:e1')[0];if(!d)return 'sem registo';const l=document.createElement('a');l.className='fin-doc-link';l.dataset.doc=d.id;l.href='#';document.body.appendChild(l);l.click();return ''})()`).catch(e => e.message);
    ok(!up && await p.until("fileViewerOpen()&&(document.querySelector('#fileViewerStage img')||{}).naturalWidth===20", 8000), 'o comprovativo de uma despesa abre', up);
    await p.eval("document.getElementById('fileViewerCloseBtn').click();0"); ok(!(await p.eval('fileViewerOpen()')), 'e fecha no X');
    ok(await p.eval("localStorage.getItem('pinn.documents')") === null, 'a cópia local da função retirada é apagada');
    ok(!p.failed.length && !p.requests.filter(q => q.status === 404 && q.url.startsWith(s.base)).length, 'nenhum ficheiro em falta', p.requests.filter(q => q.status === 404).map(q => q.url));
    ok(!p.errors.length, 'sem erros de programa', p.errors);
    const q = await load({ width: 320, height: 640 }, '/?document=' + doc.id); ok(!q.errors.length, 'um aviso antigo de documento não dá erro', q.errors);
    // the stored document
    const list = await s.call('GET', `/api/pinn/export/collection?family=${fam}&name=documents`, undefined, a.token); ok(list.text.includes('Guardado antes'), 'o documento antigo continua na exportação', list.text);
    const file = await s.call('GET', `/api/pinn/export/file?family=${fam}&collection=documents&record=${doc.id}&name=${doc.files[0]}`, undefined, a.token); ok(file.text.includes('antigo'), 'com o ficheiro', file.text);
    await s.call('POST', '/api/pinn/families/create', { name: 'Outra', adminName: 'Rita', adminPassword: 'senha-teste-3' }, main.token);
    const o = await s.login('Outra', 'Rita', 'senha-teste-3');
    for (const who of [fam, o.user.family]) { const r = await s.call('GET', `/api/pinn/export/file?family=${who}&collection=documents&record=${doc.id}&name=${doc.files[0]}`, undefined, o.token); ok(r.status >= 400 && !r.text.includes('antigo'), 'outra família não o consegue exportar', [r.status, r.text]); }
    ok((await s.call('GET', `/api/files/documents/${doc.id}/${doc.files[0]}`)).status >= 400, 'e continua privado');
    ok(!(await s.call('GET', '/api/pinn/documents/check', undefined, a.token)).json, 'o endereço do servidor da função retirada já não existe');
  } finally { await b.close(); await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas\nSEM DOCUMENTOS: ${bad ? 'FALHOU' : 'OK'}`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
