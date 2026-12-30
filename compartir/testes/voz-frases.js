// Compartir - adding by voice: what the sentences mean (pb_public/js/speechparse.js). No server, no browser: node compartir/testes/voz-frases.js
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const box = { window: {} }; vm.createContext(box); vm.runInContext(fs.readFileSync(path.join(__dirname, '../../pb_public/js/speechparse.js'), 'utf8'), box);
const base = { now: new Date(2026, 11, 30, 10, 0), members: [{ id: 'r', name: 'Rui' }, { id: 'm', name: 'Maria' }], vehicles: [{ id: 'v1', name: 'Clio' }, { id: 'v2', name: 'Trator da quinta' }] };   // a Wednesday
const T = [   // sentence, page of the microphone ('' = top), what must come out
  ['Adicionar nova tarefa cortar a relva', '', { kind: 'task', title: 'Cortar a relva', date: '2026-12-30' }],
  ['Adicionar nova tarefa cortar a relva amanhã', '', { kind: 'task', title: 'Cortar a relva', date: '2026-12-31' }],
  ['criar tarefa levar o lixo na sexta-feira', '', { kind: 'task', title: 'Levar o lixo', date: '2027-01-01' }],
  ['Preciso de cortar a relva', '', { kind: 'task', title: 'Cortar a relva' }],
  ['tenho de ligar ao médico depois de amanhã', '', { kind: 'task', title: 'Ligar ao médico', date: '2027-01-01' }],
  ['Nova tarefa para o Rui: arrumar o quarto', '', { kind: 'task', title: 'Arrumar o quarto', who: 'r' }],
  ['A Maria tem de regar as plantas hoje', '', { kind: 'task', title: 'Regar as plantas', who: 'm', date: '2026-12-30' }],
  ['cortar a relva amanhã', '', { kind: 'task', title: 'Cortar a relva', date: '2026-12-31' }],
  ['lavar as 2 camisas', '', { kind: 'task', title: 'Lavar as 2 camisas', time: '' }],
  ['fazer as compras', '', { kind: 'task', title: 'Fazer as compras' }],
  ['pagar a renda até dia 8', '', { kind: 'task', title: 'Pagar a renda', date: '2027-01-08' }],
  ['Marca a aula de piano do Leo na quinta às 15 horas e lembra-me de pagar a água na sexta', '', { kind: 'event', title: 'Aula de piano do Leo', date: '2026-12-31', time: '15:00' }, { kind: 'reminder', text: 'Pagar a água', date: '2027-01-01', time: '09:00' }],
  ['Dentista na sexta às 15 horas', '', { kind: 'event', title: 'Dentista', date: '2027-01-01', time: '15:00' }],
  ['marcar consulta no dentista dia 12 de janeiro às 3 e meia da tarde', '', { kind: 'event', title: 'Consulta no dentista', date: '2027-01-12', time: '15:30' }],
  ['novo evento jantar com os avós sábado às 8 da noite', '', { kind: 'event', title: 'Jantar com os avós', date: '2027-01-02', time: '20:00' }],
  ['adicionar reunião da escola ao calendário na próxima segunda-feira das 18 às 19h30', 'calendar', { kind: 'event', date: '2027-01-04', time: '18:00', end: '19:30' }],
  ['Reunião às 14h30 amanhã', '', { kind: 'event', title: 'Reunião', date: '2026-12-31', time: '14:30' }],
  ['almoço ao meio-dia de domingo', '', { kind: 'event', title: 'Almoço', date: '2027-01-03', time: '12:00' }],
  ['férias dia 3 de agosto', 'calendar', { kind: 'event', title: 'Férias', date: '2027-08-03', time: '' }],
  ['Adicionar leite e ovos às compras', '', { kind: 'shopping', text: 'Leite e ovos' }],
  ['põe 2 pacotes de massa na lista de compras', '', { kind: 'shopping', text: '2 pacotes de massa' }],
  ['adiciona às compras pão, manteiga e fiambre', '', { kind: 'shopping', text: 'Pão, manteiga e fiambre' }],
  ['comprar pão e leite', '', { kind: 'shopping', text: 'Pão e leite' }],
  ['precisamos de detergente', '', { kind: 'shopping', text: 'Detergente' }],
  ['comprar pão amanhã', '', { kind: 'task', title: 'Comprar pão', date: '2026-12-31' }],
  ['leite e ovos', 'lists', { kind: 'shopping', text: 'Leite e ovos' }],
  ['comprar arroz', 'lists', { kind: 'shopping', text: 'Arroz' }],
  ['Novo lembrete pagar a luz amanhã às 18 horas', '', { kind: 'reminder', text: 'Pagar a luz', date: '2026-12-31', time: '18:00' }],
  ['Não me deixes esquecer de levar o bolo', '', { kind: 'reminder', text: 'Levar o bolo', date: '', time: '' }],
  ['lembra-me daqui a 2 horas de tirar a roupa', '', { kind: 'reminder', text: 'Tirar a roupa', date: '2026-12-30', time: '12:00' }],
  ['a chave está na Dona Rosa', 'board', { kind: 'reminder', text: 'A chave está na Dona Rosa' }],
  ['lembra-me da consulta do Rui na segunda', '', { kind: 'reminder', text: 'Consulta do Rui', date: '2027-01-04' }], ['vinte e cinco euros de gasolina', 'finance', { kind: 'expense', amount: 25, title: 'Gasolina' }],
  ['mil euros', 'finance', { kind: 'expense', amount: 1000 }], ['almoço com a Maria hoje à noite', '', { kind: 'event', title: 'Almoço com a Maria', date: '2026-12-30', time: '20:00' }],
  ['jogo às 20 e 45 de sábado e adicionar cerveja às compras', '', { kind: 'event', title: 'Jogo', time: '20:45' }, { kind: 'shopping', text: 'Cerveja' }], ['levar o Rui à natação às 5', '', { kind: 'event', title: 'Levar o Rui à natação', time: '17:00' }],
  ['uma dúzia de ovos', 'lists', { kind: 'shopping', text: 'Uma dúzia de ovos' }], ['pagar o seguro dia 29', 'tasks', { kind: 'task', title: 'Pagar o seguro', date: '2027-01-29' }], ['ADICIONAR TAREFA PINTAR A PAREDE.', '', { kind: 'task', title: 'PINTAR A PAREDE' }],
  ['Registar glicemia 110 em jejum', '', { kind: 'glucose', value: 110, note: 'Em jejum', date: '2026-12-30' }],
  ['a minha glicemia está a 145 depois do almoço', '', { kind: 'glucose', value: 145, note: 'Depois do almoço' }],
  ['cento e dez', 'health', { kind: 'glucose', value: 110 }],
  ['98 às 8 horas', 'health', { kind: 'glucose', value: 98, time: '08:00' }],
  ['Nova manutenção limpar a chaminé todos os anos', '', { kind: 'maint', title: 'Limpar a chaminé', months: 12 }],
  ['limpar os filtros de 6 em 6 meses', 'home', { kind: 'maint', title: 'Limpar os filtros', months: 6 }],
  ['nova receita de bolo de laranja', '', { kind: 'recipe', title: 'Bolo de laranja' }],
  ['adicionar 3 latas de atum à despensa', '', { kind: 'pantry', name: 'Atum', qty: 3, unit: 'latas' }],
  ['arroz', 'pantry', { kind: 'pantry', name: 'Arroz', qty: 1 }],
  ['Gastei 12,50 euros no café', '', { kind: 'expense', amount: 12.5, title: 'Café', income: false }],
  ['paguei 1.200 euros de renda ontem', '', { kind: 'expense', amount: 1200, title: 'Renda', date: '2026-12-29' }],
  ['recebi 50 euros da avó', '', { kind: 'expense', amount: 50, title: 'Avó', income: true }],
  ['supermercado 45 euros e 30', 'finance', { kind: 'expense', amount: 45.3, title: 'Supermercado' }],
  ['Abasteci o Clio com 40 litros por 65 euros', '', { kind: 'vehicle', vehicle: 'v1', type: 'refuel', qty: 40, amount: 65 }],
  ['o Clio tem 120 mil quilómetros', 'vehicles', { kind: 'vehicle', vehicle: 'v1', type: 'km', odo: 120000 }],
  ['trator da quinta 1250,5 horas', 'vehicles', { kind: 'vehicle', vehicle: 'v2', type: 'km', odo: 1250.5 }],
  ['mudança de óleo do Clio 80 euros', 'vehicles', { kind: 'vehicle', vehicle: 'v1', type: 'service', amount: 80 }],
  ['Diz à família que chego às 8', '', { kind: 'chat', text: 'Chego às 8' }],
  ['já estou a caminho e lembra-me de comprar pão', 'chat', { kind: 'chat', text: 'Já estou a caminho e lembra-me de comprar pão' }],
  ['Abrir as compras', '', { kind: 'open', view: 'lists' }], ['abre o calendário', '', { kind: 'open', view: 'calendar' }], ['abrir saúde', 'tasks', { kind: 'open', view: 'health' }],
  ['leite', 'tasks', { kind: 'task', title: 'Leite' }], ['nova tarefa varrer', 'calendar', { kind: 'task', title: 'Varrer' }], ['adicionar leite às compras', 'tasks', { kind: 'shopping', text: 'Leite' }],
  // one microphone for every page: without a destination the page counts, with one it does not
  ['nova tarefa cortar a relva', 'chat', { kind: 'task', title: 'Cortar a relva' }], ['lembra-me de pagar a luz amanhã', 'chat', { kind: 'reminder', text: 'Pagar a luz' }], ['tarefa feita', 'chat', { kind: 'chat', text: 'Tarefa feita' }],
  ['a receita ficou ótima', 'chat', { kind: 'chat', text: 'A receita ficou ótima' }], ['gastei 20 euros', 'chat', { kind: 'chat' }], ['abrir as compras', 'chat', { kind: 'open', view: 'lists' }], ['adicionar leite às compras', 'chat', { kind: 'shopping', text: 'Leite' }],
  ['dentista na sexta às 15 horas', 'lists', { kind: 'event', title: 'Dentista', time: '15:00' }], ['marca o dentista na sexta às 15 horas', 'tasks', { kind: 'event', title: 'Dentista' }], ['preciso de cortar a relva', 'lists', { kind: 'task', title: 'Cortar a relva' }],
  ['preciso de comprar arroz', 'lists', { kind: 'shopping', text: 'Arroz' }], ['cortar a relva amanhã', 'health', { kind: 'task', title: 'Cortar a relva', date: '2026-12-31' }], ['leite', 'health'], ['gastei 12 euros no café', 'lists', { kind: 'expense', amount: 12 }],
  ['tenho de pagar a renda', 'finance', { kind: 'task', title: 'Pagar a renda' }], ['lembra-me de regar as plantas', 'tasks', { kind: 'reminder', text: 'Regar as plantas' }], ['mudar o óleo 80 euros', 'vehicles', { kind: 'vehicle', amount: 80 }],
  ['a relva da coisa', ''], ['', ''], ['hum', ''], ['adicionar', ''], ['nova tarefa', ''], ['abrir o frigorífico', '', { kind: 'task', title: 'Abrir o frigorífico' }],
];
let bad = 0;
T.forEach(([said, page, ...want]) => {
  let got; try { got = box.vzParse(said, { ...base, page }); } catch (e) { got = String(e.stack); }
  const ok = Array.isArray(got) && got.length === want.length && want.every((w, i) => Object.keys(w).every(k => got[i][k] === w[k]));
  if (!ok) { bad++; console.log('FALHOU  "' + said + '" [' + page + '] -> ' + JSON.stringify(got)); }
});
console.log(`${T.length} frases, ${bad} falhas`); process.exit(bad ? 1 : 0);
