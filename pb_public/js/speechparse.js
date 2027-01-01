/* pinn. – Adding by voice: what a spoken Portuguese sentence means (js/speechparse.js, since 2.3.0)
   vzParse(text, { now, page, members, vehicles }) -> [{ kind, ... }] ; [] = not understood. Only reads the sentence: no page, no network,
   nothing is saved here (that is js/speech.js, after the person has confirmed). Test: compartir/testes/voz-frases.js
   Kinds: open { view } · task · event · reminder · shopping · pantry · glucose · maint · recipe · expense · vehicle · chat · habit · win · book · alarm · appointment · med · diary
   Order: a named kind ("nova tarefa", "às compras", "lembra-me") > the page the microphone belongs to > the verb > a guess.
   Since 2.7.0 a page takes everything that does not name another destination; the diary and the small wins take the sentence as it is.
   All patterns work on the folded text (lower case, no accents); it is as long as the original, so what is found can be cut from both. */
const VZ_DAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const VZ_MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const VZ_WORDS = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quinze: 15,
  dezasseis: 16, dezassete: 17, dezoito: 18, dezanove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, mil: 1000 };
const VZ_W = Object.keys(VZ_WORDS).sort((a, b) => b.length - a.length).join('|');
const VZ_N = `(?:\\d{1,3}(?:[. ]\\d{3})+(?:,\\d+)?|\\d+(?:[.,]\\d+)?|\\b(?:${VZ_W})(?: e (?:${VZ_W}))*\\b)`;   // 40 · 12,50 · 1.200 · cento e dez
const VZ_VERB = '(?:adicion(?:a|ar|e|as)|acrescent(?:a|ar|e)|junt(?:a|ar|e)|cri(?:a|ar|e)|faz(?:er)?|poe|por|ponha|met(?:e|er)|regist(?:a|ar|e|as)|marc(?:a|ar)|marque|agend(?:a|ar|e)|anot(?:a|ar|e)|apont(?:a|ar|e)|escrev(?:e|er|a)|abr(?:e|ir))';
const VZ_ADD = '(?:adicion(?:a|ar|e|as)|acrescent(?:a|ar|e)|cri(?:a|ar|e))';   // only ever "add"; "marcar" or "fazer" may be the thing to do
const VZ_REMIND = '(?:nao me deixes? esquecer|(?:lembra|recorda)(?:r)?[- ]?(?:me|nos)|lembre-me)';
// a named kind, with or without "adicionar (uma) nova" before it
const VZ_NOUNS = { task: 'tarefas?', event: 'eventos?|compromissos?', reminder: 'lembretes?|recados?', maint: 'manutenc(?:ao|oes)', recipe: 'receitas?', expense: 'despesas?|gastos?',
  glucose: 'glicemia|glicose', habit: 'habitos?', shopping: '(?:(?:artigos?|produtos?) )?(?:(?:a|as|na|nas|para a|para as) )?(?:lista(?: d[eo]s? (?:compras|supermercado))?|compras)', pantry: '(?:(?:a|na|para a) )?despensa', vehicle: 'abastecimento', chat: 'mensage(?:m|ns)',
  med: 'medicamentos?|remedios?', alarm: 'alarmes?|despertador', win: '(?:pequenas? )?vitorias?', book: 'livros?' };
// … or behind it: "leite e ovos às compras"
const VZ_ENDS = { shopping: '(?:as|a|na|nas|para a|para as) (?:(?:minha|nossa) )?(?:lista(?: d[eo]s? (?:compras|supermercado))?|compras)', pantry: '(?:a|na|para a) despensa', event: '(?:no|ao|na|a) (?:calendario|agenda)',
  reminder: '(?:aos|nos) (?:lembretes|recados)', task: '(?:as|nas) tarefas', expense: '(?:as|nas) (?:financas|despesas)' };
const VZ_PAGES = { tasks: 'tarefas', lists: 'compras|lista de compras', calendar: 'calendario|agenda', board: 'lembretes|recados', chat: 'chat|mensagens|conversas', pantry: 'despensa', recipes: 'receitas', mental: 'saude mental', diary: 'diario(?: emocional)?',
  finance: 'despesas|financas|dinheiro', home: 'casa', vehicles: 'veiculos|viaturas|carros', health: 'saude|glicemia', family: 'familia', settings: 'definicoes', overview: 'menu|inicio', habits: 'habitos', wins: 'pequenas vitorias|vitorias', library: 'biblioteca', alarm: 'alarmes?' };
const VZ_KIND_OF_PAGE = { tasks: 'task', household: 'task', lists: 'shopping', calendar: 'event', board: 'reminder', chat: 'chat', pantry: 'pantry', recipes: 'recipe', finance: 'expense', home: 'maint', vehicles: 'vehicle', health: 'glucose', habits: 'habit', wins: 'win', library: 'book', alarm: 'alarm', diary: 'diary', mental: 'diary' };
// "500 mg", "um comprimido", "2 gotas": the dose, kept as it was said
const VZ_DOSE = `(?:\\b(?:meio|meia)|(?<![\\d,.])${VZ_N})\\s*(?:mg|ml|mcg|g|ui|miligramas?|mililitros?|microgramas?|gramas?|unidades?|comprimidos?|capsulas?|pastilhas?|saquetas?|ampolas?|gotas?|colher(?:es)?(?: de (?:sopa|cha|sobremesa))?|inalac(?:ao|oes))\\b`;
// where a second order starts in the same sentence: "… e lembra-me de …"
const VZ_NEXT = new RegExp(`(?:\\s*[,;.]\\s*(?:e )?|\\s+e (?:tambem |depois )?|\\s+depois )(?=(?:${VZ_REMIND}|(?:marca|marcar|marque|agenda|agendar|cria|criar|adiciona|adicionar|acrescenta|acrescentar|regista|registar|manda|mandar|envia|enviar|gastei|paguei|recebi|abasteci|atestei|compra|comprar|preciso de|tenho de)\\s|diz (?:a|ao)\\s|nov[oa] (?:${VZ_NOUNS.task}|${VZ_NOUNS.event}|${VZ_NOUNS.reminder}|${VZ_NOUNS.maint}|${VZ_NOUNS.recipe}|${VZ_NOUNS.expense})\\b))`, 'g');

function vzFold(s) { return Array.from(String(s).normalize('NFC')).map(c => (c.length > 1 ? c : (c.normalize('NFD')[0].toLowerCase() || c)[0])).join(''); }
function vzPad(n) { return String(n).padStart(2, '0'); }
function vzIso(d) { return d.getFullYear() + '-' + vzPad(d.getMonth() + 1) + '-' + vzPad(d.getDate()); }
function vzUp(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function vzNum(s) {
  if (/^\d/.test(s)) return Number(s.replace(/[. ](?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
  return s.split(' e ').reduce((n, w) => n + (VZ_WORDS[w] || 0), 0);
}
// The sentence while it is being read: t as spoken, f folded. take() cuts the first match out of both.
function vzText(text) {
  const s = { t: String(text || '').normalize('NFC').replace(/\s+/g, ' ').trim() };
  s.f = vzFold(s.t);
  s.cut = (i, n) => { s.t = s.t.slice(0, i) + ' ' + s.t.slice(i + n); s.f = s.f.slice(0, i) + ' ' + s.f.slice(i + n); };
  s.take = (re, ok) => {
    const all = new RegExp(re, 'g'); let m;
    while ((m = all.exec(s.f))) { if (!ok || ok(m, s.t.slice(m.index, m.index + m[0].length))) { s.cut(m.index, m[0].length); return m; } if (!m[0]) all.lastIndex++; }
    return null;
  };
  return s;
}
// What is left becomes the title: without loose little words at both ends
function vzTitle(s, articles) {
  let t = s.t.replace(/\s+/g, ' ').trim(), before;
  const lead = articles ? /^(?:[,.:;–-]+|que|de|d[ao]s?|n[ao]s?|para|em|e|o|a|os|as|uma?)\s+/i : /^(?:[,.:;–-]+|que|de|para|em|e)\s+/i;
  do { before = t; t = t.replace(lead, '').replace(/(?:\s+(?:de|d[ao]s?|para|em|n[ao]|e|o|a|às?|ao|até|com)|\s*[,.:;–-]+)$/i, '').trim(); } while (t !== before);
  return vzUp(t);
}

/* ---------- Date and time ---------- */
const VZ_H = '(\\d{1,2}|vinte e uma|vinte e duas|vinte e tres|uma|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)';
const VZ_CLOCK = `${VZ_H}(?:(?:h|:)(\\d{2})?)?(?: horas?)?(?: e (meia|um quarto|\\d{1,2})(?: minutos?)?)?(?: d[ae] (manha|tarde|noite|madrugada))?(?![\\d,.]*\\d)\\b`;
function vzClock(h, m, extra, part, guess) {
  let hour = vzNum(h);
  const min = m ? Number(m) : extra === 'meia' ? 30 : extra === 'um quarto' ? 15 : Number(extra) || 0;
  if (hour > 23 || min > 59) return '';
  if (hour < 12 && (part === 'tarde' || (part === 'noite' && hour > 4))) hour += 12;
  else if (hour === 12 && (part === 'noite' || part === 'madrugada')) hour = 0;
  else if (!part && guess && hour >= 1 && hour <= 6) hour += 12;   // "às 3" is the afternoon; the person sees it before saving
  return vzPad(hour) + ':' + vzPad(min);
}
// early: an alarm clock – "às 6" is the morning, and a bare "7" is a time
function vzWhen(s, now, past, early) {
  const out = { date: '', time: '', end: '' }, day = n => { const d = new Date(now); d.setDate(d.getDate() + n); return vzIso(d); }, guess = !past && !early;
  // "às 15": the grave accent tells the time from "as 2 camisas"; without it only with "horas", "h" or a part of the day
  const isTime = (m, said) => early || /^(?:às|à|pelas|ao)\s/i.test(said) || /\d\s?h|:|horas?|meia|quarto|manha|tarde|noite/.test(m[0]);
  let m = s.take('\\bd?as ' + VZ_CLOCK + ' (?:as|ate as|a) ' + VZ_CLOCK, (x, said) => /das\s/i.test(said));
  if (m) {
    out.time = vzClock(m[1], m[2], m[3], m[4] || m[8], guess); out.end = vzClock(m[5], m[6], m[7], m[8], guess);
  } else if ((m = s.take('\\bdaqui a (' + VZ_N + ') (minutos?|horas?)\\b'))) {
    const d = new Date(now.getTime() + vzNum(m[1]) * (m[2][0] === 'm' ? 60000 : 3600000)); out.date = vzIso(d); out.time = vzPad(d.getHours()) + ':' + vzPad(d.getMinutes());
  } else if ((m = s.take('\\b(?:ao |pelo )?meio[- ]dia(?: e (meia))?\\b'))) out.time = m[1] ? '12:30' : '12:00';
  else if ((m = s.take('\\b(?:as|a|pelas|ate as) ' + VZ_CLOCK, isTime)) || (m = s.take('\\b(\\d{1,2})(?:h|:)(\\d{2})?()()\\b')) || (early && (m = s.take('\\b' + VZ_CLOCK)))) out.time = vzClock(m[1], m[2], m[3], m[4], guess);
  if ((m = s.take('\\b(?:esta|hoje a) (manha|tarde|noite)\\b'))) { out.date = day(0); out.part = m[1]; }
  else if ((m = s.take('\\b(?:de|da|a|pela) (manha|tarde|noite)\\b', (x, said) => !/^a\s/.test(said)))) out.part = m[1];
  if (out.part && !out.time) out.time = { manha: '09:00', tarde: '15:00', noite: '20:00' }[out.part];
  if (out.date) return out;

  const pre = '(?:(?:ate|para|a partir de|ja|no|na|em|de|do) )?';
  if ((m = s.take('\\b' + pre + '(depois de amanha|amanha|hoje|anteontem|ontem)\\b'))) out.date = day({ hoje: 0, amanha: 1, 'depois de amanha': 2, ontem: -1, anteontem: -2 }[m[1]]);
  else if ((m = s.take('\\b(?:daqui a|dentro de) (' + VZ_N + ') (dias?|semanas?|mes(?:es)?|anos?)\\b')) || (m = s.take('\\b(ha) (' + VZ_N + ') (dias?|semanas?)( atras)?\\b'))) {
    const back = m[1] === 'ha', n = vzNum(back ? m[2] : m[1]) * (back ? -1 : 1), u = back ? m[3] : m[2], d = new Date(now);
    if (u[0] === 'm' || u[0] === 'a') { const keep = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n * (u[0] === 'a' ? 12 : 1)); d.setDate(Math.min(keep, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); } else d.setDate(d.getDate() + n * (u[0] === 's' ? 7 : 1));
    out.date = vzIso(d);
  } else if ((m = s.take('\\b' + pre + '(?:dia )?(\\d{1,2}|um) de (' + VZ_MONTHS.join('|') + ')(?: d[eo] (\\d{4}))?\\b')) || (m = s.take('\\b' + pre + 'dia (\\d{1,2})(?:/(\\d{1,2}))?(?:/(\\d{4}))?\\b')) || (m = s.take('\\b(?:a|em|no|para|ate) (\\d{1,2})/(\\d{1,2})(?:/(\\d{4}))?\\b'))) {
    const dd = m[1] === 'um' ? 1 : Number(m[1]), named = m[2] ? VZ_MONTHS.indexOf(m[2]) : -1, mm = named >= 0 ? named : m[2] ? Number(m[2]) - 1 : -1;
    const make = (y, mo) => { const d = new Date(y, mo, dd); return d.getDate() === dd ? vzIso(d) : ''; };
    const y = now.getFullYear(), mo = mm >= 0 ? mm : now.getMonth(), today = day(0);
    out.date = make(m[3] ? Number(m[3]) : y, mo);
    const step = past ? -1 : 1, wrong = past ? out.date > today : out.date < today;
    if (!m[3] && (wrong || !out.date)) out.date = mm >= 0 ? make(y + step, mo) : make(y, mo + step) || make(y, mo + 2 * step);
  } else if ((m = s.take('\\b(?:n?o|para o|este|proximo|no proximo) fim[- ]de[- ]semana\\b'))) out.date = day((6 - now.getDay() + 7) % 7);
  else if ((m = s.take('\\b(?:para a semana|(?:na |para a )?(?:proxima semana|semana que vem))\\b'))) out.date = day(7);
  else {
    const names = '(' + VZ_DAYS.join('|') + ')', tail = '(?:[- ]feira)?(?: que vem| passad[ao])?\\b';
    m = s.take('\\b(?:(?:ja )?(?:n[ao]|d[ao]|de|ate|para|esta|este) )?(?:(?:a|o|proxim[ao]|ultim[ao]) )?' + names + tail, x => /feira|sabado|domingo/.test(x[0]) || /^(?:ja |n[ao] |d[ao] |de |ate |para |est[ae] |proxim|ultim)/.test(x[0]))
      || s.take('\\b' + names + '(?=\\s*$)');
    if (m) { const n = (VZ_DAYS.indexOf(m[1]) - now.getDay() + 7) % 7; out.date = day(past ? (n ? n - 7 : -7) : n || 7); }
  }
  return out;
}

/* ---------- One order ---------- */
function vzMoney(s) {
  const m = s.take('(?:\\bpor |\\bde |\\bem )?(?<![\\d,.])(' + VZ_N + ')\\s*(?:euros?|€|eur\\b)(?: e (' + VZ_N + ')(?: centimos)?)?');
  return m ? vzNum(m[1]) + (m[2] ? vzNum(m[2]) / 100 : 0) : null;
}
// "todos os dias", "de segunda a sexta", "às segundas e quartas" -> "1234567", "12345", "13"; '' = no day said. plural: "na segunda" is one day, not every week
function vzWeek(s, plural) {
  let days = '', m;
  const no = d => VZ_DAYS.indexOf(d) || 7, names = '(' + VZ_DAYS.join('|') + ')';
  if (s.take('\\b(?:todos os dias|cada dia|diariamente|diario)\\b')) return '1234567';
  if (s.take('\\b(?:(?:n?os|em|a?os) )?dias (?:uteis|de semana)\\b')) return '12345';
  if (s.take('\\b(?:(?:n?os|aos|ao|no) )?fi(?:m|ns)[- ]de[- ]semana\\b')) return '67';
  if ((m = s.take('\\bde ' + names + '(?:[- ]feira)? a ' + names + '(?:[- ]feira)?\\b'))) { for (let d = no(m[1]); ; d = d % 7 + 1) { days += d; if (d === no(m[2])) break; } }
  else { const re = '(?:,|\\be\\b|\\b[aàn]?[ao]s?\\b|\\ba\\b|\\s)*\\b' + names + 's' + (plural ? '' : '?') + '(?:[- ]feiras?)?\\b'; while ((m = s.take(re))) days += no(m[1]); }
  return [...new Set(days)].sort().join('');
}
// Fills the kind from what is left of the sentence. null = the sentence has nothing for this kind.
function vzFill(kind, s, o, person) {
  const now = o.now, today = vzIso(now), past = ['expense', 'glucose', 'vehicle'].includes(kind);
  if (kind === 'chat' || kind === 'diary') { const text = vzUp(s.t.trim()); return text ? { kind, text } : null; }
  if (kind === 'shopping') { const text = vzTitle(s); return text ? { kind, text } : null; }
  if (kind === 'pantry') {
    const m = s.take('^\\s*(' + VZ_N + ') ((?:pacotes?|latas?|garrafas?|caixas?|frascos?|sacos?|embalagens|embalagem|quilos?|kg|gramas?|g|litros?|l|unidades?|duzias?) (?:de )?)?'), name = vzTitle(s, true);
    return name ? { kind, name, qty: m ? vzNum(m[1]) : 1, unit: m && m[2] ? m[2].replace(/ de $/, '').trim() : '' } : null;
  }
  if (kind === 'glucose') {
    const w = vzWhen(s, now, true), v = s.take('(?<![\\d,.])(' + VZ_N + ')(?:\\s*(?:mg(?:/dl)?|miligramas(?: por decilitro)?))?');
    if (!v) return null;
    const n = s.take('\\b(?:em jejum|(?:antes|depois) d[oae] (?:pequeno[- ]almoco|almoco|jantar|lanche|refeicao|exercicio|comer|dormir)|ao (?:deitar|acordar))\\b');
    const at = n && s.said ? s.said.slice(vzFold(s.said).indexOf(n[0]), vzFold(s.said).indexOf(n[0]) + n[0].length) : '';
    return { kind, value: Math.round(vzNum(v[1])), date: w.date || today, time: w.time, note: vzUp(at) };
  }
  if (kind === 'appointment') {
    const w = vzWhen(s, now);
    s.take('^\\s*(?:medica\\b)?\\s*(?:(?:de|d[oa]|com|n[oa]|ao) )?(?:[oa] )?');
    const all = vzTitle(s, true), m = /^(.{3,}?) (?:em|n[oa]) (.+)$/i.exec(all);
    return { kind, who: m ? m[1] : all, place: m ? vzUp(m[2]) : '', date: w.date || today, time: w.time };
  }
  if (kind === 'med') {
    const days = vzWeek(s) || '1234567', dose = [], times = []; let m;
    while (s.take(VZ_DOSE + '(?: de\\b)?', (x, said) => dose.push(said.trim().replace(/ de$/i, '')))) { /* "um comprimido", "500 mg" */ }
    s.take('\\b(?:(?:de )?' + VZ_N + ' em|a cada) ' + VZ_N + ' horas\\b');   // "de 8 em 8 horas": the person fills in the hours
    while ((m = s.take('\\b(?:ao |a )?(meio[- ]dia|meia[- ]noite)()()()\\b') || s.take('\\b(?:as|a|pelas) ' + VZ_CLOCK, (x, said) => /^(?:às|à|pelas)\s/i.test(said) || /\d\s?h|horas?|manha|tarde|noite/.test(x[0])))) times.push(/^mei/.test(m[1]) ? (m[1].endsWith('dia') ? '12:00' : '00:00') : vzClock(m[1], m[2], m[3], m[4], true));
    s.t = s.t.replace(/(?:\s+e)+\s*$/i, '');
    const name = vzTitle(s, true);
    return name ? { kind, name, dose: dose.join(', '), times: [...new Set(times.filter(Boolean))].sort(), days } : null;
  }
  if (kind === 'maint') {
    let months = 12, m;
    if ((m = s.take('\\b(?:de (' + VZ_N + ') em (?:' + VZ_N + ')|a cada (' + VZ_N + ')|todos os (' + VZ_N + ')) (meses|anos)\\b'))) months = vzNum(m[1] || m[2] || m[3]) * (m[4] === 'anos' ? 12 : 1);
    else if ((m = s.take('\\b(todos os meses|todos os anos|uma vez por ano|uma vez por mes|mensal(?:mente)?|trimestral(?:mente)?|semestral(?:mente)?|anual(?:mente)?)\\b'))) months = /mes|mens/.test(m[1]) && !/semes/.test(m[1]) ? 1 : /trim/.test(m[1]) ? 3 : /semes/.test(m[1]) ? 6 : 12;
    const w = vzWhen(s, now), title = vzTitle(s); return title ? { kind, title, months, date: w.date || today } : null;
  }
  if (kind === 'habit') {
    const days = vzWeek(s);
    const title = vzTitle(s); return title ? { kind, title, days: days || '1234567' } : null;
  }
  if (kind === 'win') {   // only a day at either end is the date, everything else belongs to the win
    const m = s.take('^\\s*(?:hoje|ontem|anteontem)\\b') || s.take('\\b(?:hoje|ontem|anteontem)(?=[\\s.!]*$)'), text = vzUp(s.t.replace(/^[\s,:]+|[\s,:.]+$/g, ''));
    return text ? { kind, text, date: m ? vzWhen(vzText(m[0]), now, true).date : today } : null;
  }
  if (kind === 'book') { const title = vzUp(s.t.replace(/^[\s,:]+|[\s,:.]+$/g, '')); return title ? { kind, title } : null; }
  if (kind === 'alarm') {
    const days = vzWeek(s, true), w = vzWhen(s, now, false, true);
    if (!w.time) return null;
    const next = new Date(now); if (w.time <= vzPad(now.getHours()) + ':' + vzPad(now.getMinutes())) next.setDate(next.getDate() + 1);
    return { kind, time: w.time, days, date: days ? '' : w.date || vzIso(next), title: vzTitle(s) };
  }
  if (kind === 'recipe') { const title = vzTitle(s, true); return title ? { kind, title } : null; }
  if (kind === 'expense') {
    let amount = vzMoney(s); const w = vzWhen(s, now, true);
    if (amount == null) {   // "Lidl 5", "5 no café": without "euros"
      const m = s.take('(?:\\b(?:por|de) )?(?<![\\d,.])(' + VZ_N + ')(?: e (\\d{1,2}))?(?=[\\s.]*$)') || s.take('^\\s*(\\d+(?:[.,]\\d{1,2})?)(?: e (\\d{1,2}))?' + (o.page === 'finance' ? '(?= )' : '(?= (?:n[oa]s?|em|de|com) )'));
      if (m) amount = vzNum(m[1]) + (Number(m[2]) || 0) / 100;
    }
    const title = vzTitle(s, true);
    return amount || title ? { kind, amount, title, date: w.date || today, income: !!s.income } : null;
  }
  if (kind === 'vehicle') {
    let vehicle = '', type = s.fuel ? 'refuel' : '';
    (o.vehicles || []).forEach(v => { if (!vehicle && v.name && s.take('(?:\\b(?:d?[oa]|n[oa]|ao) )?\\b' + vzFold(v.name).replace(/[^a-z0-9]+/g, '[^a-z0-9]+') + '\\b')) vehicle = v.id; });
    const q = s.take('\\b(?:com |de )?(' + VZ_N + ')\\s*(?:litros?|l\\b)(?: de)?'), amount = vzMoney(s), w = vzWhen(s, now, true);
    const k = s.take('\\b(?:com |tem |aos |a |esta com )?(' + VZ_N + ')( mil)?(?: e (\\d{1,3}))?\\s*(?:quilometros|km|horas)\\b'), odo = k ? vzNum(k[1]) * (k[2] ? 1000 : 1) + (Number(k[3]) || 0) : null;
    if (q || s.take('\\b(?:gasolina|gasoleo|diesel|combustivel)\\b')) type = 'refuel';
    s.take('\\b(?:quilometragem|conta-?quilometros|horas de uso|o carro|do carro|deposito)\\b');
    const desc = vzTitle(s, true);
    if (!type) type = odo != null && !desc && amount == null ? 'km' : /revisao|manutencao|oleo|filtro/.test(vzFold(desc)) ? 'service' : desc ? 'repair' : '';
    return type && (odo != null || amount != null || q || (desc && !s.fuel)) ? { kind, vehicle, type, qty: q ? vzNum(q[1]) : null, amount, odo, desc: type === 'refuel' || type === 'km' ? '' : desc, date: w.date || today } : null;
  }
  const w = vzWhen(s, now), title = vzTitle(s, kind === 'event');
  if (!title) return null;
  if (kind === 'event') return { kind, title, date: w.date || today, time: w.time, end: w.end };
  if (kind === 'reminder') return { kind, text: title, date: w.date || (w.time ? today : ''), time: w.time || (w.date ? '09:00' : '') };
  return { kind: 'task', title, date: w.date || today, time: w.time, end: w.end, who: person || '' };
}

function vzOne(text, o, page) {
  const S = () => { const s = vzText(text); s.said = s.t; s.take('^(?:ola |ei |ok )?(?:compartir[, ]+)'); s.take('\\b(?:por favor|se faz favor|se fazes favor)\\b'); s.t = s.t.trimStart(); s.f = s.f.trimStart(); return s; };
  // cuts re from the start and fills the kind; the sentence is only used up if there is something for the kind
  const from = (kind, re, set) => { const s = S(); if (!s.take('^(?:' + re + ')')) return null; s.t = s.t.replace(/^[\s,:]+/, ''); s.f = s.f.replace(/^[\s,:]+/, ''); if (set) set(s); return vzFill(kind, s, o); };
  const f = S().f.replace(/[.!?]+$/, '');
  let r;

  const go = /^(?:abre|abrir|mostra|mostrar|vai para|ir para|quero ver|ver) (?:(?:o|a|os|as) )?(?:(?:pagina|separador|menu) d[eoa]s? )?(.+)$/.exec(f);
  if (go) { const v = Object.keys(VZ_PAGES).find(k => new RegExp('^(?:' + VZ_PAGES[k] + ')$').test(go[1].trim())); if (v) return { kind: 'open', view: v }; }

  if (page === 'diary') return vzFill('diary', S(), o);
  /* 1. the kind is named */
  if ((r = from('diary', `(?:${VZ_VERB} )?(?:no|ao) (?:meu )?diario(?: emocional)?(?: que)?\\b`))) return r;
  if (['tasks', 'household', 'calendar'].includes(page) && (r = from(VZ_KIND_OF_PAGE[page], VZ_REMIND + '(?: d[eao]s?| que| para)?\\b'))) return r;
  if ((r = from('reminder', VZ_REMIND + '(?: d[eao]s?| que| para)?\\b'))) return r;
  if ((r = from('alarm', '(?:acorda|desperta)r?[- ]me\\b'))) return r;
  if ((r = from('chat', '(?:manda|mandar|envia|enviar|escreve|escrever)(?: uma)? mensagem(?: (?:a|para a|no|ao) (?:familia|todos|chat(?: da familia)?))?(?: a dizer)?(?: que)?\\b'))) return r;
  if ((r = from('chat', '(?:diz|dizer|manda|envia) (?:a familia|a todos|no chat)(?: que)?\\b'))) return r;
  const lead = `(?:(?:quero|queria|podes|preciso de) )?(?:${VZ_VERB} )?(?:(?:uma?|o|a|os|as|mais) )?(?:nov[oa]s? )?(?:uma? )?`;
  for (const k of Object.keys(VZ_NOUNS)) {
    const m = new RegExp(`^(${lead})(?:${VZ_NOUNS[k]})\\b`).exec(f);
    if (m && page === 'chat' && !/\bnov[oa]s? |^(?:adicion|acrescent|cri|regist|marc|marq|agend)/.test(m[1])) continue;   // in the chat "tarefa feita" is a message
    if (!m || (['shopping', 'pantry'].includes(k) && !m[1] && !/^(?:compras|lista|despensa)\b/.test(f))) continue;
    if (['win', 'book'].includes(k) && !/^(?:.* )?(?:adicion|acrescent|cri|regist|anot|apont|junt|nov[oa])/.test(m[1])) continue;   // Vitória is also a name
    if (k === 'med' && !m[1] && page !== 'health') continue;   // "medicamentos para a tosse" on Shopping
    if (k === 'book' && page && page !== 'library') continue;   // "adicionar livros da escola" on Shopping
    let person = '';
    const s = S(); s.cut(0, m[0].length);
    if (k === 'task') (o.members || []).forEach(p => { if (!person && p.name && s.take('^\\s*(?:para|d)[oa ]*\\b' + vzFold(p.name).replace(/[^a-z0-9]+/g, '[^a-z0-9]+') + '\\b')) person = p.id; });
    if (k !== 'book') s.take('^\\s*(?:para (?!a semana|hoje|amanha)|de |do |da |que |a dizer )');
    s.t = s.t.replace(/^[\s,:]+/, ''); s.f = s.f.replace(/^[\s,:]+/, '');
    if (k === 'vehicle') s.fuel = true;
    if ((r = vzFill(k, s, o, person))) return r;
  }
  if (new RegExp(`^${VZ_VERB} `).test(f)) {
    for (const k of Object.keys(VZ_ENDS)) {
      const s = S();
      if (!s.take(`(?:,\\s*)?\\b${VZ_ENDS[k]}(?=\\s*[.!]*\\s*$)`)) continue;
      s.take(`^${VZ_VERB} `); s.t = s.t.trimStart(); s.f = s.f.trimStart();
      if ((r = vzFill(k, s, o))) return r;
    }
  }
  if (page === 'chat') return vzFill('chat', S(), o);
  // a doctor's appointment of the person who speaks; one for somebody else ("do Rui") or an animal is an event
  const other = (o.members || []).some(p => p.name && new RegExp('\\bconsulta (?:para |d)[oa]? ?' + vzFold(p.name).replace(/[^a-z0-9]+/g, '[^a-z0-9]+') + '\\b').test(f));
  if ((!page || page === 'health') && !other && !/veterinari/.test(f) && (r = from('appointment', `(?:(?:quero|preciso de|tenho|temos|vou) )?(?:${VZ_VERB} )?(?:(?:uma?|a) )?(?:nova )?consulta\\b`))) return r;
  // "tomar paracetamol às 8": with an hour and no date; on the other pages only with a dose
  const dosed = new RegExp(VZ_DOSE).test(f), hour = !!vzWhen(S(), o.now).time;
  if ((/^(?:(?:preciso de|tenho de) )?tomar? (?!(?:(?:o|a|um|uma) )?(?:banho|duche|cafe|cha|conta|nota|posse|ar|sol|copo|pequeno|decis))/.test(f) && hour && !/\b(?:hoje|amanha|dia \d)/.test(f) && (!page || page === 'health'))
    || (page === 'health' && dosed && /^(?!glic|valor|medi|tenho|deu|esta)[a-z]{4}/.test(f))) { const s = S(); s.take('^(?:(?:preciso de|tenho de) )?tomar?\\b'); if ((r = vzFill('med', s, o))) return r; }
  if ((!page || page === 'health') && /\b(?:glicemia|glicose)\b/.test(f)) { const s = S(); if ((r = vzFill('glucose', s, o))) return r; }
  if ((!page || page === 'finance') && /^(?:gastei|gastamos|paguei|pagamos|recebi|recebemos)\b/.test(f)) { const s = S(), m = s.take('^(?:gastei|gastamos|paguei|pagamos|recebi|recebemos)\\b'); s.income = /^receb/.test(m[0]); if ((r = vzFill('expense', s, o)) && r.amount) return r; }
  if ((!page || page === 'vehicles') && (/^(?:abasteci|atestei|abastecer|atestar|(?:meti|pus|metemos) .*(?:litros|gasolina|gasoleo|combustivel))\b/.test(f) || /\b(?:quilometragem|conta-?quilometros|horas de uso)\b/.test(f))) {
    const s = S(), m = s.take('^(?:abasteci|atestei|abastecer|atestar|meti|pus|metemos)\\b'); s.fuel = !!m; if ((r = vzFill('vehicle', s, o))) return r;
  }
  for (const p of o.members || []) {   // "o Rui tem de …"
    const s = S(); if (p.name && s.take('^(?:[oa] )?' + vzFold(p.name).replace(/[^a-z0-9]+/g, '[^a-z0-9]+') + ' (?:tem|precisa) (?:de|que) ') && (r = vzFill('task', s, o, p.id))) return r;
  }

  /* 2. the page */
  const must = '(?:eu )?(?:preciso|precisamos|tenho|temos|e preciso|falta|ha que|devo|vou|quero)(?: d?e| que)? ';
  if (page) {
    const k = VZ_KIND_OF_PAGE[page];
    r = k && from(k, k === 'task' ? `(?:(?:(?:quero|queria|podes) )?${VZ_ADD} (?:uma? )?|${must})?` : k === 'shopping' ? '(?:(?:' + VZ_VERB + '|comprar?|faltam?|(?:preciso|precisamos|temos) de(?: comprar)?) )?' : ['habit', 'win', 'book'].includes(k) ? '(?:(?:adicion|acrescent|cri|regist)\\S+ )?' : k === 'event' ? '(?:(?:' + VZ_VERB + '|tenho|temos) )?' : '(?:' + VZ_VERB + ' )?');
    if (r || page === 'alarm') return r;   // without a time there is no alarm: ask again
  }

  /* 3. the verb */
  if (!page && /^acordar\b/.test(f) && (r = vzFill('alarm', S(), o))) return r;
  if ((r = from('event', '(?:marca|marcar|marque|agenda|agendar) '))) return r;
  const buy = '(?:(?:preciso|precisamos|tenho|temos) de )?(?:compra|comprar) |faltam? (?!\\S+[aeio]r )|(?:precisamos|preciso) de (?!\\S+[aeio]r )';
  if (new RegExp('^(?:' + buy + ')').test(f)) { const s = S(), w = vzWhen(s, o.now); return !w.date && !w.time ? from('shopping', buy) : from('task', must + '|') ; }
  if (new RegExp('^' + must + '\\S+[aeio]r\\b').test(f)) return from('task', must);

  /* 4. a guess */
  const said = () => { const s = S(); s.take(`^${VZ_ADD} (?:uma? )?`); return s; };
  const bare = S(), w = vzWhen(bare, o.now);
  if (w.time) return vzFill('event', said(), o);
  if (/^\S{2,}[aeio]r(?:-\S+)? \S/.test(f) || (w.date && vzTitle(bare).length > 2)) return vzFill('task', said(), o);
  return null;
}

function vzParse(text, opts) {
  const o = Object.assign({ now: new Date(), page: '', members: [], vehicles: [] }, opts), whole = vzText(text), parts = [];
  if (!whole.t) return [];
  if (['chat', 'diary', 'wins'].includes(o.page)) return [vzOne(whole.t, o, o.page)].filter(Boolean);
  let at = 0, m;
  VZ_NEXT.lastIndex = 0;
  while ((m = VZ_NEXT.exec(whole.f))) { if (m.index > 0) { parts.push(whole.t.slice(at, m.index)); at = m.index + m[0].length; } }
  parts.push(whole.t.slice(at));
  const out = parts.map((p, i) => vzOne(p, o, o.page));
  // a part that means nothing on its own: read the sentence as one, so that nothing said gets lost
  return out.every(Boolean) ? out : [vzOne(whole.t, o, o.page)].filter(Boolean);
}

// Marks this file as loaded – the start check in index.html reports missing app files
(window.PINN_PARTS = window.PINN_PARTS || []).push('speechparse');
