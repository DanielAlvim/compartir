// Compartir - the SOS button with a pretended location: the alert carries the place, no SMS is opened,
// the other member gets the notification and the alert, only after the question is answered with yes, a late or older location is told as such, and without internet the app says so, offers 112 and tries again.
// node compartir/testes/sos.js <pocketbase>       Only invented data and numbers.
'use strict';
const { start } = require('./servidor'), { open } = require('./navegador');
const READY = "typeof ntStarted !== 'undefined' && ntStarted === true", pause = ms => new Promise(r => setTimeout(r, ms));
const UA = { android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' };
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 600))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8122)), b = await open();
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    const family = async (name) => {
      await s.call('POST', '/api/pinn/families/create', { name, adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
      const f = await s.login(name, 'Maria', 'senha-teste-1');
      const a = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-teste-1', newPassword: 'senha-teste-2' }, f.token)).json;
      await s.call('POST', '/api/pinn/users/create', { username: 'Rui', password: 'senha-rui-1', role: 'member' }, a.token);
      const r = await s.login(name, 'Rui', 'senha-rui-1'); a.rui = (await s.call('POST', '/api/pinn/password', { oldPassword: 'senha-rui-1', newPassword: 'senha-rui-2' }, r.token)).json; return a;
    };
    const load = async (a, ua, where, size = { width: 390, height: 844 }) => {
      const p = await b.page(size);
      await p.send('Emulation.setUserAgentOverride', { userAgent: ua });
      if (where) { await b.grant(p, s.base); await p.send('Emulation.setGeolocationOverride', where); }
      await p.send('Page.navigate', { url: s.base + '/icon-192.png' }); await pause(300);
      await p.eval(`localStorage.setItem('pocketbase_auth', ${JSON.stringify(JSON.stringify({ token: a.token, record: a.record }))}); 0`);
      await p.send('Page.navigate', { url: s.base + '/' }); await p.until(READY, 40000); await pause(2500);
      await p.eval("document.querySelector('#abBanner .ab-b-x')?.click();0");
      await p.eval("(()=>{const me=famMyMemberId(),rui=members.find(m=>m.id!==me);emergencyPasses={[rui.id]:{phone:'+351 912 000 001'},[me]:{phone:'912 000 002',contacts:[{name:'Avó',phone:'912 000 003'}]}};})()");
      p.navigations.length = 0; return p;
    };
    const ask = p => p.eval("menuSosBtn.click();0"), press = async p => { await ask(p); await p.eval("sosAskYes.click();0"); }, alarms = async (a) => ((await s.call('GET', '/api/pinn/sos', undefined, a.token)).json || {}).sos || [];
    const sms = p => p.eval("(()=>{const e=document.getElementById('sosSms');if(!e)return null;const r=e.getBoundingClientRect();return {href:decodeURIComponent(e.getAttribute('href')),h:r.height,seen:r.width>0&&r.left>=0&&r.right<=innerWidth}})()");
    const LISBON = { latitude: 38.71234, longitude: -9.14321, accuracy: 25 };
    const [one, two, three, four] = [await family('Um'), await family('Dois'), await family('Tres'), await family('Quatro')];
    await Promise.all([
      (async () => {
        const p = await load(one, UA.android, LISBON), rui = await load(one.rui, UA.android); await ask(p); await pause(600);
        const q = await p.eval("fzModal2.checkVisibility()&&fzModal2Body.innerText"); ok(/Confirma enviar o SOS\?/.test(q) && /localização/.test(q) && await p.eval("getComputedStyle(document.querySelector('.sos-siren')).animationName") === 'sosAsk', 'pergunta se confirma o envio, com a sirene animada', q);
        if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-pergunta.png');
        ok(!(await alarms(one)).length, 'antes do sim nada foi enviado'); await p.eval("sosAskYes.click();0");
        ok(await p.until("sosOpenId!==''", 12000), 'o alerta sai e a janela do SOS abre'); await pause(800);
        const [a] = await alarms(one); ok(a && a.pos && Math.abs(a.pos.lat - 38.71234) < 1e-4 && a.pos.accuracy === 25, 'a família recebe a localização e a precisão', a);
        ok(!(await sms(p)) && !p.navigations.some(u => u.startsWith('sms:')), 'não há botão de SMS nem se abrem as mensagens', p.navigations);
        if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-enviado.png');
        ok(await rui.until("sosOpenId!==''&&document.getElementById('sosCard').checkVisibility()", 40000) && await rui.eval("/Maria/.test(sosCard.innerText)"), 'o alerta abre no telemóvel do outro membro, com o nome', await rui.eval('sosCard.innerText'));
        const bell = await s.call('GET', '/api/pinn/notices', undefined, one.rui.token); ok(bell.status === 200 && /"tag":"sos-|sos=/.test(bell.text), 'a notificação do SOS fica também no sino do outro membro', bell.text);
        // a better place arrives later: same alarm, no second one
        await p.send('Emulation.setGeolocationOverride', { ...LISBON, latitude: 38.7125, accuracy: 8 });
        for (let i = 0; i < 40 && ((await alarms(one))[0].pos || {}).accuracy !== 8; i++) await pause(250);
        const l = await alarms(one); ok(l.length === 1 && l[0].pos.accuracy === 8 && l[0].count === 1, 'uma localização melhor junta-se ao mesmo alerta', l);
        await s.call('POST', '/api/pinn/sos/end', { id: a.id }, one.token);
        const late = await s.call('POST', '/api/pinn/sos/trigger', { lat: 38.7, lon: -9.1, accuracy: 5, only: a.id }, one.token);
        ok(late.status === 200 && !(await alarms(one)).some(q => q.active), 'depois de "Estou bem", uma localização atrasada não volta a dar o alarme', late.text);
        ok(!p.errors.length && !rui.errors.length, 'sem erros de programa', [p.errors, rui.errors]);
      })(),
      (async () => {
        const p = await load(two, UA.iphone, null, { width: 300, height: 400 }); await press(p); ok(await p.until("sosOpenId!==''", 12000), 'sem localização, o alerta sai na mesma'); await pause(500);
        ok(!(await sms(p)) && !p.navigations.some(u => u.startsWith('sms:')), 'iPhone: sem SMS', p.navigations);
        ok(await p.eval('document.documentElement.scrollWidth<=innerWidth'), 'cabe no ecrã de 300x400');
        const old = Date.now() - 50 * 60000, r = await s.call('POST', '/api/pinn/sos/trigger', { lat: 38.7, lon: -9.1, accuracy: 900, time: old }, two.token);
        const [a] = await alarms(two); ok(r.status === 200 && a.pos && a.pos.time === old, 'uma localização antiga mantém a sua hora', a);
      })(),
      (async () => {
        const p = await load(three, UA.android, LISBON);
        const net = off => p.send('Network.emulateNetworkConditions', { offline: off, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
        await net(true); await press(p); ok(await p.until("document.getElementById('sosCard').innerText.includes('O alerta não foi enviado')", 25000), 'sem internet: diz que o alerta não saiu');
        ok(!(await sms(p)) && !p.navigations.some(u => u.startsWith('sms:')), 'sem internet: também não abre SMS', p.navigations);
        ok(await p.eval("!!document.querySelector('#sosCard a[href=\"tel:112\"]')"), 'sem internet: botão para ligar 112');
        if (process.env.COMPARTIR_FOTO) await p.shot(process.env.COMPARTIR_FOTO + '-sem-internet.png');
        ok(!(await alarms(three)).length, 'nada chegou ao servidor'); await net(false);
        for (let i = 0; i < 80 && !(await alarms(three)).length; i++) await pause(250);
        const l = await alarms(three); ok(l.length === 1 && l[0].pos, 'quando a internet volta, o alerta sai sozinho uma vez', l);
        ok(await p.until("sosOpenId!==''", 8000), 'e a janela passa a "enviado"');
      })(),
      (async () => {
        const p = await load(four, UA.android, LISBON); await ask(p); await pause(1200); await p.eval("sosAskNo.click();0"); await pause(600); const off = await p.eval('famSosWatch===null'); await ask(p); await pause(600); await p.eval("fzModal2Close.click();0"); await pause(4000);
        ok(!(await alarms(four)).length && !p.navigations.some(u => u.startsWith('sms:')) && off && await p.eval("famSosWatch===null&&fzModal2.classList.contains('hidden')"), 'Não ou fechar: não há alerta, nem SMS, e a localização é desligada');
      })(),
    ]);
  } finally { await b.close(); await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
