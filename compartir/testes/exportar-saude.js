// Compartir - the export of a family admin holds only the health data they see in the app (own and children's); the main admin's stays complete.
// node compartir/testes/exportar-saude.js <pocketbase>       Only invented data.
'use strict';
const { start } = require('./servidor');
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 500))); };
(async () => {
  const s = await start(process.argv[2], Number(process.env.COMPARTIR_PORT || 8126));
  try {
    const main = await s.login('', 'Admin', s.adminPassword);
    const account = async (user, pw) => { const l = await s.login('Um', user, pw); return (await s.call('POST', '/api/pinn/password', { oldPassword: pw, newPassword: pw + '-2' }, l.token)).json.token; };
    await s.call('POST', '/api/pinn/families/create', { name: 'Um', adminName: 'Maria', adminPassword: 'senha-teste-1' }, main.token);
    const maria = await account('Maria', 'senha-teste-1'), who = { Maria: maria };
    for (const u of ['Rui', 'Bia']) { await s.call('POST', '/api/pinn/users/create', { username: u, password: 'senha-membro-1', role: 'member' }, maria); who[u] = await account(u, 'senha-membro-1'); }
    const me = {}; for (const u of Object.keys(who)) {
      me[u] = (await s.call('GET', '/api/pinn/health', undefined, who[u])).json.me;
      ok((await s.call('POST', '/api/pinn/health', { member: me[u], data: { note: 'SAUDE-' + u } }, who[u])).status === 200, 'dados inventados de ' + u);
    }
    // Bia is a child: birthday ten years ago
    const areas = (await s.call('POST', '/api/pinn/areas', { state: {} }, maria)).json, area = (areas.areas || []).find(a => a.data && Array.isArray(a.data.members));
    area.data.members.find(m => m.id === me.Bia).birthday = (new Date().getFullYear() - 10) + '-01-01';
    ok((await s.call('POST', '/api/pinn/areas/save', { area: area.name, expectedUpdated: area.updated, data: area.data }, maria)).status === 200, 'a Bia é menor');
    const family = (await s.call('GET', '/api/pinn/export/overview', undefined, maria)).json;
    const seen = async (tok) => (await s.call('GET', '/api/pinn/export/collection?name=health&family=' + family.family.id, undefined, tok)).text.match(/SAUDE-\w+/g) || [];
    const app = (await s.call('GET', '/api/pinn/health', undefined, maria)).text.match(/SAUDE-\w+/g).sort().join(), out = (await seen(maria)).sort().join();
    ok(app === 'SAUDE-Bia,SAUDE-Maria', 'na app, a administradora vê os seus dados e os da menor', app);
    ok(out === app, 'a exportação da administradora tem exatamente os mesmos', out);
    ok((family.collections.find(c => c.name === 'health') || {}).count === 2 && family.omitted.records >= 1, 'o resumo conta só esses e diz que falta um', family);
    ok(!(await seen(who.Rui)).length, 'um membro não exporta');
    ok((await seen(main.token)).length === 3, 'administrador principal: cópia completa para mudar de servidor');
  } finally { await s.stop(); }
  console.log(`\n${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
