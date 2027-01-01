// Compartir - Casa: only "+ Nova manutenção", no templates, and the maintenance made from templates before stays. Viaturas: tractor and lawn mower
// count hours of use instead of km and need no plate; a car goes on exactly as before.
// node compartir/testes/casa-viaturas.js <pocketbase>       Only invented data. COMPARTIR_FOTOS=<folder> also saves pictures.
'use strict';
const path = require('path'), { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 600))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8129)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Um', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const l = await s.login('Um', 'Maria', 'senha-teste-1'), a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, l.token)).json;
    const load = async (w, h) => {
      const p = await b.page({ width: w, height: h, scale: 2 });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))})` });
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(2500);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());window.__q=[];window.confirm=t=>{__q.push(t);return true};0"); return p;
    };
    const shot = async (p, name) => { if (process.env.COMPARTIR_FOTOS) { await pause(500); await p.shot(path.join(process.env.COMPARTIR_FOTOS, name + '.png')); } };
    let p = await load(390, 844);
    const text = sel => p.eval(`(document.querySelector(${JSON.stringify(sel)})||{innerText:''}).innerText`);
    const set = (id, v) => p.eval(`(()=>{const e=document.getElementById('${id}');e.value=${JSON.stringify(v)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    const click = async sel => { await p.eval(`document.querySelector(${JSON.stringify(sel)}).click();0`); await pause(350); };

    // ---- Casa: maintenance made from templates in the version before
    await p.eval(`(()=>{const t=finTodayIso();finance.homes=[{id:'casa1',name:'Casa',mode:'own',type:'house',modules:['meters','maintenance','garden'],rent:{},own:{loan:{}},created:t}];
      houseMaintenance=[['w1','gutter','🍂','Limpar as calhas'],['w2','g_hedge','🌳','Podar a sebe'],['w3','meters','📟','Fazer a leitura dos contadores']].map(([id,tpl,icon,title])=>({id,tpl,icon,title,months:12,lead:0,active:true,assignedMemberIds:[],rotate:'',next:vtAddDays(t,40),nextSet:t}));persistState();setView('home');hsOpen('maintenance')})()`); await pause(800);
    let t = await text('#houseSection');
    ok(t.includes('Limpar as calhas') && t.includes('Fazer a leitura dos contadores'), 'as manutenções criadas a partir de modelos continuam lá', t);
    ok(!/modelos/i.test(t) && !(await p.eval("document.querySelectorAll('[data-hsact=maint-tpl]').length")) && t.includes('+ Nova manutenção'), 'sem modelos; só o botão + Nova manutenção', t); await shot(p, 'casa-manutencao');
    await click('[data-hsact="maint-edit"][data-id="w1"]'); await set('hswMonths', '6'); await click('#hsMaintSave');
    ok(await p.eval("(m=>m.months===6&&m.tpl==='gutter'&&m.title.includes('calhas'))(houseMaintenance.find(m=>m.id==='w1'))"), 'uma manutenção antiga pode ser mudada e guardada');
    await click('#hsHeaderBtn'); await set('hswTitle', 'Limpar a chaminé'); await shot(p, 'casa-nova'); await click('#hsMaintSave');
    ok((await text('#houseSection')).includes('Limpar a chaminé'), 'uma nova fica na lista');
    await p.eval("hsOpen('garden');0"); await pause(500); t = await text('#houseSection');
    ok(t.includes('Podar a sebe') && t.includes('+ Nova manutenção') && !(await p.eval("document.querySelectorAll('[data-hsact=maint-tpl]').length")), 'o mesmo no jardim, com a manutenção antiga do jardim', t);

    // ---- Viaturas
    await p.eval("setView('vehicles');0"); await pause(500);
    const create = async (kind, name, fill = {}) => { await p.eval(`fzOpenVehicleModal(null,'car');0`); await pause(300); await click(`#fzvKinds [data-kind=${kind}]`); await set('fzvName', name); for (const [k, v] of Object.entries(fill)) await set(k, v); };
    await create('tractor', 'Trator da quinta', { fzvSvcKm: '100', fzvSvcDate: await p.eval("vtAddDays(finTodayIso(),-60)"), fzvSvcOdo: '1.234,5' });
    const form = await p.eval("(v=>({plate:v('fzvPlate'),svc:v('fzvSvcKm'),odo:v('fzvOdoStart'),hu:document.getElementById('fzvHuDue_m')?.checkVisibility()}))(id=>{const e=document.getElementById(id);return [e.checkVisibility(),document.querySelector('label[for='+id+']').textContent,e.nextElementSibling?.textContent]})");
    ok(form.plate[0] && form.plate[1] === 'Matrícula (opcional)' && form.svc[2] === 'h' && form.odo[1] === 'horas na compra' && form.odo[2] === 'h' && !form.hu && await p.eval("fzModalState.draft.drive==='diesel'"), 'trator: matrícula opcional e horas no formulário', form); await shot(p, 'trator-novo');
    await click('#fzvSave'); ok(await p.eval("(v=>v&&v.kind==='tractor'&&v.plate===''&&v.service.km===100&&v.service.lastOdo===1234.5)(finance.vehicles[0])"), 'o trator guarda sem matrícula; 1.234,5 são 1234,5 horas', await p.eval('finance.vehicles[0]'));
    await create('mower', 'Corta-relva'); ok(!(await p.eval("document.getElementById('fzvPlate').checkVisibility()")), 'corta-relva: nem pede matrícula'); await click('#fzvSave');
    ok(await p.eval("finance.vehicles.length===2&&finance.vehicles[1].kind==='mower'"), 'o corta-relva guarda');
    // entries through the form
    const entry = async (vid, type, days, odo, more = {}) => { await p.eval(`fzOpenLogModal({vehicleId:finance.vehicles[${vid}].id,type:'${type}'});0`); await pause(300); await set('fzlDate', await p.eval(`vtAddDays(finTodayIso(),${days})`)); await set('fzlOdo', odo); for (const [k, v] of Object.entries(more)) await set(k, v); };
    await entry(0, 'refuel', -50, '1240', { fzlQty: '40', fzlPrice: '1,5' }); ok((await p.eval("document.querySelector('label[for=fzlOdo]').textContent+'|'+document.querySelector('#fzlOdo').nextElementSibling.textContent")) === 'Horas de uso|h', 'o registo pede horas de uso');
    const leftover = await p.eval("[...document.querySelectorAll('#fzModal .hidden')].filter(e=>e.checkVisibility()).map(e=>e.id||e.className).join()"); ok(!leftover, 'no abastecimento não sobram campos de inspeção nem de pneus', leftover); await click('#fzlSave');
    await entry(0, 'refuel', -10, '1250,5', { fzlQty: '52,5', fzlPrice: '1,5' }); await shot(p, 'trator-registo'); await click('#fzlSave');
    await entry(0, 'km', -1, '1.330'); await click('#fzlSave');
    ok(await p.eval("finance.vehicleLog.map(l=>l.odo).sort().join()") === '1240,1250.5,1330', 'horas guardadas certas (1250,5 e 1.330)', await p.eval("finance.vehicleLog.map(l=>l.odo)"));
    t = await text('#vehiclesSection');
    ok(/5,0 l\/h/.test(t) && /1330 h/.test(t) && !/\bkm\b|quil/i.test(t), 'ficha do trator: 1330 h, 5,0 l/h e nenhum quilómetro', t); await shot(p, 'trator-ficha');
    ok(/faltam 4,5 h/.test(t), 'a revisão conta em horas: faltam 4,5 h', t);
    await p.eval("__q.length=0;0"); await entry(0, 'km', 0, '900'); await click('#fzlSave'); ok((await p.eval("__q.join()")).includes('horas não combinam'), 'avisa se as horas recuarem'); await p.eval("(()=>{finance.vehicleLog=finance.vehicleLog.filter(l=>l.odo!==900);persistState()})()");
    // a car as before
    await create('car', 'Carro', { fzvPlate: 'AA-01-BB' }); await click('#fzvSave'); await entry(2, 'refuel', -60, '10.000', { fzlQty: '40', fzlPrice: '1,7' }); await click('#fzlSave'); await entry(2, 'refuel', -10, '10.800', { fzlQty: '48', fzlPrice: '1,7' }); await click('#fzlSave');
    t = await text('#vehiclesSection'); ok(/10\s800 km/.test(t) && /6,0 l\/100 km/.test(t) && t.includes('AA-01-BB'), 'o carro continua em quilómetros, com 6,0 l/100 km', t);
    ok(await p.eval("homeDoorBtn.innerText.includes('Voltar')&&document.querySelector('[data-fzact=back]').getBoundingClientRect().width<=1"), 'dentro da viatura só a porta volta atrás'); await p.eval("homeDoorBtn.click();0"); await pause(300); t = await text('#vehiclesSection'); ok(t.includes('1330 h') && /10\s800 km/.test(t), 'lista com horas e quilómetros, cada um na sua', t); await shot(p, 'viaturas-lista');
    await p.eval("fzTab='balance';fzBalPeriod='12m';renderVehicles();0"); await pause(300); t = await text('#vehiclesSection'); ok(/800 km/.test(t) && !/8\d\d,|890 km|1\.6\d\d km/.test(t), 'o balanço não soma horas com quilómetros', t); await shot(p, 'viaturas-balanco');
    await p.eval("fzTab='calculators';renderVehicles();0"); await pause(300); ok(!(await p.eval("document.getElementById('fzToolVehicleSel').innerText")).includes('Trator'), 'as calculadoras de quilómetros só oferecem o carro');
    // changing the kind asks first
    await p.eval("fzTab='list';__q.length=0;fzOpenVehicleModal(finance.vehicles[2].id);0"); await pause(300); await click('#fzvKinds [data-kind=tractor]'); await p.eval("window.confirm=t=>{__q.push(t);return false};0"); await click('#fzvSave');
    ok(await p.eval("__q.length===1&&finance.vehicles[2].kind==='car'"), 'mudar um carro com leituras para trator pergunta primeiro'); await p.eval("fzCloseModal();0");
    await pause(2500); const errors = [...p.errors];
    // everything still there after opening the app again, on a small phone
    p = await load(300, 400); await p.eval("setView('vehicles');0"); await pause(700);
    ok(await p.eval("finance.vehicles.map(v=>v.kind).join()==='tractor,mower,car'&&finance.vehicleLog.length===5&&houseMaintenance.length===4&&houseMaintenance.filter(m=>m.tpl).length===3"), 'ao voltar a abrir está tudo guardado no servidor');
    ok(await p.eval("document.documentElement.scrollWidth<=innerWidth"), 'cabe no ecrã de 300x400');
    await p.eval("fzOpenVehicleModal(finance.vehicles[0].id);0"); await pause(400); ok(await p.eval("document.getElementById('fzvSvcOdo').value==='1234.5'||document.getElementById('fzvSvcOdo').value==='1234,5'"), 'reabrir o trator mostra as mesmas horas', await p.eval("document.getElementById('fzvSvcOdo').value")); await click('#fzvSave');
    ok(await p.eval("finance.vehicles[0].service.lastOdo===1234.5"), 'guardar outra vez não as altera'); await shot(p, 'trator-pequeno');
    errors.push(...p.errors); ok(!errors.length, 'sem erros na consola', errors);
  } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
