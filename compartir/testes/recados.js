// Compartir - the page is called "Recados" everywhere: menu, search, dictation, notifications, add-on. "Lembrete" stays only for a real reminder
// (tasks, contracts, medication). No server: node compartir/testes/recados.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), root = path.join(__dirname, '../..');
let n = 0, bad = 0; const ok = (c, t, x) => { n++; if (!c) bad++; console.log((c ? 'ok      ' : 'FALHOU  ') + t + (c || x === undefined ? '' : ' -> ' + JSON.stringify(x).slice(0, 700))); };
const files = [path.join(root, 'pb_public/i18n/pt-PT.i18n.js')].concat(fs.readdirSync(path.join(root, 'addons')).map(a => path.join(root, 'addons', a, 'pb_public/i18n')).filter(d => fs.existsSync(d)).flatMap(d => fs.readdirSync(d).filter(f => /\.pt-PT\.js$/.test(f)).map(f => path.join(d, f))));
const texts = files.flatMap(f => fs.readFileSync(f, 'utf8').split('\n').map(l => /^\s*"([^"]+)": (.+?),?$/.exec(l)).filter(Boolean).map(m => [m[1], m[2]])), get = k => (texts.find(t => t[0] === k) || [])[1];
ok(texts.length > 5000, 'textos lidos', texts.length);
for (const k of ['nav.board', 'search.type.board', 'overview.tile.board']) ok(get(k) === '"Recados"', k + ' é Recados', get(k));
ok(get('say.kind.reminder') === '"Recado"', 'o ditado pede para confirmar um Recado', get('say.kind.reminder'));
const wrong = texts.filter(([, t]) => /Lembretes(?! push| dos recados| e resumo|::)/.test(t)).map(t => t[0]);
ok(!wrong.length, 'nenhum texto chama Lembretes à página', wrong);
const note = texts.filter(([k, t]) => /^(push\.board|bell\.act\.board|board\.|account\.push\.board)/.test(k) && /[Ll]embrete/.test(t)).map(t => t[0]).sort();
ok(note.join() === 'account.push.boardReminders,board.pleaseChooseDateTime,board.reminderPast', 'nos Recados, lembrete é só o aviso com hora', note);
ok(JSON.parse(fs.readFileSync(path.join(root, 'addons/board/addon.json'), 'utf8')).name['pt-PT'] === 'Recados', 'o complemento chama-se Recados');
const box = { window: {} }; vm.createContext(box); vm.runInContext(fs.readFileSync(path.join(root, 'pb_public/js/speechparse.js'), 'utf8'), box);
ok(box.vzParse('abre os recados', {})[0].view === 'board' && box.vzParse('novo recado a chave está na mesa', {})[0].kind === 'reminder', 'o ditado conhece Recados');
console.log(`${n} verificações, ${bad} falhas`); process.exit(bad ? 1 : 0);
