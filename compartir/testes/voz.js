// Compartir - adding by voice on the screen: listening, confirming, saving. Edge without a window has no speech recognition, so a stand-in "hears" the
// sentence the test gives it; what a real phone understands can only be tried on the phone. The sentences themselves: voz-frases.js
// node compartir/testes/voz.js <pocketbase>       Only invented data. COMPARTIR_FOTOS=<folder> also saves pictures.
'use strict';
const path = require('path'), { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 700))); };
const FAKE = `window.webkitSpeechRecognition=undefined;window.SpeechRecognition=class{start(){window.__rec=this;window.__log=(window.__log||[]).concat('start '+this.lang)}stop(){setTimeout(()=>this.onend&&this.onend(),30)}abort(){window.__log.push('abort')}};
  window.__hear=(t,end)=>{const r=window.__rec;r.onspeechstart&&r.onspeechstart();r.onresult({results:[[{transcript:t}]]});if(end!==false)r.onend()};window.__fail=e=>{const r=window.__rec;r.onerror({error:e});r.onend()};`;
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8129)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Um', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const l = await s.login('Um', 'Maria', 'senha-teste-1'), a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, l.token)).json;
    await s.call('POST', '/api/pinn/funds/settings', { name: 'Casa', all: true, split: false, members: [] }, a.token);
    const load = async (w, h, { fake = FAKE, more = '' } = {}) => {
      const p = await b.page({ width: w, height: h, scale: 2 });
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))});${more};${fake}` });
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(2500);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());0"); return p;
    };
    const tools = (p) => {
      const shot = async (name) => { if (process.env.COMPARTIR_FOTOS) { await pause(350); await p.shot(path.join(process.env.COMPARTIR_FOTOS, name + '.png')); } };
      const text = () => p.eval("(document.getElementById('vzModal')||{innerText:''}).innerText"), open = () => p.eval("!!document.getElementById('vzModal')&&!document.getElementById('vzModal').classList.contains('hidden')");
      const tap = async (act, i = 0) => { await p.eval(`document.querySelectorAll('#vzModal [data-vz=${act}]')[${i}].click();0`); await pause(150); };
      const mic = async (page) => { if (page && await p.eval('vzPage()') !== page) throw new Error('página ' + page); await p.eval("document.getElementById('vzBtn').click();0"); await pause(150); };
      const say = async (page, sentence) => { await mic(page); await p.eval(`__hear(${JSON.stringify(sentence)});0`); await pause(150); };
      const confirm = async (check, what) => { await tap('save'); const done = await p.until(check, 9000); await p.until("document.getElementById('vzModal').classList.contains('hidden')", 5000); ok(done && !(await open()), what, [done, await text(), await p.eval("JSON.stringify(taskRecords).slice(0,300)"), await p.eval("[...document.querySelectorAll('.fixed.inset-0:not(.hidden)')].map(e=>e.id+' '+e.innerText.slice(0,200))")]); };
      const go = async (v) => { await p.eval(`setView('${v}');0`); await pause(400); };
      return { shot, text, open, tap, mic, say, confirm, go };
    };
    const D = d => { const x = new Date(); x.setDate(x.getDate() + d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
    const seen = p => p.eval("[...document.querySelectorAll('#vzBtn')].filter(b=>b.checkVisibility()).length");
    const parts = [async () => {
    const p = await load(390, 844), t = tools(p);

    // ---- first time: explained, nothing is heard before the person agrees
    ok(await seen(p) === 1, 'o Menu tem o microfone no cabeçalho');
    await t.mic('');
    ok(/Google/.test(await t.text()) && !(await p.eval('window.__log')), 'na primeira vez explica a voz e ainda não ouve'); await t.shot('voz-aviso');
    await t.tap('start');
    ok((await p.eval('__log.join()')) === 'start pt-PT' && /A ouvir/.test(await t.text()), 'só depois começa a ouvir, em português de Portugal'); await t.shot('voz-ouvir');
    await p.eval("__hear('adicionar nova tarefa cortar',false);0"); ok(/“adicionar nova tarefa cortar”/.test(await t.text()), 'o texto aparece enquanto se fala');
    await p.eval("__hear('adicionar nova tarefa cortar a relva amanhã',false);0"); await t.shot('voz-texto'); await t.tap('done'); await pause(200);
    const x = await t.text(); ok(/Cortar a relva/.test(x) && /Amanhã/.test(x) && /Ainda não foi guardado/.test(x), 'Já está → pede confirmação', x); await t.shot('voz-confirmar');
    ok(await p.eval("taskRecords.length===0"), 'antes de Confirmar nada é guardado');
    await t.tap('close'); await pause(300); ok(!(await t.open()) && await p.eval("taskRecords.length===0"), 'Cancelar não guarda nada');

    // ---- every kind is saved by the page's own form
    await t.say('', 'adicionar nova tarefa cortar a relva amanhã'); ok(!/Google/.test(await t.text()), 'a explicação só aparece uma vez');
    await t.tap('edit'); await p.eval("(e=>{e.value='Cortar a relva toda'})(document.querySelector('#vzModal [data-vzf=\"0-0\"]'))"); await t.shot('voz-mudar');
    await t.confirm(`taskRecords.some(x=>x.title==='Cortar a relva toda'&&x.dueDate==='${D(1)}')`, 'tarefa, com o título mudado antes de confirmar');
    ok(await p.eval("currentView==='tasks'"), 'mostra a página onde ficou');
    await t.say('tasks', 'lavar o carro às 15 horas'); await t.confirm(`taskRecords.some(x=>x.title==='Lavar o carro'&&x.dueDate==='${D(0)}'&&JSON.stringify(x).includes('15:00'))`, 'na página Tarefas basta dizer a tarefa');
    await t.go('calendar'); await t.say('calendar', 'dentista amanhã às 15 horas');
    await t.confirm("events.some(e=>e.title==='Dentista'&&JSON.stringify(e).includes('15:00')&&JSON.stringify(e).includes('16:00'))", 'evento no Calendário, das 15 às 16');
    await t.go('lists'); await t.say('lists', 'leite, ovos e pão'); await t.shot('voz-compras'); await t.confirm("['leite','ovos','pão'].every(n=>shoppingItems.some(i=>i.name.toLowerCase()===n))", 'compras: três artigos separados');
    await t.go('board'); await t.say('board', 'pagar a água amanhã às 18 horas'); await t.confirm("pinboard.some(i=>/Pagar a água/.test(JSON.stringify(i)))", 'lembrete');
    ok(await p.eval(`(i=>new Date(i.remindAt||i.remind||0).getHours()===18||/18:00/.test(JSON.stringify(i)))(pinboard.find(i=>/Pagar a água/.test(JSON.stringify(i))))`), 'com aviso às 18 horas', await p.eval("pinboard.find(i=>/Pagar a água/.test(JSON.stringify(i)))"));
    await t.go('overview'); await t.say('', 'adicionar 3 latas de atum à despensa'); const no = await t.text(); ok(/Não pode adicionar aqui/.test(no) && await p.eval("!pantryItems.length"), 'a Despensa saiu: o ditado diz que não pode', no);
    await t.go('overview'); await t.say('', 'abre a despensa'); await pause(300); ok(await p.eval("currentView==='overview'"), '“abre a despensa” não abre nada'); await p.eval("vzClose();0");
    await p.eval("setView('family');famSetTab('health');0"); await pause(900); await t.say('health', '110 em jejum'); await t.shot('voz-glicemia'); await t.confirm("hgNow()&&hgNow().readings.some(r=>r.value===110&&/jejum/i.test(r.note||''))", 'glicemia, com a nota');
    await t.go('home'); await t.say('home', 'limpar os filtros de 5 em 5 meses'); await t.confirm("houseMaintenance.some(m=>/Limpar os filtros/.test(m.title)&&m.months===5)", 'manutenção da casa, também com um intervalo fora da lista');
    await t.go('wins'); await t.say('wins', 'hoje fui caminhar'); ok(/Pequena vitória/.test(await t.text()) && await p.eval("!(winsAll||[]).length"), 'vitória: confirma antes de guardar'); await t.confirm(`(winsAll||[]).some(w=>w.text==='Fui caminhar'&&w.date==='${D(0)}')&&currentView==='wins'`, 'pequena vitória');
    await t.go('library'); await t.say('library', 'adicionar o livro Os Maias'); await t.confirm("libItems.some(i=>i.kind==='book'&&i.title==='Os Maias')", 'livro na Biblioteca');
    await t.say('library', 'O Principezinho'); await t.confirm("libItems.some(i=>i.kind==='book'&&i.title==='O Principezinho')&&/O Principezinho/.test(document.getElementById('libList').innerText)", 'na Biblioteca basta dizer o título'); await t.shot('voz-livros');
    await t.go('alarm'); await t.say('alarm', 'acordar às 7 horas'); await t.shot('voz-alarme'); await t.confirm("alarmList.some(a=>a.time==='07:00'&&a.label==='Acordar'&&!a.days.length&&a.date>=isoDate(new Date()))&&!events.some(e=>/Acordar/.test(e.title))", 'alarme, sem evento no Calendário');
    await t.say('alarm', 'medicação todos os dias às 20h30'); await t.confirm("alarmList.some(a=>a.time==='20:30'&&a.days.length===7)", 'alarme de todos os dias');
    await t.go('tasks'); await t.say('tasks', 'adicionar lavar a loiça'); await t.confirm("taskRecords.some(x=>x.title==='Lavar a loiça')", 'tarefa sem a palavra adicionar');
    await t.go('finance'); await t.say('finance', 'Lidl 5'); ok(/Lidl/.test(await t.text()) && /5 €/.test(await t.text()), 'Dinheiro: “Lidl 5” são 5 € no Lidl', await t.text()); await t.confirm("expenses.some(e=>e.title==='Lidl'&&Number(e.amount)===5)", 'despesa guardada');
    await t.go('recipes'); await t.say('recipes', 'bolo de laranja'); await t.tap('save'); await pause(500);
    ok(await p.eval("!document.getElementById('recipeModal').classList.contains('hidden')&&document.getElementById('rTitle').value==='Bolo de laranja'&&!recipes.some(r=>r.title==='Bolo de laranja')"), 'receita: abre a receita nova com o nome, sem a guardar'); await t.shot('voz-receita');
    await p.eval("document.getElementById('recipeModal').classList.add('hidden');0");
    await t.go('vehicles'); await t.say('vehicles', 'mudança de óleo 80 euros'); ok(/primeiro um veículo/.test(await t.text()), 'sem veículos diz o que falta', await t.text()); await t.tap('close');
    await p.eval("fzOpenVehicleModal(null,'car');0"); await pause(300); await p.eval("document.getElementById('fzvName').value='Clio';document.getElementById('fzvPlate').value='AA-11-BB';document.getElementById('fzvSave').click();0"); await pause(500);
    await t.say('vehicles', 'abasteci o Clio com 40 litros por 65 euros'); await t.shot('voz-veiculo'); await t.confirm("JSON.stringify(finance.vehicleLog||'').includes('\"refuel\"')", 'abastecimento do veículo');
    ok(await p.eval("(l=>!!l&&l.qty===40&&l.amount===65)((finance.vehicleLog||[]).find(l=>l.type==='refuel'))"), 'com 40 litros e 65 euros', await p.eval("Object.keys(finance).join()+JSON.stringify((finance.vehicleLog||[])[0]||'')"));
    ok(!p.errors.length, 'sem erros na página', p.errors);

    // ---- the diary (2.7.0): what is said becomes the entry of today
    await t.go('mental'); await p.eval("window.confirm=()=>true;setView('diary');0"); await t.say('diary', 'hoje senti-me calmo e paguei 20 euros'); ok(/Diário Emocional/.test(await t.text()), 'no diário, tudo o que se diz é do diário', await t.text());
    await t.confirm("currentView==='diary'&&dyStage==='history'&&(dyEntries||[]).some(e=>e.mine&&e.text==='Hoje senti-me calmo e paguei 20 euros')", 'diário: o registo fica guardado e aparece no mês');
    await p.eval("document.querySelector('[data-dy=write]').click();dyNew.text='Já escrito.';dyDraw();0"); await t.say('diary', 'mais uma frase'); await p.eval("document.querySelector('#vzModal [data-vz=save]').click();0"); await pause(500);
    ok(await p.eval("dyStage==='form'&&dyText.value==='Já escrito. Mais uma frase'&&dyEntries.length===1"), 'com um registo a meio, o ditado junta o texto e não guarda sozinho', await p.eval('dyNew.text')); await p.eval("dyNew=dyBlank();dyKeepDraft();0");
    // ---- several things, not understood, opening pages, refused microphone, typing; on the smallest screen
    }, async () => {
    const p = await load(300, 400, { more: "localStorage.setItem('pinn.voiceInfo','1')" }), t = tools(p); let x;
    await t.mic(''); await p.eval("__hear('marca a aula de piano amanhã às 15 horas e lembra-me de pagar a renda na sexta',false);0"); await t.shot('voz-300-ouvir');
    const fits = "(m=>[...m.querySelectorAll('button,input')].filter(e=>e.checkVisibility()).every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.width>=40&&r.height>=40}))(document.getElementById('vzModal'))";
    ok(await p.eval(fits + "&&document.querySelector('#vzModal .vz-done').getBoundingClientRect().bottom<=innerHeight"), '300x400: a ouvir, tudo cabe e os botões são grandes');
    await t.tap('done'); await pause(200); x = await t.text(); ok(/estas 2 coisas/.test(x) && /Aula de piano/.test(x) && /Pagar a renda/.test(x), 'duas coisas na mesma frase', x); await t.shot('voz-300-duas');
    ok(await p.eval(fits + "&&(b=>b.bottom<=innerHeight&&b.top>=0)(document.querySelector('#vzModal .vz-main').getBoundingClientRect())"), '300x400: Confirmar está sempre visível');
    await t.confirm("pinboard.some(i=>/Pagar a renda/.test(JSON.stringify(i)))&&events.some(e=>/Aula de piano/.test(e.title))", 'guarda as duas');
    await t.say('', 'marca o dentista amanhã às 10 horas e lembra-me de comprar selos'); await t.tap('drop', 0); ok(!/Dentista/i.test((await t.text()).split('”')[1] || '') && !/estas 2/.test(await t.text()), 'Retirar tira só uma', await t.text()); await t.tap('close');
    await t.go('overview'); await t.say('', 'a relva da coisa'); x = await t.text(); ok(/Não percebi bem/.test(x) && /Exemplos/.test(x) && /Repetir/.test(x) && await p.eval("document.getElementById('vzType').value==='a relva da coisa'"), 'não percebeu: mostra exemplos, repetir e escrever', x); await t.shot('voz-300-nao-percebi');
    await p.eval("document.getElementById('vzType').value='nova tarefa regar as flores';document.querySelector('#vzModal [data-vz=read]').click();0"); await pause(200); ok(/Regar as flores/.test(await t.text()), 'escrever faz o mesmo que falar'); await t.tap('close');
    await t.go('overview'); await t.say('', 'abrir as compras'); await pause(300); ok(await p.eval("currentView==='lists'") && !(await t.open()), '“abrir as compras” abre a página');
    await t.say('', 'abre a saúde'); await pause(300); ok(await p.eval("currentView==='family'&&famTab==='health'"), '“abre a saúde” abre a Saúde');
    await t.mic(''); await p.eval("__fail('not-allowed');0"); await pause(100); ok(/bloqueado/.test(await t.text()) && await p.eval("!!document.getElementById('vzType')"), 'microfone recusado: explica e deixa escrever', await t.text()); await t.tap('close');
    await t.mic(''); await p.eval("__fail('network');0"); await pause(100); ok(/internet/.test(await t.text()), 'sem internet: explica'); await t.tap('close');
    await t.mic(''); await p.eval("__rec.onend();0"); await pause(100); ok(/Não se ouviu nada/.test(await t.text()), 'silêncio: diz que não ouviu'); await t.tap('close');
    await t.mic(''); await p.eval("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));0"); await pause(100); ok(!(await t.open()) && await p.eval("__log.at(-1)==='abort'"), 'deixa de ouvir quando a aplicação sai do ecrã'); await p.eval("delete document.hidden;0");
    await t.mic(''); await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await pause(300); ok(!(await t.open()), 'a tecla Voltar/Escape fecha', await t.text());
    await t.say('', '<img src=x onerror=alert(1)> amanhã às 10 horas'); ok(await p.eval("!document.querySelector('#vzModal img')"), 'o que se ouve nunca é tratado como código'); await t.tap('close');
    const cut = []; for (const v of ['tasks', 'lists', 'calendar', 'board', 'recipes', 'home', 'vehicles', 'finance', 'wins', 'settings']) { await t.go(v); const r = await p.eval("(e=>[e.scrollHeight>e.clientHeight+3||e.scrollWidth>e.clientWidth+1,(r=>r.left>=0&&r.right<=innerWidth+1&&r.width>=40&&r.height>=40)(document.getElementById('vzBtn').getBoundingClientRect())&&!document.querySelector('.vz-add')])(document.getElementById('pageTitle'))"); if (r[0] || !r[1]) cut.push([v, r]); }
    ok(!cut.length, '300x400: nenhum título cortado; em todas as páginas um só microfone, inteiro e grande', cut);
    await t.go('calendar'); ok(await p.eval("(()=>{const r=[...document.querySelectorAll('#calendarTopRow button,#periodLabel')].filter(e=>e.checkVisibility()&&!e.closest('#calendarModeToggle')).map(e=>{const g=document.createRange();g.selectNodeContents(e);const q=e.id==='periodLabel'?g.getBoundingClientRect():e.getBoundingClientRect();return q});return r.every((a,i)=>r.every((b,j)=>i>=j||a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1))})()"), '300x400: no Calendário a data já não fica por cima dos botões'); await t.shot('voz-300-calendario');
    ok(!p.errors.length, '300x400: sem erros na página', p.errors);

    // ---- chat, a device without speech recognition, another language, a guest
    }, async () => {
    let t; const [q, g, e] = await Promise.all([load(390, 844, { more: "localStorage.setItem('pinn.voiceInfo','1')" }), load(390, 844, { fake: 'window.SpeechRecognition=window.webkitSpeechRecognition=undefined' }), load(390, 844)]);
    t = tools(q); await t.go('chat'); await q.until("chatS&&(chatS.phase==='ready'||chatS.phase==='recovery'||document.querySelector('.chat-gate button.chat-btn:last-child'))", 15000); await pause(800);
    await q.eval("[...document.querySelectorAll('.chat-gate .chat-btn')].find(b=>/Já guardei/.test(b.textContent))?.click();0"); await q.until("chatS.phase==='ready'", 15000);
    await t.say('', 'diz à família que chego às 8'); ok(/Mensagem no Chat/.test(await t.text()) && /Chego às 8/.test(await t.text()), 'mensagem para a família: confirma antes de enviar', await t.text()); await t.shot('voz-chat');
    await t.confirm("[...document.querySelectorAll('#chatMsgs .chat-row')].some(e=>/Chego às 8/.test(e.textContent))", 'só envia depois de confirmar');
    await t.shot('voz-chat-pagina');
    await t.say('chat', 'já estou a caminho'); ok(/Mensagem no Chat/.test(await t.text()), 'no Chat o que se diz é a mensagem', await t.text()); await t.tap('close');
    await t.say('chat', 'nova tarefa cortar a relva'); ok(/^Tarefa$/m.test(await t.text()), 'no Chat também se pode criar uma tarefa', await t.text()); await t.tap('close');
    ok(await q.eval("(b=>{b.className='chat-voice';b.dataset.voice='x';b.textContent='voz';document.getElementById('chatMsgs').append(b);b.click();const r=b.checkVisibility()&&document.getElementById('vzModal').classList.contains('hidden');b.remove();return r})(document.createElement('div'))"), 'as mensagens de voz do Chat continuam visíveis e não abrem a janela');
    ok(!q.errors.length, 'chat: sem erros', q.errors);
    t = tools(g); await t.mic(''); ok(/não consegue ouvir/.test(await t.text()) && await g.eval("!!document.getElementById('vzType')"), 'aparelho sem reconhecimento de voz: escreve-se a frase'); await t.shot('voz-escrever');
    await t.tap('example'); await t.tap('read'); ok(/Cortar a relva/.test(await t.text()), 'um exemplo pode ser usado como está', await t.text());
    await e.eval("window.pinnLangCode=()=>'en';setView('tasks');0"); ok(!(await seen(e)), 'noutras línguas o microfone não aparece');
    await e.eval("window.pinnLangCode=()=>'pt-PT';window.isCurrentUserGuest=()=>true;vzSync();0"); ok(!(await seen(e)), 'convidados não têm microfone');
    }];
    for (const r of await Promise.allSettled(parts.map(f => f()))) if (r.reason) ok(false, 'o teste parou', String(r.reason.stack));
  } finally { await b.close(); await s.stop(); }
  console.log(`${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
