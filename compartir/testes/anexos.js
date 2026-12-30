// Compartir - attachments straight from Supabase: moving there, using them, failures and the way back. "rclone serve s3" plays Supabase.
// node compartir/testes/anexos.js <pocketbase> <rclone>       (needs "sh", e.g. from Git) Only invented data.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), net = require('net');
const { spawn } = require('child_process');
const { start, ROOT } = require('./servidor');
const [, , PB, RC] = process.argv, pause = ms => new Promise(r => setTimeout(r, ms));
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 400))); };
(async () => {
  const dir = fs.mkdtempSync(path.join(process.env.COMPARTIR_TMP || os.tmpdir(), 'compartir-s3-')), root = path.join(dir, 's3'), exe = path.resolve(RC), P3 = 8141;
  fs.mkdirSync(path.join(root, 'compartir'), { recursive: true });
  const E = { SUPABASE_S3_ENDPOINT: 'http://127.0.0.1:' + P3, SUPABASE_S3_REGION: 'us-east-1', SUPABASE_S3_KEY_ID: 'chave', SUPABASE_S3_SECRET: 'segredo-de-teste' };
  const RE = { RCLONE_CONFIG_SB_TYPE: 's3', RCLONE_CONFIG_SB_PROVIDER: 'Other', RCLONE_CONFIG_SB_FORCE_PATH_STYLE: 'true', RCLONE_CONFIG_SB_NO_CHECK_BUCKET: 'true', RCLONE_CONFIG_SB_ENDPOINT: E.SUPABASE_S3_ENDPOINT, RCLONE_CONFIG_SB_REGION: 'us-east-1', RCLONE_CONFIG_SB_ACCESS_KEY_ID: 'chave', RCLONE_CONFIG_SB_SECRET_ACCESS_KEY: 'segredo-de-teste', RCLONE_CONFIG: path.join(dir, 'none.conf'), RCLONE_RETRIES: '1', RCLONE_LOW_LEVEL_RETRIES: '1', RCLONE_CONTIMEOUT: '3s', RCLONE_LOG_LEVEL: 'ERROR' };
  let s3 = null, asked = [];
  // in between: notes every request and corrects one answer - rclone names <InitiateMultipartUploadResult> wrongly (without "Result"),
  // so that PocketBase could not send files in parts (from 5 MB). Amazon and Supabase use the right name.
  const between = net.createServer(c => {
    const u = net.connect(P3 + 1, '127.0.0.1'); c.on('error', () => u.destroy()); u.on('error', () => c.destroy());
    c.on('data', d => { const m = d.toString('latin1').match(/^(GET|PUT|POST|HEAD|DELETE) (\S+) HTTP/); if (m) asked.push(m[1] + ' ' + m[2]); u.write(d); });
    u.on('data', d => { let t = d.toString('latin1'); if (t.includes('<InitiateMultipartUpload>')) { t = t.replace(/(<\/?InitiateMultipartUpload)>/g, '$1Result>').replace(/Content-Length: (\d+)/, (x, k) => 'Content-Length: ' + (Number(k) + 12)); d = Buffer.from(t, 'latin1'); } c.write(d); });
    c.on('end', () => u.end()); u.on('end', () => c.end());
  }).listen(P3, '127.0.0.1');
  const s3on = async () => { s3 = spawn(exe, ['serve', 's3', '--auth-key', 'chave,segredo-de-teste', '--addr', '127.0.0.1:' + (P3 + 1), '--vfs-cache-mode', 'off', '--dir-cache-time', '0s', root], { env: { ...process.env, RCLONE_CONFIG: RE.RCLONE_CONFIG } }); s3.stderr.on('data', () => {}); await pause(1500); };
  const s3off = async () => { s3.kill(); await pause(500); };
  // never wait synchronously: the storage server above writes into a pipe that this program has to read
  const run = (cmd, a, env) => new Promise(res => { const p = spawn(cmd, a, { env: { ...process.env, ...RE, ...env } }); let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); const k = setTimeout(() => p.kill(), 25000); p.on('close', code => { clearTimeout(k); res({ code, out }); }); });
  const rc = (...a) => run(exe, a);
  // attachments() of the real start script, with the real lock and put
  const lines = fs.readFileSync(path.join(ROOT, 'compartir/render/start.sh'), 'utf8').split(/\r?\n/).filter(l => /^(lock|put)\(\)/.test(l)).join('\n');
  const script = path.join(dir, 'p.sh'); fs.writeFileSync(script, `set -eu\nrclone() { "$RCEXE" "$@"; }\nR=sb:compartir; B=compartir; FILTER=x\n${lines}\n. "$ANEXOS"\nattachments\necho "MODO=$COMPARTIR_ANEXOS FILTRO=$FILTER"\n`);
  const prepare = (on) => run('sh', [script.replace(/\\/g, '/')], { RCEXE: exe.replace(/\\/g, '/'), ANEXOS: path.join(ROOT, 'compartir/render/anexos.sh').replace(/\\/g, '/'), ANEXOS_DIRETOS: on ? '1' : '' });
  const files = (d) => { const o = []; const w = x => { if (fs.existsSync(x)) for (const e of fs.readdirSync(x, { withFileTypes: true })) e.isDirectory() ? w(path.join(x, e.name)) : o.push(path.join(x, e.name).slice(d.length + 1).replace(/\\/g, '/')); }; w(d); return o; };
  const old = path.join(root, 'compartir/files/storage'), own = path.join(root, 'compartir-anexos');
  let s = null;
  try {
    await s3on(); s = await start(PB, 8140); const store = path.join(s.dir, 'pb_data', 'storage'), wipe = () => fs.rmSync(store, { recursive: true, force: true });
    const main = await s.login('', 'Admin', s.adminPassword);
    const fam = async (name) => { await s.call('POST', '/api/pinn/families/create', { name, adminName: 'Ana', adminPassword: 'senha-teste-1' }, main.token); return s.login(name, 'Ana', 'senha-teste-1'); };
    const a = await fam('Um'), b = await fam('Dois');
    const png = fs.readFileSync(path.join(ROOT, 'pb_public/icon-192.png'));
    const send = async (title, body, name, type) => { const f = new FormData(); f.set('family', a.user.family); f.set('title', title); f.set('files', new Blob([body], { type }), name); return s.call('POST', '/api/collections/documents/records', f, a.token); };
    const get = async (rec, i = 0, who = a, q = '', h = {}) => { const t = (await s.call('POST', '/api/files/token', {}, who.token)).json; const r = await fetch(`${s.base}/api/files/documents/${rec.id}/${rec.files[i]}?token=${t && t.token || ''}${q}`, { headers: h }); return { status: r.status, type: r.headers.get('content-type'), disp: r.headers.get('content-disposition'), data: Buffer.from(await r.arrayBuffer()) }; };
    const d1 = (await send('Antigo', png, 'foto.png', 'image/png')); ok(d1.status === 200, 'preparação: documento antigo guardado', d1.text); const o1 = d1.json, was = await get(o1);
    ok(was.data.equals(png), 'preparação: abre no modo atual', was.status);
    await rc('copy', path.join(s.dir, 'pb_data'), 'sb:compartir/files', '--exclude=/*.db', '--exclude=/*.db-*');

    let r = await prepare(false); ok(r.code === 0 && /MODO=0 FILTRO=x$/m.test(r.out) && !fs.existsSync(own), 'desligado: nada muda', r);
    r = await prepare(true); ok(r.code === 0 && /MODO=1 .*storage/.test(r.out), 'ligar: bucket criado e modo ativo', r);
    ok(files(own).sort().join() === files(old).sort().join() && files(own).length > 0, 'todos os anexos mudaram', [files(own), files(old)]); ok(fs.readFileSync(path.join(own, 'x').slice(0, -1) + files(own).find(f => /\.png$/.test(f))).equals(png), 'o conteúdo é igual');

    const env = { ...E, COMPARTIR_ANEXOS: '1', COMPARTIR_ANEXOS_BUCKET: 'compartir-anexos' };
    await s.restart(env, () => { wipe(); asked = []; }); await pause(1500);
    const got = () => asked.filter(x => x.startsWith('GET /compartir-anexos/') && x.includes(o1.id)).length; ok(files(store).length === 0 && got() === 0, 'o arranque não descarrega nenhum anexo', asked);
    let g = await get(o1); ok(g.data.equals(png) && g.type === was.type && g.disp === was.disp, 'anexo antigo abre igual, vindo do bucket', [g.status, g.type, g.disp, was.type, was.disp]);
    ok(got() === 1, 'abrir um anexo é um só pedido ao Supabase', got()); g = await get(o1, 0, b); ok(g.status >= 400, 'a outra família continua sem acesso', g.status);
    g = await get(o1, 0, a, '', { Range: 'bytes=0-9' }); ok(g.status === 206 && g.data.length === 10, 'leitura parcial (vídeo e áudio)', [g.status, g.data.length]);
    const big = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(12 * 1048576, 7)]), d2 = await send('Novo', big, 'grande.pdf', 'application/pdf'); ok(d2.status === 200, 'enviar 12 MB', d2.text); const o2 = d2.json || {};
    ok(files(own).some(f => f.includes(o2.id)) && files(store).length === 0, 'o anexo novo vai direto para o bucket', files(store)); g = await get(o2); ok(g.data.equals(big), 'e abre igual', g.status);
    const r3 = await send('Apagar', png, 'apagar.png', 'image/png'), d3 = r3.json || {}; ok(r3.status === 200, 'enviar outro logo a seguir', r3); await s.call('DELETE', '/api/collections/documents/records/' + d3.id, undefined, a.token); await pause(1500); ok(!files(own).some(f => f.includes(d3.id)), 'apagar o documento apaga-o logo no bucket');
    const x = await s.call('GET', `/api/pinn/export/file/documents/${o1.id}/${o1.files[0]}`, undefined, a.token); ok(x.status !== 500, 'a exportação não dá erro', [x.status, x.text.slice(0, 80)]);
    const su = await s.superuser(), st = (await s.call('GET', '/api/settings', undefined, su)).json; ok(st && st.s3.enabled && !JSON.stringify(st).includes('segredo-de-teste'), 'a chave não aparece nas definições', st && st.s3);
    ok(!fs.readFileSync(path.join(s.dir, 'pb_data/data.db')).includes('segredo-de-teste'), 'a chave não fica na base de dados');
    await s.call('PATCH', '/api/settings', { meta: { appName: 'Compartir' } }, su); g = await get(o1); ok(g.data.equals(png), 'continua depois de mudar definições', g.status);
    await s.call('POST', '/api/crons/pinnOrphans', {}, su); await pause(800); ok(files(own).some(f => f.includes(o1.id)), 'a limpeza de órfãos não toca no bucket');

    await s3off(); const t0 = Date.now(), f1 = await send('Falha', png, 'f.png', 'image/png'), f2 = await get(o1);
    ok(f1.status >= 400 || f1.status === 0, 'sem Supabase o envio dá erro em vez de fingir que guardou', [f1.status, f1.text]); ok(f2.status >= 400, 'e abrir dá erro', f2.status);
    ok((await s.call('GET', '/api/health')).status === 200 && Date.now() - t0 < 45000, 'o resto da app continua a responder', Date.now() - t0);
    r = await prepare(true); ok(r.code === 1 && !/MODO=/.test(r.out), 'arranque sem Supabase: para e não inicia vazio', r);
    await s3on(); g = await get(o1); ok(g.data.equals(png), 'volta a funcionar quando o Supabase volta', g.status);

    r = await prepare(true); ok(r.code === 0 && fs.existsSync(old), 'segundo arranque: cópia antiga ainda guardada', r);
    r = await prepare(false); ok(r.code === 0 && /MODO=0/.test(r.out) && files(old).some(f => f.includes(o2.id)) && !fs.existsSync(path.join(root, 'compartir/lock/anexos')), 'desligar: os anexos novos voltam', r);
    await s.restart({ ...E, COMPARTIR_ANEXOS: '0' }, async () => { wipe(); await rc('copy', 'sb:compartir/files', path.join(s.dir, 'pb_data')); });
    g = await get(o1); ok(g.data.equals(png) && g.type === was.type, 'modo anterior: antigo abre', [g.status, g.type]); g = await get(o2); ok(g.data.equals(big), 'modo anterior: novo abre', [g.status, g.type, g.disp]); console.log('        tipo do ficheiro novo depois de voltar:', g.type, g.disp);
    r = await prepare(true); fs.writeFileSync(path.join(dir, 'm'), String(Math.floor(Date.now() / 1000) - 8 * 86400)); await rc('copyto', path.join(dir, 'm'), 'sb:compartir/lock/anexos', '--ignore-times');
    r = await prepare(true); ok(r.code === 0 && !files(old).length && files(own).some(f => f.includes(o1.id)), '7 dias depois a cópia antiga é removida e o bucket fica', r);
    r = await prepare(false); ok(r.code === 0 && files(old).some(f => f.includes(o1.id)), 'mesmo então ainda se pode voltar atrás', r);
  } finally { if (s) await s.stop(); if (s3) await s3off(); between.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
  console.log(`${n} verificações, ${bad} falhas\nANEXOS: ${bad ? 'FALHOU' : 'OK'}`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
