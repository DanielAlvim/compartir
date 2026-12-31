// Compartir - opening the app with a server that is slow, asleep or in trouble, the start animation, and the alarm row in the Android app.
// node compartir/testes/arranque.js <pocketbase>       Only invented data.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const pause = ms => new Promise(r => setTimeout(r, ms)), READY = "typeof ntStarted !== 'undefined' && ntStarted === true";
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 500))); };
// covered = the start screen lies on top everywhere; mixed = several pages can be seen
const STATE = `(()=>{const s=document.getElementById('startScreen'),on=getComputedStyle(s).display!=='none'&&!s.classList.contains('is-done');const top=[[.5,.2],[.3,.4],[.5,.6],[.9,.95]].map(([x,y])=>document.elementFromPoint(innerWidth*x,innerHeight*y));
  return {covered:on&&top.every(e=>e&&(e===s||s.contains(e))),menu:document.body.classList.contains('on-menu')&&mainGrid.classList.contains('hidden')&&!on,login:!loginScreen.classList.contains('hidden'),text:startText.textContent,retry:!startRetry.classList.contains('hidden'),auth:(localStorage.pocketbase_auth||'').length>50,play:!!s.querySelector('.is-playing video')}})()`;
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8143)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    await s.call('POST', '/api/pinn/families/create', { name: 'Exemplo', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const f = await s.login('Exemplo', 'Maria', 'senha-teste-1');
    const a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, f.token)).json;
    const page = async (size) => {
      const p = await b.page(size);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const F=window.fetch;window.fetch=async(u,o)=>{const x=String((u&&u.url)||u),M=sessionStorage.MODE||'';if(M&&x.includes('/api/')){const [w,v]=M.split('|');if(w==='*'||x.includes(w)){if(v==='503')return new Response('{}',{status:503});const t=performance.now();await new Promise(r=>setTimeout(r,Math.max(0,Number(v)-t)));}}return F(u,o)}})()` });
      return p;
    };
    const signIn = async (p) => { await p.send('Page.navigate', { url: s.base + '/icon-192.png' }); await pause(300); await p.eval(`localStorage.setItem('pocketbase_auth', ${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))}); 0`); };
    const mode = (p, m) => p.eval(`sessionStorage.MODE=${JSON.stringify(m)};0`);
    const go = async (p) => { await p.send('Page.navigate', { url: s.base + '/?x=' + Date.now() }); await p.until("!!window.startText&&typeof mainGrid!=='undefined'&&typeof startDone==='function'", 10000); return Date.now(); };
    const opened = async (p, t) => (await p.until(`${STATE}.menu`, 30000)) ? Date.now() - t : -1;

    { // the first start on this device, the data takes 12 s
      const p = await page({ width: 396, height: 858 }); await signIn(p); await mode(p, 'pinn/areas|12000');
      const t = await go(p); await pause(3000);
      let x = await p.eval(STATE); ok(x.covered && !x.menu, 'primeira vez, servidor lento: só se vê o ecrã de arranque', x);
      ok(await p.until(`${STATE}.play`, 6000), 'a animação está a andar');
      ok(await p.eval("(async()=>{const v=document.querySelector('#startScreen video'),q=v.getVideoPlaybackQuality(),n=q.totalVideoFrames;const c=document.createElement('canvas');c.width=c.height=8;const g=c.getContext('2d');g.drawImage(v,0,0,20,20,0,0,8,8);return v.videoWidth===480&&g.getImageData(0,0,1,1).data[3]<20})()"), 'a animação tem fundo transparente');
      if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-arranque.png');
      await pause(3500); x = await p.eval(STATE); ok(x.covered && /base de dados/.test(x.text) && await p.eval("/abraço ao programador/.test(startNote.innerText)&&startNote.offsetHeight>0"), 'diz que está a conectar à base de dados, com a mensagem', x);
      ok(await opened(p, t) > 0, 'abre no Menu quando os dados chegam'); ok(!p.errors.length, 'sem erros de programa', p.errors);
      // later starts: data on the device
      await p.until(READY, 20000); await pause(2500); await mode(p, '');
      let d = await opened(p, await go(p)); ok(d >= 0 && d < 4000, 'servidor acordado: abre logo (' + d + ' ms)');
      await p.until(READY, 20000);
      await mode(p, '*|14000'); let t2 = await go(p); await pause(9000); x = await p.eval(STATE);
      ok(x.covered && !x.retry && !(await p.eval("[...startScreen.querySelectorAll('button')].some(b=>b.offsetHeight>0)")), 'servidor a dormir: a animação fica e não há como abrir com dados antigos', x);
      if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-dormir.png');
      d = await opened(p, t2); ok(d > 12000 && d < 20000, 'abre sozinho quando o servidor responde (' + d + ' ms)');
      ok(await p.eval("members.length>0&&!!familyRecordId&&familyProfiles.length>0"), 'com a família e os perfis');
      ok(await p.until(READY, 30000), 'e continua sozinho quando o servidor responde'); ok(await p.until("familySyncState==='ok'", 15000), 'fica sincronizado', await p.eval('familySyncState'));
      await p.until(READY, 20000); await mode(p, '*|503'); let t3 = await go(p); await pause(7000); x = await p.eval(STATE); ok(x.covered && x.auth && !x.login, 'erro 503: não abre, e a sessão mantém-se', x);
      await mode(p, ''); d = await opened(p, t3); ok(d > 0, 'e abre quando o erro passa'); await p.until(READY, 20000); await pause(2000);
      await mode(p, 'pinn/areas|503'); await go(p); ok(await p.until(`${STATE}.retry`, 12000) && (await p.eval(STATE)).covered, 'os dados não chegam: não abre com os guardados'); await mode(p, '');
      // no internet at all: the page itself comes from the device, the app does not open
      await p.eval('location.reload();0'); await p.until(READY, 30000); await pause(3000);
      ok(await p.until("!!navigator.serviceWorker.controller", 5000), 'a página está guardada no aparelho');
      const off = o => p.send('Network.emulateNetworkConditions', { offline: o, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await off(true); await p.eval('sessionStorage.MODE="";Object.defineProperty(navigator,"onLine",{get:()=>false});location.reload();0').catch(() => 0); await pause(9000); x = await p.eval(STATE);
      ok(x.covered && !x.menu && /Sem ligação à internet/.test(x.text), 'sem internet: não abre e diz porquê', x);
      if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-sem-internet.png');
      t3 = Date.now(); await off(false); ok(await opened(p, t3) > 0, 'a internet volta: abre sozinho');
      await p.until(READY, 30000); p.navigations.length = 0; await pause(3000); ok(!p.navigations.length, 'e não recarrega sozinho depois de abrir', p.navigations);
      ok(!p.errors.length, 'sem erros de programa', p.errors);
      // a login that is really refused still ends the session
      await mode(p, ''); await p.eval("localStorage.setItem('pocketbase_auth',JSON.stringify({...JSON.parse(localStorage.pocketbase_auth),token:JSON.parse(localStorage.pocketbase_auth).token.slice(0,-4)+'AAAA'}));0");
      await go(p); ok(await p.until(`${STATE}.login`, 15000), 'login recusado: pede para entrar'); ok(await p.until("!!document.querySelector('#loginScreen .is-playing video')", 8000), 'a animação também está no ecrã de entrada');
      if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-entrada.png');
    }
    { // nothing on this device and the server fails
      const p = await page({ width: 300, height: 400 }); await signIn(p); await mode(p, 'pinn/areas|503'); await go(p);
      ok(await p.until(`${STATE}.retry`, 12000), 'sem dados e sem servidor: aparece «Tentar novamente»'); const x = await p.eval(STATE); ok(x.covered && !p.errors.length, 'sem páginas misturadas nem avisos técnicos', [x, p.errors]);
      ok(await p.eval('startRetry.getBoundingClientRect().bottom<=innerHeight&&startScreen.scrollHeight<=innerHeight+1'), 'cabe num ecrã de 300x400');
      if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-falha.png');
      await mode(p, ''); const t = Date.now(); await p.eval('startRetry.click();0'); await pause(500); ok(await opened(p, t) > 0, 'o botão volta a ligar');
    }
    for (const width of [300, 360, 396]) { // alarm in the Android app
      const p = await page({ width, height: 780 }); await signIn(p); await go(p); await p.until(READY, 30000); await pause(1500);
      const r = await p.eval(`(async()=>{document.getElementById('hlpTour')?.remove();window.alarmIsAndroidApp=()=>true;alarmList=[{id:'a1',time:'14:23',days:[],date:'2026-12-28',label:'',sound:'soft',on:false,snooze:0},{id:'a2',time:'07:00',days:[1,2,3,4,5],date:'',label:'Tomar o pequeno-almoço com calma',sound:'soft',on:true,snooze:0}];setView('alarm');alarmDraw();
        return [...document.querySelectorAll('.alarm-row')].map(e=>{const t=e.querySelector('.alarm-main span').getBoundingClientRect(),c=e.querySelector('.alarm-clock').getBoundingClientRect(),k=e.querySelector('.alarm-switch').getBoundingClientRect(),R=e.getBoundingClientRect();return {w:t.width,h:R.height,under:c.top>=t.bottom-1,inside:k.right<=R.right&&c.right<=R.right}})})()`);
      ok(r.length === 2 && r.every(x => x.w > 90 && x.h < 190 && x.under && x.inside), 'alarme na app Android legível com ' + width + ' px', r);
      if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-alarme-' + width + '.png');
    }
  } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
