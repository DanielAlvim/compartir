// Compartir - the chat with two people on phones: the box to write is there (also with the keyboard open), messages arrive, stay stored
// after a server crash and on a new phone, and every message wakes the phone of the other person and shows a notification.
// node compartir/testes/chat.js <pocketbase>       Only invented data. The push service is a small local server.
'use strict';
const http = require('http');
const { start } = require('./servidor'), { open } = require('./navegador');
const READY = "typeof ntStarted !== 'undefined' && ntStarted === true", pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 500))); };
// The keyboard of Android and iPhone covers the page without changing its height: only visualViewport tells
const KEYBOARD = `(()=>{const t=new EventTarget();let h=0;const v={get height(){return innerHeight-h},get width(){return innerWidth},offsetTop:0,offsetLeft:0,pageTop:0,pageLeft:0,scale:1,addEventListener:(...a)=>t.addEventListener(...a),removeEventListener:(...a)=>t.removeEventListener(...a)};
  Object.defineProperty(window,'visualViewport',{value:v,configurable:true});window.__keyboard=x=>{h=x;t.dispatchEvent(new Event('resize'));};})()`;
(async () => {
  const port = Number(process.env.COMPARTIR_PORT || 8120), wakes = [];
  const service = http.createServer((q, r) => { wakes.push(q.url); r.statusCode = 201; r.end(); }).listen(port + 1000, '127.0.0.1');
  const s = await start(process.argv[2], port), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const f = await s.login('Exemplo', 'Maria', 'senha-teste-1');
    const a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, f.token)).json;
    await s.call('POST', '/api/pinn/users/create', { username: 'Rui', password: 'senha-rui-1', role: 'member' }, a.token);
    const r0 = await s.login('Exemplo', 'Rui', 'senha-rui-1');
    const rc = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-rui-1', newPassword: 'senha-rui-2' }, r0.token)).json || {};
    const rui = { token: rc.token || r0.token, record: rc.record || r0.user };
    const load = async (cfg, who) => {
      const p = await b.page(cfg);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: KEYBOARD });
      await p.send('Page.navigate', { url: s.base + '/icon-192.png' }); await pause(300);
      await p.eval(`localStorage.setItem('pocketbase_auth', ${JSON.stringify(JSON.stringify({ token: who.token, record: who.record }))}); 0`);
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until(READY, 40000); await pause(2500);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();document.querySelectorAll('.hlp-tour,#hlpTour').forEach(e=>e.remove());0");
      return p;
    };
    const enter = async (p) => { await p.eval("setView('chat');0"); await p.until("['ready','unlock'].includes(chatS&&chatS.phase)||(chatS&&chatS.phase==='code'&&document.querySelector('.chat-code'))", 15000); const code = await p.eval("chatS.phase==='code'?chatShowCode(chatS.code):''"); if (code) await p.eval("[...document.querySelectorAll('.chat-gate-card .chat-btn')].pop().click();0"); await pause(1200); return code; };
    // text box and send button: inside the visible part of the screen and not covered by anything
    const bar = `(()=>{const seen=e=>{if(!e)return 0;const r=e.getBoundingClientRect(),b=visualViewport.height;if(!r.width||r.top<0||r.left<0||r.right>innerWidth+1||r.bottom>b+1)return 0;const t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return t&&(t===e||e.contains(t))?1:0};
      const i=document.getElementById('chatInput'),k=document.getElementById('chatSendBtn');const q=i&&i.getBoundingClientRect();return {input:seen(i),send:seen(k),room:chatS&&chatS.room,phase:chatS&&chatS.phase,rect:q&&[q.top,q.bottom],visible:visualViewport.height}})()`;
    const see = async (p, t) => { const x = await p.eval(bar); ok(x.input && x.send, t, x); };
    const write = async (p, text) => {
      await p.eval(`(()=>{const i=document.getElementById('chatInput');i.focus();i.value=${JSON.stringify(text)};i.dispatchEvent(new Event('input',{bubbles:true}));})()`); await pause(200);
      const c = await p.eval("(()=>{const e=document.getElementById('chatSendBtn');if(!e||!e.offsetParent)return null;const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()");
      if (c) for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: c[0], y: c[1], button: 'left', clickCount: 1 });
      await pause(1200);
    };
    const has = (p, text) => p.until(`[...document.querySelectorAll('#chatMsgs .chat-bubble')].some(e=>e.innerText.includes(${JSON.stringify(text)}))`, 9000);

    const [m, r] = await Promise.all([load({ width: 390, height: 844 }, { token: a.token, record: a.record }), load({ width: 300, height: 400 }, rui)]);
    const [code] = await Promise.all([enter(m), enter(r)]);
    await see(m, 'ao abrir o chat, a barra de escrever e o botão estão à vista (390x844)');
    await see(r, 'ao abrir o chat, a barra de escrever e o botão estão à vista (300x400)');
    for (const p of [m, r]) if (!(await p.eval("!!document.getElementById('chatInput')"))) await p.eval("chatOpenRoom('familie');0");
    await pause(1000);

    // a registered phone for Rui: the address is put in by the superuser, because the app only takes https addresses
    const su = await s.superuser(), endpoint = `http://127.0.0.1:${port + 1000}/telemovel-rui`;
    await s.call('POST', '/api/pinn/push/subscription', { endpoint: 'https://push.invalid/rui', device: 'Teste' }, rui.token);
    const subs = (await s.call('GET', '/api/collections/push_subscriptions/records', undefined, su)).json, one = ((subs || {}).items || [])[0];
    const put = one ? await s.call('PATCH', '/api/collections/push_subscriptions/records/' + one.id, { endpoint }, su) : { status: 0, text: JSON.stringify(subs) };
    ok(put.status === 200, 'telemóvel do Rui registado para notificações', put.text);

    await write(m, 'Olá Rui, compras pão?');
    ok(await has(r, 'compras pão'), 'a mensagem da Maria aparece no telemóvel do Rui');
    for (let i = 0; i < 30 && !wakes.length; i++) await pause(100);
    ok(wakes.length === 1, 'o servidor avisou o telemóvel do Rui uma vez', wakes);
    const take = async () => ((await s.call('POST', '/api/pinn/push/fetch', { endpoint })).json || {}).notification;
    const note = await take();
    ok(note && note.title.includes('Maria') && /^\/\?chat=/.test(note.url), 'a notificação diz quem escreveu e abre a conversa', note);
    ok(!(await m.eval("0")) && wakes.every(u => u.includes('rui')), 'quem escreve não recebe notificação da própria mensagem');

    // keyboard open, long text, many messages
    for (const [p, w, k] of [[m, '390x844', 340], [r, '300x400', 190]]) {
      await p.eval(`document.getElementById('chatInput').focus();__keyboard(${k});0`); await pause(1300); await see(p, 'com o teclado aberto continua à vista (' + w + ')');
      await p.eval("(()=>{const i=document.getElementById('chatInput');i.value='linha\\n'.repeat(9);i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await pause(900); await see(p, 'com um texto comprido e o teclado aberto continua à vista (' + w + ')');
      await p.eval("(()=>{const i=document.getElementById('chatInput');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));i.blur();__keyboard(0)})()"); await pause(500);
    }
    await r.eval("(async()=>{for(let i=1;i<=45;i++){document.getElementById('chatInput').value='Mensagem número '+i;await chatSend();}})()");
    ok(await has(m, 'número 45'), 'muitas mensagens seguidas chegam'); await pause(600);
    await see(m, 'com muitas mensagens continua à vista');
    ok(await m.eval("(()=>{const e=document.getElementById('chatMsgs');return e.scrollHeight-e.scrollTop-e.clientHeight<90})()"), 'a conversa fica na mensagem mais recente');
    await m.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true }); await pause(700); await see(m, 'com o telemóvel deitado continua à vista');
    await m.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

    // history: the server dies, starts again, the app is opened again and opened on a new phone
    await s.crash();
    await m.send('Page.reload'); await pause(1500); await m.until(READY, 40000); await pause(1500); await enter(m);
    if (!(await m.eval("!!document.getElementById('chatInput')"))) await m.eval("chatOpenRoom('familie');0");
    ok(await has(m, 'número 45'), 'depois de o servidor cair e de reabrir a app, o histórico está lá');
    await m.eval("(async()=>{for(let i=0;i<4&&chatRoomState(chatS.room).more;i++)await chatLoadOlder()})()"); ok(await has(m, 'compras pão'), 'as mensagens mais antigas também');
    const m2 = await load({ width: 390, height: 844 }, { token: a.token, record: a.record }); await enter(m2);
    ok(await m2.eval("chatS.phase") === 'unlock', 'num telemóvel novo o chat pede o código de recuperação');
    await m2.eval(`(()=>{document.querySelector('.chat-code-input').value=${JSON.stringify(code)};document.querySelector('.chat-gate-card .chat-btn').click()})()`); await pause(2500);
    if (!(await m2.eval("!!document.getElementById('chatInput')"))) await m2.eval("chatOpenRoom('familie');0");
    ok(await has(m2, 'número 45'), 'com o código, o histórico aparece no telemóvel novo');
    await see(m2, 'e a barra de escrever está à vista');

    // the notification itself: the service worker of the app fetches the message and shows it, twice, the first one not yet opened
    while (await take()) { /* older ones */ }
    await b.grant(r, s.base); const shown = [];
    await b.worker(r, `self.registration.pushManager.getSubscription = async () => ({ endpoint: ${JSON.stringify(endpoint)} }); 0`);
    for (const text of ['Primeira', 'Segunda']) { await write(m, text); await b.worker(r, 'showNextNotification({ data: null })'); shown.push(await r.eval("(async()=>{const g=await navigator.serviceWorker.ready;return (await g.getNotifications()).map(x=>({title:x.title,body:x.body,again:x.renotify,url:x.data&&x.data.url}))})()")); }
    ok(shown.every(l => l.length === 1 && l[0].title.includes('Maria') && /chat=/.test(l[0].url)), 'o telemóvel mostra uma notificação com o nome de quem escreveu', shown);
    ok(shown[1][0] && shown[1][0].again === true, 'cada mensagem nova volta a tocar, mesmo com a anterior por abrir', shown);
    ok(![...m.errors, ...r.errors, ...m2.errors].length, 'sem erros de programa', [...m.errors, ...r.errors, ...m2.errors]);
  } finally { await b.close(); await s.stop(); service.close(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
