// Compartir - Saúde Mental and the emotional diary: who may read, change and delete (server), two families, a member who leaves, photos;
// on screen: writing with accents, drafts per account, sharing only by the button, dictation (an invented voice), history and sizes.
// node compartir/testes/diario.js <pocketbase>       Only invented data. COMPARTIR_FOTO=<path> keeps pictures.
'use strict';
const { start } = require('./servidor'), { open, purple } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 700))); };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
// A voice that says what the test tells it: window.say([[text, final]…], error)
const VOICE = `window.__rec=[];window.webkitSpeechRecognition=window.SpeechRecognition=class{constructor(){__rec.push(this)}start(){if(window.__deny){setTimeout(()=>{this.onerror&&this.onerror({error:__deny});this.onend&&this.onend()},30);return}this.on=1;setTimeout(()=>this.onaudiostart&&this.onaudiostart(),10)}
  stop(){if(!this.on)return;this.on=0;setTimeout(()=>this.onend&&this.onend(),20)}abort(){this.on=0}};
  window.say=(parts,end)=>{const r=__rec[__rec.length-1];parts.forEach(t=>r.onresult({results:[Object.assign([{transcript:t}],{isFinal:true})]}));if(end!==0){r.on=0;r.onend()}};`;
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8171)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword), who = {};
    const account = async (fam, u, pw) => { const l = await s.login(fam, u, pw), j = (await s.call('POST', '/api/pinn/password', { oldPassword: pw, newPassword: pw + '-2' }, l.token)).json; who[u] = { token: j.token, record: j.record }; };
    for (const [fam, adm] of [['Exemplo', 'Ana'], ['Outra', 'Zé']]) { await s.call('POST', '/api/pinn/families/create', { name: fam, adminName: adm, adminPassword: 'senha-teste-1' }, main.token); await account(fam, adm, 'senha-teste-1'); }
    await s.call('POST', '/api/pinn/users/create', { username: 'Rui', password: 'senha-membro-1', role: 'member' }, who.Ana.token); await account('Exemplo', 'Rui', 'senha-membro-1');
    const fam = who.Ana.record.family, today = new Date().toISOString().slice(0, 10);
    const save = (u, body, photos) => { const d = new FormData(); Object.entries(Object.assign({ family: who[u].record.family, day: today }, body)).forEach(([k, v]) => d.append(k, v)); (photos || []).forEach(([data, type]) => d.append('photos', new Blob([data], { type }), 'a.png')); return s.call('POST', '/api/pinn/diary/save', d, who[u].token); };
    const list = async u => (await s.call('GET', '/api/pinn/diary/list', undefined, who[u].token)).json.entries;
    // ---- server
    let r = await save('Ana', { client: 'ana-registo-1', emotion: 'calm', mood: '8', text: 'Hoje foi um dia tranquilo. Ação, coração, avó.' }, [[PNG, 'image/png']]);
    ok(r.status === 200 && r.json.entry.mine && r.json.entry.photos.length === 1, 'a Ana guarda um registo com fotografia', r.text);
    const first = r.json.entry;
    r = await save('Ana', { client: 'ana-registo-1', emotion: 'calm', text: 'outra vez' }); ok(r.json.entry.id === first.id && r.json.again && (await list('Ana')).length === 1, 'o mesmo envio repetido não duplica');
    ok((await save('Ana', { client: 'so-emocao-1', emotion: 'happy' })).json.entry.mood === 0 && (await save('Ana', { client: 'so-texto-01', text: 'Só texto' })).status === 200, 'só emoção ou só texto também serve, e o humor não é inventado');
    for (const [t, body] of [['vazio', {}], ['humor 11', { mood: '11' }], ['humor 7,5', { mood: '7.5' }], ['emoção desconhecida', { emotion: 'x' }], ['data impossível', { text: 'a', day: '2026-02-31' }], ['data futura', { text: 'a', day: '2099-01-01' }], ['outra família', { text: 'a', family: who['Zé'].record.family }]])
      ok((await save('Ana', { client: 'invalido-0001', ...body })).status >= 400, 'recusado: ' + t);
    ok((await save('Ana', { client: 'foto-falsa-1', text: 'a' }, [[Buffer.from('<script>1</script>'), 'image/png']])).status === 400, 'recusado: um ficheiro que não é imagem');
    const seen = await list('Rui'); ok(seen.length === 3 && seen.every(e => !e.mine && e.name === 'Ana'), 'o Rui lê os registos da Ana, com o nome de quem escreveu', seen.map(e => [e.mine, e.name]));
    ok((await save('Rui', { id: first.id, text: 'mexi' })).status === 403 && (await s.call('POST', '/api/pinn/diary/delete', { id: first.id }, who.Rui.token)).status === 403, 'o Rui não altera nem elimina o que é da Ana');
    ok((await save('Ana', { id: first.id, text: 'mexi', family: who['Zé'].record.family })).status === 409, 'um rascunho de outro espaço não entra neste');
    const photo = (u) => s.call('GET', `/api/pinn/diary/photo?id=${first.id}&name=${first.photos[0]}`, undefined, u && who[u].token);
    ok((await photo('Rui')).status === 200 && (await photo('Zé')).status === 404 && (await photo(null)).status === 401, 'a fotografia só abre para a família');
    ok((await list('Zé')).length === 0 && (await save('Zé', { id: first.id, text: 'x' })).status === 404 && (await s.call('POST', '/api/pinn/diary/delete', { id: first.id }, who['Zé'].token)).status === 404, 'outra família não vê, não altera e não elimina');
    ok((await s.call('GET', '/api/pinn/diary/list')).status === 401, 'sem sessão não há nada');
    const raw = await Promise.all(['/api/collections/diary_entries/records', '/api/collections/shopping_images/records', `/api/files/diary_entries/${first.id}/${first.photos[0]}`].map(u => s.call('GET', u, undefined, who.Ana.token))); ok(raw.every(x => x.status >= 400), 'a base de dados e os ficheiros não se leem por fora das rotas', raw.map(x => x.status));
    r = await save('Ana', { id: first.id, emotion: 'calm', mood: '8', text: 'Corrigido', keep: '[]', day: today }); ok(r.status === 200 && !r.json.entry.photos.length && (await photo('Ana')).status === 404, 'a autora corrige e retira a fotografia; o ficheiro desaparece');
    const su = await s.superuser(), notices = (await s.call('GET', '/api/collections/notices/records?perPage=200', undefined, su)).json.items || [], logs = (await s.call('GET', '/api/logs?perPage=200', undefined, su)).text + JSON.stringify((await s.call('GET', '/api/collections/error_log/records?perPage=200', undefined, su)).json);
    ok(!/tranquilo|Corrigido|diary/.test(JSON.stringify(notices)) && !/tranquilo|Corrigido/.test(logs), 'o texto não vai para avisos nem para registos técnicos');
    await save('Rui', { client: 'rui-registo-1', emotion: 'sad', mood: '4', text: 'Do Rui' });
    // ---- screen
    const load = async (u, cfg, voice) => {
      const p = await b.page(cfg);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `if(!sessionStorage.OUT)localStorage.setItem('pocketbase_auth',${JSON.stringify(JSON.stringify(who[u]))});window.__asked=[];window.__yes=true;window.confirm=t=>{__asked.push(t);return __yes};` + (voice || '') });
      await p.send('Page.navigate', { url: s.base + '/' }); if (!await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000)) throw new Error('a app não abriu'); await pause(2000);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());0"); return p;
    };
    const p = await load('Ana', { width: 390, height: 844 }, VOICE), txt = (q = p) => q.eval('mentalView.innerText'), tap = (sel, q = p) => q.eval(`document.querySelector(${JSON.stringify(sel)}).click();0`);
    const shot = async (q, name) => { if (process.env.COMPARTIR_FOTO) { await pause(250); await q.shot(process.env.COMPARTIR_FOTO + '-' + name + '.png'); } };
    await tap('#menuGrid [data-view="mental"]'); await pause(300);
    let t = await txt(); ok(await p.eval("document.querySelectorAll('#mentalView .opt-card').length===2&&[...document.querySelectorAll('.opt-t b')].every(e=>parseFloat(getComputedStyle(e).fontSize)<=16)&&new Set([...document.querySelectorAll('.opt-card')].map(e=>e.offsetHeight)).size===1") && /Pequenas Vitórias\s*As conquistas do dia/.test(t) && /Diário Emocional\s*O que sentiu em cada dia/.test(t) && !/Biblioteca/.test(t), 'Saúde Mental: dois cartões iguais, com letra pequena', t);
    ok(!/🔒|Só tu/.test(t) && await p.eval("!document.querySelector('#pinEntry:not(.hidden),.ml-lock:not(.hidden)')"), 'sem cadeados e sem PIN'); await shot(p, 'saude-mental');
    await tap('[data-dy-go="wins"]'); await pause(500); ok(await p.eval("currentView==='wins'"), 'Pequenas Vitórias abre a página que já existia'); await p.eval("setView('mental');0");
    await tap('[data-dy-go="diary"]'); await pause(700); t = await txt();
    ok(await p.eval("dyStage==='history'&&!!document.querySelector('.dy-cal')&&homeDoorBtn.innerText.includes('Voltar')") && /^\s*Novo registo|^\s*Escrever/.test(t) && /Registos do mês/.test(t) && !/Semana|Tudo|Média|Evolução/.test(t), 'o Diário abre no histórico do mês, com Escrever em cima', t); await tap('[data-dy="write"]'); await pause(200); t = await txt();
    ok(/Partilhado com a família · Exemplo/.test(t) && /Ao guardar, a tua família em Exemplo poderá ler este registo e ver as fotografias\./.test(t) && /Como te sentes hoje\?/.test(t), 'o diário diz com quem é partilhado', t);
    ok(await p.eval("[...document.querySelectorAll('.dy-emo')].map(e=>e.innerText.trim().split(/\\s+/).pop()).join()") === 'Feliz,Calmo,Triste,Zangado,Cansado,Ansioso,Animado,Surpreso' && /Sem avaliação/.test(t), 'oito emoções; o humor começa sem valor'); ok(await p.eval("parseFloat(getComputedStyle(document.querySelector('.dy-emo span')).fontSize)<=20&&document.querySelector('.dy-box').offsetHeight<220"), 'emojis e escala pequenos', await p.eval("document.querySelector('.dy-box').offsetHeight")); await shot(p, 'diario');
    await tap('[data-dy="save"]'); ok(/Escolhe uma emoção/.test(await txt()) && (await list('Ana')).length === 4, 'vazio não se guarda');
    const type = (v, at) => p.eval(`(()=>{const e=dyText;e.focus();e.setRangeText(${JSON.stringify(v)},${at === undefined ? 'e.value.length' : at},${at === undefined ? 'e.value.length' : at},'end');e.dispatchEvent(new Event('input',{bubbles:true}));return e.value})()`);
    await type('Hoje acordei bem. Fui à praia com a avó.'); ok(await type(' muito', 12) === 'Hoje acordei muito bem. Fui à praia com a avó.', 'escrever no meio da frase, com acentos');
    await p.eval("dyText.setSelectionRange(5,5);0"); for (const k of 'já ') await p.send('Input.insertText', { text: k }); ok((await p.eval('dyText.value')) === 'Hoje já acordei muito bem. Fui à praia com a avó.', 'letra a letra no meio do texto, pela ordem certa', await p.eval('dyText.value')); await p.eval("dyText.setRangeText('',5,8,'end');dyText.dispatchEvent(new Event('input',{bubbles:true}));0");
    await tap('[data-dy-emo="calm"]'); await p.eval("(e=>{e.value=8;e.dispatchEvent(new Event('input',{bubbles:true}))})(document.getElementById('dyMood'));0"); ok(/8\/10/.test(await txt()), 'o humor mostra 8/10');
    await pause(400); await p.send('Page.reload'); await p.until("typeof ntStarted!=='undefined'&&ntStarted===true", 40000); await pause(2000); await p.eval("setView('diary');document.querySelector('[data-dy=write]').click();0"); await pause(300);
    ok(await p.eval("dyText.value.startsWith('Hoje acordei muito bem')&&dyNew.mood===8&&dyNew.emotion==='calm'") && (await list('Rui')).length === 4, 'depois de fechar, o rascunho continua no aparelho e ninguém o viu');
    // dictation: refused online, started, cancelled, two sessions, no doubles, at the cursor
    await p.eval("__yes=false;0"); await tap('[data-dy="dictate"]'); await pause(200); ok(await p.eval("__rec.length===0&&/enviar o som/.test(__asked.pop())&&dyStage==='form'"), 'antes de ditar avisa que a voz pode ir pela internet; ao recusar, o microfone não liga');
    await p.eval("__yes=true;dyText.setSelectionRange(23,23);0"); await tap('[data-dy="dictate"]'); await pause(300); t = await txt();
    ok(/A ouvir…/.test(t) && /Português \(Portugal\)/.test(t) && /Parar ditado/.test(t) && /Cancelar/.test(t) && /😌 Calmo · 8\/10/.test(t) && await p.eval("__rec[0].lang==='pt-PT'"), 'a ouvir, em pt-PT', t);
    await p.eval("say(['depois','depois tomei','depois tomei o pequeno-almoço.'],0);0"); ok(/Depois tomei o pequeno-almoço\.|depois tomei o pequeno-almoço\./.test(await p.eval('dyHeard.textContent')), 'mostra o texto enquanto se fala'); await shot(p, 'diario-ouvir');
    await tap('[data-dy="cancelVoice"]'); ok(await p.eval("dyText.value==='Hoje acordei muito bem. Fui à praia com a avó.'&&dyStage==='form'&&!dyVoice"), 'Cancelar repõe o texto de antes');
    await p.eval("dyText.setSelectionRange(23,23);0"); await tap('[data-dy="dictate"]'); await pause(300); await p.eval("say(['depois','depois tomei café.']);0"); await pause(100); await p.eval("say(['soube bem.','soube bem.'],0);0"); await tap('[data-dy="stop"]'); await pause(300); t = await txt();
    const now = await p.eval('dyText.value'); ok(now === 'Hoje acordei muito bem. Depois tomei café. Soube bem. Fui à praia com a avó.' && /Rever o texto/.test(t) && /Ditado concluído/.test(t) && /Continuar a ditar/.test(t), 'o ditado entra no cursor, sem repetir, e abre Rever o texto', now); await shot(p, 'diario-rever');
    await tap('[data-dy="dictate"]'); await pause(300); await p.eval("say(['guardar registo'],0);0"); await tap('[data-dy="stop"]'); await pause(300); ok((await list('Ana')).length === 4 && /guardar registo|Guardar registo/.test(await p.eval('dyText.value')), 'dizer «guardar registo» só escreve; não publica');
    await p.eval("dyText.value=dyText.value.replace(/ ?guardar registo/i,'');dyText.dispatchEvent(new Event('input',{bubbles:true}));0");
    for (const [e, re] of [['not-allowed', /microfone está bloqueado/], ['network', /serviço de voz não respondeu/], ['language-not-supported', /não está disponível aqui/]]) { await p.eval(`__deny='${e}';0`); await tap('[data-dy="dictate"]'); await pause(300); t = await txt(); ok(re.test(t) && await p.eval("dyText.value.startsWith('Hoje acordei')&&dyStage==='form'"), 'ditado, ' + e + ': explica, deixa tentar e guarda o texto', t); }
    await p.eval("__deny='';0"); await tap('[data-dy="dictate"]'); await pause(300); await p.eval("say(['fim'],0);setView('tasks');0"); await pause(200); ok(await p.eval("!dyVoice&&__rec.every(r=>!r.on)&&/fim/i.test(dyNew.text)"), 'ao sair da página o microfone desliga e o texto fica');
    await p.eval("setView('diary');document.querySelector('[data-dy=write]').click();0"); await pause(200); await tap('[data-dy="dictate"]'); await pause(300); await p.eval("dispatchEvent(new Event('blur'));0"); ok(await p.eval("!dyVoice"), 'ao perder o foco o microfone desliga'); await p.eval("dyStage='form';dyDraw();0");
    // photos, first sharing
    await p.eval(`(async()=>{const c=document.createElement('canvas');c.width=2400;c.height=1200;c.getContext('2d').fillRect(0,0,99,99);const f=new File([await new Promise(r=>c.toBlob(r,'image/png'))],'a.png',{type:'image/png'});await dyAddPhotos([f,f,new File(['x'],'x.txt',{type:'text/plain'})])})()`); await pause(300);
    ok(await p.eval("document.querySelectorAll('#dyPhotos .dy-ph').length===2"), 'duas fotografias à vista; um ficheiro de texto é recusado'); await tap('[data-dy-off="files:1"]'); ok(await p.eval("dyNew.files.length===1"), 'retirar uma fotografia');
    await p.eval("__asked=[];__yes=false;0"); await tap('[data-dy="save"]'); await pause(300); ok(await p.eval("/a tua família em Exemplo poderá ler/.test(__asked[0])&&dyNew.text.length>5") && (await list('Ana')).length === 4, 'na primeira vez pergunta; Cancelar guarda o rascunho e não partilha');
    await p.eval("__yes=true;__f=apiFetch;apiFetch=async()=>{throw new TypeError('offline')};0"); await tap('[data-dy="save"]'); await pause(300); ok(/Sem ligação/.test(await txt()) && await p.eval("dyNew.text.length>5&&dyNew.files.length===1"), 'sem ligação: avisa e não perde nada');
    await p.eval("apiFetch=__f;0"); await p.eval("(b=>{b.click();b.click()})(document.querySelector('[data-dy=save]'));document.querySelector('[data-dy=save]').click();0"); await p.until("dyStage==='history'", 15000); await pause(600);
    let mine = await list('Ana'); ok(mine.length === 5 && mine.filter(e => /praia/.test(e.text)).length === 1 && mine.find(e => /praia/.test(e.text)).photos.length === 1, 'toques repetidos guardam uma só vez, com a fotografia', mine.length);
    ok(await p.eval("!dyNew.text&&!localStorage.getItem('pinn.diary.'+dyKey)"), 'o rascunho acaba depois de guardar');
    // history
    const long = 'Linha um do registo comprido.\n' + 'Mais uma frase para encher o dia. '.repeat(12) + 'Última palavra: fim-do-texto.', d2 = today.slice(8) === '01' ? '' : today.slice(0, 8) + '01';
    if (d2) { await save('Ana', { client: 'ana-dia-um-1', day: d2, emotion: 'sad', text: long }); await p.eval('dyLoad()'); await pause(300); }
    t = await txt(); ok(/praia/.test(t) && !/Do Rui/.test(t) && (!d2 || /Linha um/.test(t) && /fim-do-texto\./.test(t)), 'o histórico mostra só os meus registos, com o texto inteiro', t); await shot(p, 'diario-historico');
    if (d2) { await tap(`.dy-cal [data-dy-day="${d2}"]`); await pause(150); t = await txt(); ok(/fim-do-texto/.test(t) && !/praia/.test(t) && /Dia escolhido/.test(t), 'tocar num dia mostra só o texto desse dia', t); await shot(p, 'diario-dia'); await tap('.dy-h .dy-link'); await pause(150); ok(/praia/.test(await txt()), 'volta a mostrar o mês'); }
    ok(await p.eval("[...document.querySelectorAll('.dy-en-x')].every(e=>parseFloat(getComputedStyle(e).fontSize)<14&&e.scrollHeight<=e.clientHeight+1)"), 'letra pequena e nenhum texto cortado');
    await tap('[data-dy-step="-1"]'); await pause(100); ok(/Não há registos/.test(await txt()), 'um mês sem registos diz isso'); await tap('[data-dy-step="1"]');
    await p.eval("homeDoorBtn.click();0"); await pause(300); const up = await p.eval('currentView'); await p.eval("setView('diary');document.querySelector('[data-dy=write]').click();homeDoorBtn.click();0"); await pause(300); ok(up === 'mental' && await p.eval("currentView==='diary'&&dyStage==='history'"), 'a porta recua do registo para o histórico e daí para a Saúde Mental', up);
    await p.eval("dyOpen(dyEntries.find(e=>!e.mine).id);0"); await pause(200); ok(await p.eval("/Do Rui/.test(fzModal2Body.innerText)&&/Rui/.test(fzModal2Body.innerText)&&!document.getElementById('dyDel')&&!document.getElementById('dyEdit')"), 'o registo do Rui abre inteiro, sem Editar nem Eliminar'); await p.eval('fzCloseModal2();0');
    await p.eval("dyOpen(dyEntries.find(e=>/praia/.test(e.text)).id);0"); ok(await p.until("[...document.querySelectorAll('#fzModal2Body .pic-thumb img')].some(i=>i.naturalWidth===1600)", 8000), 'a fotografia abre, reduzida a 1600 px'); await shot(p, 'diario-registo'); await p.eval("document.getElementById('dyEdit').click();0"); await pause(200);
    await type(' Fim.'); await tap('[data-dy="save"]'); await p.until("dyStage==='history'", 15000); mine = await list('Ana'); ok(mine.length === (d2 ? 6 : 5) && mine.some(e => / Fim\.$/.test(e.text) && e.photos.length === 1), 'editar muda o mesmo registo e mantém a fotografia');
    await p.eval("dyOpen(dyEntries.find(e=>/praia/.test(e.text)).id);document.getElementById('dyDel').click();0"); await pause(900); ok((await list('Ana')).length === (d2 ? 5 : 4) && !/praia/.test(await txt()), 'eliminar pergunta e tira o registo do histórico');
    // another account on the same device
    await p.eval("dyStage='form';dyDraw();0"); await type('Segredo ainda por guardar'); await pause(400);
    await p.eval(`pb.authStore.save(${JSON.stringify(who.Rui.token)},${JSON.stringify(who.Rui.record)});setView('tasks');setView('diary');document.querySelector('[data-dy=write]').click();0`); await pause(600);
    ok(await p.eval("dyText.value===''&&!/Segredo/.test(mentalView.innerText)"), 'outra conta no mesmo aparelho não vê o rascunho'); await p.eval(`pb.authStore.save(${JSON.stringify(who.Ana.token)},${JSON.stringify(who.Ana.record)});setView('tasks');setView('diary');document.querySelector('[data-dy=write]').click();0`); await pause(400); ok(await p.eval("dyText.value==='Segredo ainda por guardar'"), 'de volta à primeira conta, o rascunho está lá');
    ok(!p.errors.length, 'sem erros na página', p.errors);
    // sizes
    await Promise.all([['300x400', { width: 300, height: 400 }, 1], ['360x640', { width: 360, height: 640 }, 0], ['computador', { width: 1280, height: 800, mobile: false }, 1]].map(async ([name, cfg, dark]) => {
      const q = await load('Rui', cfg, VOICE); await q.eval(`document.documentElement.classList.toggle('dark',${!!dark});0`);
      for (const big of [0, 1]) for (const [view, prep] of [['mental', ''], ['diary', "dyStage='form';dyDraw()"], ['diary', "dyStage='history';dyDraw()"], ['diary', "dyStage='review';dyDraw()"]]) {
        await q.eval(`document.documentElement.style.fontSize='${big ? '150%' : ''}';setView('${view}');${prep};0`); await pause(300);
        const g = await q.eval("(()=>{const W=innerWidth,out=[...mentalView.querySelectorAll('*')].filter(e=>e.checkVisibility()&&!e.closest('svg')&&(r=>r.width&&(r.left<-1||r.right>W+1))(e.getBoundingClientRect())).map(e=>e.className||e.tagName),small=[...mentalView.querySelectorAll('button')].filter(e=>e.checkVisibility()&&e.getBoundingClientRect().height<(e.closest('.dy-cal')?36:43)).map(e=>e.className||e.innerText),last=[...mentalView.querySelectorAll('button')].filter(e=>!e.disabled).pop();last.scrollIntoView({block:'center'});const r=last.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {wide:document.documentElement.scrollWidth-W,out:out.slice(0,5),small:small.slice(0,5),reach:!!hit&&last.contains(hit)}})()");
        ok(g.wide <= 0 && !g.out.length && !g.small.length && g.reach, `${name}${big ? ', texto grande' : ''}: ${view} ${prep.slice(9, 16)} cabe e chega-se ao último botão`, g);
        const lilac = await q.eval(purple('mentalView')); ok(!lilac.length, `sem roxo: ${view} ${cfg.width}`, lilac);
        if (!big) await q.eval('mentalView.scrollTop=0;0').then(() => shot(q, `${view}${prep ? '-' + prep.slice(9, 13).replace(/\W/g, '') : ''}-${cfg.width}`));
      }
      ok(!q.errors.length, name + ': sem erros', q.errors);
    }));
    // leaving the family
    const out = await s.call('PATCH', '/api/collections/profiles/records/' + who.Rui.record.id, { family: who['Zé'].record.family }, su); ok(out.status === 200 && (await list('Rui')).every(e => e.mine === false || e.family !== fam) && !(await list('Rui')).some(e => e.name === 'Ana') && (await save('Rui', { id: first.id, text: 'x', family: who['Zé'].record.family })).status === 404, 'quem sai da família deixa de ler e de chegar às fotografias', out.status);
  } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
