// Compartir - drives Microsoft Edge (headless) through its debugging port, without any package. Used by ecra.js.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');
const EDGE = process.env.COMPARTIR_BROWSER || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', '/usr/bin/chromium', '/usr/bin/google-chrome'].find(f => fs.existsSync(f));
async function open() {
  const dir = fs.mkdtempSync(path.join(process.env.COMPARTIR_TMP || os.tmpdir(), 'compartir-edge-'));
  const proc = spawn(EDGE, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !(fs.existsSync(portFile) && fs.readFileSync(portFile, 'utf8').includes('\n')); i++) await new Promise(r => setTimeout(r, 100));
  const [port, wsPath] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waiting = new Map(), listeners = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const w = waiting.get(d.id); waiting.delete(d.id); if (d.error) w[1](new Error(d.error.message)); else w[0](d.result); } else (listeners.get(d.sessionId) || (() => {}))(d);
  };
  const send = (method, params, sessionId) => new Promise((res, rej) => { waiting.set(++id, [res, rej]); ws.send(JSON.stringify({ id, method, params: params || {}, sessionId })); });
  // a window with its own storage
  const page = async ({ width, height, scale = 1, mobile = true, cpu = 1 }) => {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => send(m, p, sessionId), p = { errors: [], requests: [], failed: [], navigations: [] }, byId = {};
    p.context = browserContextId;
    listeners.set(sessionId, (d) => {
      if (d.method === 'Runtime.exceptionThrown') p.errors.push((d.params.exceptionDetails.exception || {}).description || d.params.exceptionDetails.text);
      if (d.method === 'Page.frameRequestedNavigation') p.navigations.push(d.params.url);
      if (d.method === 'Network.requestWillBeSent') { byId[d.params.requestId] = { url: d.params.request.url, method: d.params.request.method, bytes: 0, at: Date.now() }; p.requests.push(byId[d.params.requestId]); }
      if (d.method === 'Network.responseReceived' && byId[d.params.requestId]) { byId[d.params.requestId].status = d.params.response.status; byId[d.params.requestId].worker = d.params.response.fromServiceWorker; }
      if (d.method === 'Network.loadingFinished' && byId[d.params.requestId]) byId[d.params.requestId].bytes = d.params.encodedDataLength;
      if (d.method === 'Page.javascriptDialogOpening') { p.errors.push('dialog: ' + d.params.message); s('Page.handleJavaScriptDialog', { accept: true }); }
    });
    await Promise.all([s('Page.enable'), s('Runtime.enable'), s('Network.enable'), s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile }), s('Emulation.setCPUThrottlingRate', { rate: cpu })]);
    p.send = s;
    p.eval = async (code) => { const r = await s('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text); return r.result.value; };
    p.until = async (code, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (await p.eval(code)) return true; } catch (e) { /* page changes */ } await new Promise(r => setTimeout(r, 100)); } return false; };
    p.shot = async (file) => fs.writeFileSync(file, Buffer.from((await s('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    return p;
  };
  // notifications and location: allow them; and run code in the service worker of a page
  const grant = (p, origin) => send('Browser.grantPermissions', { origin, browserContextId: p.context, permissions: ['notifications', 'geolocation'] });
  const worker = async (p, code) => {
    const { targetInfos } = await send('Target.getTargets'), w = targetInfos.find(x => x.type === 'service_worker' && x.browserContextId === p.context);
    const { sessionId } = await send('Target.attachToTarget', { targetId: w.targetId, flatten: true });
    const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }, sessionId);
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
    return r.result.value;
  };
  const close = async () => { try { await send('Browser.close'); } catch (e) { proc.kill(); } await new Promise(r => setTimeout(r, 800)); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }); } catch (e) { console.log('Pasta temporária por apagar: ' + dir); } };
  return { page, close, grant, worker };
}
// Page expression: what is painted purple inside an element (computed colours), as a list
const purple = root => `(()=>{const out=[];[${root},...${root}.querySelectorAll('*')].filter(e=>e.checkVisibility()).forEach(e=>{const c=getComputedStyle(e);
  ['color','backgroundColor','backgroundImage','borderTopColor','fill','stroke','boxShadow'].forEach(k=>{for(const m of c[k].matchAll(/(rgba?|color)\\((?:srgb )?([^)]*)\\)/g)){let [r,g,b,a=1]=m[2].split(/[ ,\/]+/).map(Number);if(m[1]==='color'){r*=255;g*=255;b*=255}
  const hi=Math.max(r,g,b),d=hi-Math.min(r,g,b);if(a&&d>12&&hi===b&&r>g+6)out.push((e.id||e.className.baseVal||e.className||e.tagName)+' '+k+' '+m[0])}})});return [...new Set(out)]})()`;
module.exports = { open, purple };
