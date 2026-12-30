#!/usr/bin/env node
/* Compartir – writes the European Portuguese texts (pt-PT) from the Portuguese ones of pinn. (pt, mostly Brazilian).
   Run after an update of pinn.: node compartir/pt-PT.js   – own wording: compartir/pt-PT.json { "<key>": "<text>" } */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const L = 'a-zà-öø-ÿ';
const B = `(?<![${L}A-ZÀ-Þ0-9_{])`, E = `(?![${L}A-ZÀ-Þ0-9_}])`;
const up = s => s.charAt(0).toUpperCase() + s.slice(1);
const like = (m, r) => m.length > 1 && m === m.toUpperCase() && /[A-ZÀ-Þ]{2}/.test(m) ? r.toUpperCase() : /^[A-ZÀ-Þ]/.test(m) ? up(r) : r;
const rules = [];
const re = (a, b, f = 'gi') => rules.push(s => s.replace(new RegExp(B + '(?:' + a + ')' + E, f), typeof b === 'function' ? b : (m, ...g) => like(m, b.replace(/\$(\d)/g, (x, n) => g[n - 1] ?? ''))));
const words = t => t.trim().split('\n').forEach(l => l.split(' | ').forEach(p => { const [a, b] = p.split(' > '); re(a.trim(), b.trim()); }));

/* nouns that change their gender: words before and after agree */
const M2F = { o: 'a', os: 'as', um: 'uma', uns: 'umas', do: 'da', dos: 'das', no: 'na', nos: 'nas', ao: 'à', aos: 'às', pelo: 'pela', pelos: 'pelas', este: 'esta', estes: 'estas', esse: 'essa', neste: 'nesta', nestes: 'nestas', deste: 'desta', destes: 'destas', num: 'numa', dum: 'duma', seu: 'sua', seus: 'suas', novo: 'nova', novos: 'novas', outro: 'outra', outros: 'outras', noutro: 'noutra', todo: 'toda', todos: 'todas', nenhum: 'nenhuma', algum: 'alguma', alguns: 'algumas', primeiro: 'primeira', último: 'última', próximo: 'próxima', próprio: 'própria', dois: 'duas', ambos: 'ambas', mesmo: 'mesma', muitos: 'muitas', quantos: 'quantas', vosso: 'vossa', nosso: 'nossa' };
const F2M = Object.fromEntries(Object.entries(M2F).map(([a, b]) => [b, a]));
const ADJ = new RegExp('^( (?:(?:não|já|é|está|são|estão|foi|será|fica|ficam|bem|mais) )*)([' + L + ']*(?:[aiu]d|vazi|nov|abert|fechad|próxim|últim|automátic|eletrónic|inteir|gratuit|tod|públic|privad|necessári|sec|chei|pront|lig|limp|extern|intern|médi|básic|clássic|domésti[c]|elétric|únic|própri))(o|a)(s?)' + E, 'i');
const noun = (a, b, to) => rules.push(s => {
  const map = to === 'f' ? M2F : F2M, v = to === 'f' ? 'a' : 'o', r = new RegExp(B + '(?:' + a + ')' + E, 'gi');
  let out = '', rest = s, m;
  while ((r.lastIndex = 0, m = r.exec(rest))) {
    let pre = rest.slice(0, m.index), after = rest.slice(m.index + m[0].length), tail = '';
    for (;;) { const w = new RegExp('(^|[^' + L + '])([' + L + ']+)( ' + tail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')$', 'i').exec(pre + tail); if (!w || !map[w[2].toLowerCase()]) break; const t = like(w[2], map[w[2].toLowerCase()]); pre = (pre + tail).slice(0, w.index) + w[1]; tail = t + ' ' + tail; }
    out += pre + tail + like(m[0], b);
    const x = ADJ.exec(after); if (x) { out += x[1] + x[2] + v + x[4]; after = after.slice(x[0].length); }
    rest = after;
  }
  return out + rest;
});

[['tela inicial', 'ecrã principal', 'm'], ['tela de início', 'ecrã principal', 'm'], ['tela cheia', 'ecrã inteiro', 'm'], ['abas', 'separadores', 'm'], ['aba', 'separador', 'm']].forEach(a => noun(...a));
/* 1. expressions first */
words(`
café da manhã > pequeno-almoço | carne moída > carne picada | papai noel > Pai Natal | imposto de renda > IRS
plano de saúde > seguro de saúde | carteira de motorista > carta de condução | carteira de vacinação > boletim de vacinas
lição de casa > trabalhos de casa | dever de casa > trabalhos de casa | fones? de ouvido > auscultadores | vaga de garagem > lugar de garagem
inspeção veicular > inspeção periódica | certidão de casamento > certidão de casamento | caderneta de vacinação > boletim de vacinas
porta-malas > bagageira | cortador de grama > corta-relva | robô cortador > robô corta-relva | cortar a grama > cortar a relva | cortar grama > cortar a relva
você mesmo > manualmente | você mesma > manualmente | por você > por si | para você > para si | com você > consigo | de você > de si | a você > a si
a semana de vocês > a vossa semana | não deu certo > não funcionou | orientam você > orientam-no | role até o fim > desça até ao fim | já tenho meu próprio endereço > já tenho um endereço próprio | meu endereço também > o meu endereço também
me ligue > Liga-me | pular > saltar | pule > salte | roteadores > routers | acessar > aceder a | acesse > aceda a | até o > até ao | até os > até aos | até a > até à | até as > até às | login com > início de sessão com
de vocês > vossos | para vocês > para todos | com vocês > convosco
e aí, siri > E aí Siri | ei,? siri > E aí Siri | em até > no prazo de | na hora > de imediato
ponto de ônibus > paragem de autocarro | papel higiênico > papel higiénico | panos de prato > panos da loiça | pano de prato > pano da loiça
time de futebol > equipa de futebol | banco de dados > base de dados | bancos de dados > bases de dados | os bases de dados > as bases de dados
lista de bagagem > lista de bagagem | nome de usuário > nome de utilizador | fuso horário > fuso horário | sobrenome > apelido`);
/* 2. nouns with another gender */
[['telas', 'ecrãs', 'm'], ['tela', 'ecrã', 'm'], ['geladeira', 'frigorífico', 'm'], ['mamadeiras', 'biberões', 'm'], ['mamadeira', 'biberão', 'm'], ['lixeiras', 'contentores', 'm'], ['lixeira', 'contentor', 'm'],
 ['aluguéis', 'rendas', 'f'], ['aluguel', 'renda', 'f'], ['cômodos', 'divisões', 'f'], ['cômodo', 'divisão', 'f'], ['apps', 'apps', 'f'], ['app', 'app', 'f'], ['aplicativos', 'aplicações', 'f'], ['aplicativo', 'aplicação', 'f'],
 ['ajustes', 'definições', 'f'], ['banheiros', 'casas de banho', 'f'], ['banheiro', 'casa de banho', 'f'], ['macarrão', 'massa', 'f'], ['carrapatos', 'carraças', 'f'], ['revezamento', 'rotação', 'f'], ['enquetes', 'sondagens', 'f'], ['enquete', 'sondagem', 'f'],
 ['vaga', 'lugar', 'm'], ['jaquetas?', 'casaco', 'm'], ['garoa', 'chuvisco', 'm'], ['neblina', 'nevoeiro', 'm'], ['grade', 'grelha', 'f'], ['porão', 'cave', 'f'], ['térreo', 'rés-do-chão', 'm']].forEach(a => noun(...a));
/* 3. words */
words(`
celulares > telemóveis | celular > telemóvel | senhas > palavras-passe | senha > palavra-passe | arquivos > ficheiros | arquivo > ficheiro
usuários > utilizadores | usuário > utilizador | configurações > definições | conexões > ligações | conexão > ligação | câmeras > câmaras | câmera > câmara
contatos > contactos | contato > contacto | freezer > congelador | sorvete > gelado | sucos > sumos | suco > sumo | açougue > talho | abacaxi > ananás
bebês > bebés | bebê > bebé | nenês? > bebé | sonecas > sestas | soneca > sesta | cocô > cocó | xixi > chichi | grama > relva | gramado > relvado | xampu > champô | cachorros > cães | cachorro > cão
pedágios > portagens | hodômetro > conta-quilómetros | perua > carrinha | comprovantes > comprovativos | comprovante > comprovativo | iptu > IMI | laudo > relatório
esportes > desportos | esporte > desporto | vovó > avó | vovô > avô | papai > papá | mamãe > mamã | vermifugação > desparasitação | estoques > stocks | estoque > stock
camisetas > t-shirts | blusas > camisolas | suéter > camisola | jaqueta > casaco | remédios > medicamentos | remédio > medicamento | curativos > pensos | louça > loiça | açougueiro > talhante
off-line > offline | on-line > online | clima > tempo | roteador > router | mouse > rato | contêineres > contentores | contêiner > contentor | locador > senhorio | recesso escolar > férias escolares | recessos escolares > férias escolares
apelido > apelido | seção > secção | seções > secções | equipe > equipa | equipes > equipas | controles > controlos | controle > controlo | porcentagem > percentagem | desenvolvedor > programador | purê > puré
umidade > humidade | úmido > húmido | úmida > húmida | umedecidos > humedecidos | fatos > factos | shoyu > molho de soja | espaguete > esparguete | trem > comboio | ônibus > autocarro | caminhão > camião
motorista > condutor | cardápio > ementa | faxina > limpeza | academia > ginásio | sanduíches? > sandes | presunto > fiambre | trilha > trilho | ingressos > bilhetes | bônus > bónus | gênero > género | gêmeos > gémeos | tênis > ténis
cronômetro > cronómetro | termômetro > termómetro | patrimônio > património | prêmios > prémios | prêmio > prémio | hidrogênio > hidrogénio | polônia > Polónia | saxônia > Saxónia | amônia > amónia | higiênic([oa]s?) > higiénic$1 | tetânic([oa]) > tetânic$1
eletrônic([oa]s?) > eletrónic$1 | econômic([oa]s?) > económic$1 | anônim([oa]s?) > anónim$1 | autônom([oa]s?) > autónom$1 | quilômetros? > quilómetros | elétron > eletrão
economizad([oa]s?) > poupad$1 | economizar > poupar | aportad([oa]s?) > investid$1 | aportes > reforços | aporte > reforço | status > estado | time > equipa | poli > poli
buscas > pesquisas | busca > pesquisa | baixar > transferir | baixad([oa]s?) > transferid$1 | baixados > transferidos | baixe > transfira | baixando > transferindo | deletar > eliminar | sumiu > desapareceu | some > desaparece | somem > desaparecem | sumir > desaparecer
digite > introduza | digitar > introduzir | digitou > introduziu | digitad([oa]s?) > introduzid$1 | digitando > introduzindo | digita > introduz | cadastre > registe | cadastrar > registar | cadastrad([oa]s?) > registad$1 | cadastro > registo
escaneie > digitalize | escanear > digitalizar | escaneia > digitaliza | escanead([oa]s?) > digitalizad$1 | escaneando > digitalizando | escaneamento > digitalização
salvar > guardar | salvo > guardado | salva > guardada | salvos > guardados | salvas > guardadas | salve > guarde | salvou > guardou | salvam > guardam | salvando > guardando | salvamento > gravação | salvá-l([oa]s?) > guardá-l$1 | salve-([oa]s?) > guarde-$1
excluir > eliminar | excluíd([oa]s?) > eliminad$1 | exclua > elimine | excluiu > eliminou | exclui > elimina | excluem > eliminam | excluindo > eliminando | exclusão > eliminação | exclusões > eliminações | excluí-l([oa]s?) > eliminá-l$1 | excluam > eliminem
gerenciar > gerir | gerencie > faça a gestão de | gerencia > gere | gerenciad([oa]s?) > gerid$1 | gerenciamento > gestão | informe > indique | informar > indicar | informad([oa]s?) > indicad$1 | informou > indicou | informem > indiquem
criptografad([oa]s?) > encriptad$1 | criptografia > encriptação | criptografar > encriptar | descriptografar > desencriptar | descriptografad([oa]s?) > desencriptad$1
conectar > ligar | conecte > ligue | conecta > liga | conectam > ligam | conectad([oa]s?) > ligad$1 | conectou > ligou | conectando > ligando | reconectar > voltar a ligar | reconecte > volte a ligar | reconectad([oa]s?) > ligad$1 de novo | desconectar > desligar | desconecte > desligue | desconectad([oa]s?) > desligad$1 | desconectou > desligou | desconectando > desligando | conecte-se > ligue-se
confira > verifique | conferir > verificar | conferid([oa]s?) > verificad$1 | usa(?:ndo)? tela cheia > usa ecrã inteiro | padrões > padrões | dezesseis > dezasseis | dezessete > dezassete | dezenove > dezanove | quatorze > catorze
detectar > detetar | detecta > deteta | detectad([oa]s?) > detetad$1 | detectou > detetou | detectores > detetores | detector > detetor | detecte > detete | demais > demasiado | legal > legal | atualmente > atualmente
toda noite > todas as noites | todo dia > todos os dias | todo mês > todos os meses | toda semana > todas as semanas | todo ano > todos os anos | em um > num | em uma > numa | em uns > nuns
deve rodar > deve correr | automação roda > automação corre | rodam > correm | roda (só|no dia|pelo|como|sem|no servidor) > corre $1 | roda (?=como imagem) > funciona | moradia > habitação | restauração > reposição | restaurações > reposições
vence em > expira em | cartório > notário | parcela > prestação | parcelas > prestações | cercas-vivas > sebes | cerca-viva > sebe | embutidos > enchidos | somente > só | cafeteira > máquina de café | legenda > legenda | grill > grelhador
camundongo > rato | maquiagem > maquilhagem | brócolis > brócolos | muçarela > mozarela | páprica > paprica | orégano > orégãos | berinjela > beringela | abobrinhas? > curgete | vazamento > fuga | freios? > travão | lava-rápido > lavagem automática | detran > IMT
patinete > trotinete | pirulito > chupa-chupa | chicletes? > pastilha elástica | cupom > cupão | mídia > multimédia | marrom > castanho | salgadinhos? > aperitivos | sacola > saco | calcinhas > cuecas | liquidificador > liquidificadora | antitérmicos > antipiréticos
conosco > connosco | respectiv([oa]s?) > respetiv$1 | gestante > grávida | ninar > embalar | agasalho > casaco | pimentão > pimento | rodízio > rotação | de plantão > de serviço | solicitações > pedidos | umidificadores > humidificadores | incômodo > incómodo
locadores > senhorios | varal > estendal | cozimento > cozedura | canudos? > palhinhas | faxinas > limpezas | google agenda > Google Agenda | isso não pode ser desfeito > Esta ação não pode ser anulada | bebeste > bebeu | envias > envia | estiveres > estiver | chegares > chegar | diverte-te > divirta-se
planeje > planeie | planeja > planeia | planejam > planeiam | registre > registe | registra > regista | registram > registam`);
rules.push(s => s
  .replace(/([Cc])ompartilh/g, (m, c) => c === 'C' ? 'Partilh' : 'partilh')
  .replace(/([Pp])lanej([aáo])/g, '$1lane$2').replace(/([Pp])laneje/g, '$1laneie')
  .replace(/([Rr])egistr(ar|ad|ou|and|em|aç)/g, '$1egist$2').replace(/([Rr])egistro/g, '$1egisto')
  .replace(new RegExp(B + '([Rr])egistre' + E, 'g'), '$1egiste'));
/* 4. "está carregando" -> "está a carregar" */
const NOGER = /^(quando|segundo|comando|fundo|mundo|redondo|bando|lindo|profundo|oriundo|sendo|tendo|havendo|dependendo|domingo|contrabando|inclusive|dividendo|agenda|vagabundo|imundo|fecundo|rotundo)$/i;
const inf = g => { const w = g.toLowerCase(); const r = { indo: 'ir', vindo: 'vir', pondo: 'pôr' }[w] || w.replace(/ando$/, 'ar').replace(/endo$/, 'er').replace(/indo$/, 'ir'); return r; };
const GER = `([${L}A-ZÀ-Þ]{2,}(?:ando|endo|indo)|indo)`;
rules.push(s => s
  .replace(new RegExp(B + `((?:est(?:á|ão|ou|ar|ava|avam|amos|eja|ejam|iver|iverem|eve)|continu(?:a|am|ar|e)|fic(?:a|am|ar|ou)|segu(?:e|em))(?: (?:se|já|ainda|agora|também|sempre|não|só|aqui|sendo))*) ` + GER + '(?!-)' + E, 'gi'), (m, a, g) => NOGER.test(g) && !/^sendo$/i.test(g) ? m : (a + ' a ' + inf(g)))
  .replace(new RegExp(`(^|[.!?:–·…»”)] |\\n|::|[✨⏳🔄📷🔎🤖🧠💾☁️] )` + GER + '(?!-)' + E + '(?=[^.!?]*(?:…|\\.\\.\\.))', 'g'), (m, a, g) => NOGER.test(g) || !/^[A-ZÀ-Þ]/.test(g) ? m : a + 'A ' + inf(g)));
// short state labels: "Vencendo" -> "A vencer"
const STATE = 'vencendo|acabando|faltando|funcionando|sincronizando|atualizando|procurando|exibindo|instalando|verificando|carregando|aguardando|esperando|dormindo|passeando|reiniciando|transferindo|caindo|voando|partilhando(?= a localização)|preparando|enviando|iniciando';
rules.push(s => s.replace(new RegExp(B + `(${STATE})` + E, 'gi'), m => like(m, 'a ' + inf(m))).replace(/a ser renovado/g, 'a ser renovado'));
/* 5. você, possessives */
rules.push(s => /^\(?você\)?$/i.test(s) ? s : s
  .replace(new RegExp(`(^|[.!?:–] |\\n|::)Vocês? (?:também )?([${L}])`, 'g'), (m, a, c) => a + c.toUpperCase())
  .replace(new RegExp(' vocês?(?= )', 'g'), '').replace(new RegExp(B + 'vocês? ', 'g'), ''));
const ART = 'o|a|os|as|ao|à|aos|às|do|da|dos|das|no|na|nos|nas|pelo|pela|pelos|pelas|um|uma|outro|outra|este|esta|neste|nesta|deste|desta|num|numa|cada|todos os|algum|alguma|nenhum|nenhuma|qualquer|são|é|como|vosso|vossa';
rules.push(s => s.replace(new RegExp(`(^|[^${L}A-ZÀ-Þ{])(?:([${L}A-ZÀ-Þ]+) )?(seu|sua|seus|suas)` + `(?= [${L}A-ZÀ-Þ{“«"<])`, 'gi'), (m, x, prev, p) => {
  const a = { seu: 'o', sua: 'a', seus: 'os', suas: 'as' }[p.toLowerCase()], q = (prev || '').toLowerCase();
  if (new RegExp('^(' + ART + ')$').test(q)) return m;
  const j = { de: 'd' + a, em: 'n' + a, por: 'pel' + a, a: { o: 'ao', a: 'à', os: 'aos', as: 'às' }[a] }[q];
  if (j) return x + like(prev, j) + ' ' + p.toLowerCase();
  if (!prev) return x + (/^[SA-Z]/.test(p) ? up(a) : a) + ' ' + p.toLowerCase();
  return x + prev + ' ' + a + ' ' + p.toLowerCase();
}));
/* 6. informal lines -> the same polite form as everywhere else */
const TU = { teu: 'seu', tua: 'sua', teus: 'seus', tuas: 'suas', podes: 'pode', tens: 'tem', estás: 'está', queres: 'quer', quiseres: 'quiser', vês: 'vê', escolhes: 'escolhe', deves: 'deve', precisas: 'precisa', tiveres: 'tiver', moves: 'move', recebes: 'recebe', mudas: 'muda', alternas: 'alterna', controlas: 'controla', ganhas: 'ganha', introduzes: 'introduz', defines: 'define', adicionas: 'adiciona', abres: 'abre', ligas: 'liga', marcas: 'marca', usas: 'usa', fazes: 'faz', sabes: 'sabe', vais: 'vai', és: 'é', contigo: 'consigo', ti: 'si', envias: 'envia', estiveres: 'estiver', chegares: 'chegar' };
const IMP = { introduz: 'introduza', toca: 'toque', escolhe: 'escolha', adiciona: 'adicione', abre: 'abra', cria: 'crie', define: 'defina', escreve: 'escreva', 'escreve-as': 'escreva-as', liga: 'ligue', desliga: 'desligue', indica: 'indique', regista: 'registe', verifica: 'verifique', cola: 'cole', inicia: 'inicie', entra: 'entre', pergunta: 'pergunte', bebe: 'beba', conclui: 'conclua', ativa: 'ative', atinge: 'atinja', configura: 'configure', 'liga-me': 'ligue-me' };
const TUKEY = /^(account\.(pin|push\.|dashDevice)|calForm\.caldav|cat\.blocked|dashboard\.noPin|guests\.addHint|help\.(ch|tour)\.|kid\.gate\.ask|lists\.gift\.nextStep|login\.startPassword|maint\.imageMode|navbar\.|recipe\.import\.|shop\.done|sr\.|srv\.(caldav|health|profile)|shortcut\.sheet\.chatHint|settings\.waste\.err|gh\.|home\.(aiFailed|fitting)|loc\.|wb\.|school\.enter|dp\.|vehicle\.enter)/;
const IMPFIRST = new RegExp(`(^|[.!?–:;,] |\\n|::| e | ou |primeiro )(${Object.keys(IMP).sort((a, b) => b.length - a.length).join('|')})` + '(?!-)' + E, 'gi');
rules.push((s, key) => {
  const t = s.replace(new RegExp(B + `(${Object.keys(TU).join('|')})` + E, 'gi'), m => like(m, TU[m.toLowerCase()]));
  if (!TUKEY.test(key) || !(t !== s || !/(^|\n)[^\n]*(Toque|Escolha|Adicione|Defina)/.test(s))) return t;
  return t.replace(IMPFIRST, (m, a, w, at) => / e | ou /.test(a) && !/(toque|escolha|adicione|crie|abra|introduza|toca|escolhe|introduz|cria|abre|cola)/i.test(t.slice(0, at)) ? m : a + like(w, IMP[w.toLowerCase()]));
});
/* "O telemóvel se liga" -> "liga-se", unless a word before it keeps the pronoun in front */
const ATTRACT = new RegExp(B + '(que|não|se|quando|como|onde|já|também|só|ainda|para|sem|ao|nunca|sempre|tudo|todos|todas|ninguém|nada|quem|enquanto|assim|aqui|ali|talvez|caso|porque|qual|quais|mal|nem|cada|até|por|de|a)' + E, 'i');
rules.push(s => s.split(/([.!?:;–(,\n…]|→| e )/).map(c => c.replace(new RegExp(`^(.*[${L}A-ZÀ-Þ}”»] )se ([${L}]{3,}(?:a|e|am|em|ou|iu|eu))${E}`), (m, a, v) => ATTRACT.test(a) || /^(for|fosse|tiver|houver|esteja|quiser|desse|esse|sobre|nenhum|algum|uma|ele|ela|quem|sempre|este|isso|hoje)/.test(v) ? m : a + v + '-se')).join(''));
rules.push(s => s.replace(new RegExp(B + `(a|ao) se ([${L}]+[aei]r)` + E, 'g'), '$1 $2-se')
  .replace(/\b(precisa|precisam) (?=(ser|ter|estar|existir|saber)\b)/g, '$1 de ')
  .replace(/primeiro login/g, 'primeiro início de sessão').replace(/^(📱 )?Meus aparelhos/u, '$1Os meus aparelhos').replace(/^Minha caixa$/, 'A minha caixa'));
/* 6b. Brazilian words left (2.3.0) */
const PT = [[/\b(está|estão|estava) (\p{L}+?)(ando|endo|indo)(?!\p{L})/giu, (m, a, b, c) => a + ' a ' + b + { ando: 'ar', endo: 'er', indo: 'ir' }[c.toLowerCase()]],
  [/^(🔎 )?(?:A buscar|Buscar) …$/u, (m, a) => (a || '') + 'Procurar …'], [/(vai|vão|e|Levar e|\/) buscar(?!\p{L})/giu, m => m.replace(/buscar/, '\ue001')],
  [/(?<!\p{L})Buscar(?! às)(?!\p{L})/gu, 'Procurar'], [/(?<!\p{L})buscar(?!\p{L})/gu, 'procurar'], [/\ue001/g, 'buscar'],
  [/medidor/g, 'contador'], [/Medidor/g, 'Contador'], [/chegou em casa/g, 'chegou a casa'], [/chegaram em casa/g, 'chegaram a casa'], [/encerrou/g, 'terminou'], [/checagem/g, 'verificação'],
  [/coleta de lixo/g, 'recolha de lixo'], [/economiza/g, 'poupa'], [/^Economia/g, 'Poupança'], [/torneira externa/g, 'torneira exterior'], [/Todo domingo/g, 'Todos os domingos'],
  [/na semana que vem/g, 'na próxima semana'], [/e recarga/g, 'e carregamento'], [/, recarga,/g, ', carregamento,'], [/(?<!\p{L})logo da /g, 'logótipo da '], [/precisa chegar/g, 'tem de chegar'], [/vira (um|uma|a) /g, 'passa a ser $1 ']];
rules.push(s => PT.reduce((t, [a, b]) => t.replace(a, b), s));
/* 7. tidy up */
rules.push(s => s.replace(/\bde a (sua|seu)/g, 'da $1').replace(/\ba a (sua) /g, 'à $1 ').replace(/\bem a (sua)/g, 'na $1').replace(/([Dd])efinições de definições/g, '$1efinições').replace(/([Dd])os bases/g, '$1as bases').replace(/  +/g, ' '));

// "Só você vê" keeps its "você": without it the sentence means something else
const convert = (s, key = '') => rules.reduce((t, r) => r(t, key), s.replace(/(só) você(?![a-zà-ú])/gi, '$1 \ue000')).replace(/\ue000/g, 'você');
const conv = (v, key) => typeof v === 'string' ? convert(v, key) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, convert(x, key)]));
module.exports = { convert, conv };
if (require.main !== module) return;

const own = JSON.parse(fs.readFileSync(path.join(__dirname, 'pt-PT.json'), 'utf8'));
const used = new Set();
function write(from) {
  const src = fs.readFileSync(from, 'utf8'), to = from.replace(/([/\\.])pt\.(i18n\.js|js)$/, '$1pt-PT.$2');
  let out = src.replace(/^(\s*"([^"]+)": )(.+?)(,?)$/gm, (m, a, key, val, end) => {
    let v; try { v = JSON.parse(val); } catch (e) { return m; }
    if (Object.prototype.hasOwnProperty.call(own, key)) { used.add(key); v = own[key]; } else v = conv(v, key);
    return a + JSON.stringify(v) + end;
  });
  out = out.replace(/((?:keys|addKeys)\()(['"])pt\2/, '$1$2pt-PT$2');
  fs.writeFileSync(to, out);
}
write(path.join(ROOT, 'pb_public/i18n/pt.i18n.js'));
for (const a of fs.readdirSync(path.join(ROOT, 'addons'))) {
  const d = path.join(ROOT, 'addons', a, 'pb_public/i18n');
  if (fs.existsSync(d)) fs.readdirSync(d).filter(f => /\.pt\.js$/.test(f)).forEach(f => write(path.join(d, f)));
  const m = path.join(ROOT, 'addons', a, 'addon.json');
  if (fs.existsSync(m)) fs.writeFileSync(m, fs.readFileSync(m, 'utf8').replace(/^\s*"pt-PT": .*\n/gm, '').replace(/^(\s*)"pt": (".*"),?$/gm, (x, sp, v) => `${sp}"pt": ${v},\n${sp}"pt-PT": ${JSON.stringify(convert(JSON.parse(v)))},`));
}

/* Texts written directly in the scripts: every table with "pt" also gets "pt-PT" (generated, do not edit there) */
const quoted = t => t.replace(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g, m => /^.(srv\.|push\.|<\/?\w)/.test(m) ? m : m[0] + m.slice(1, -1).split(/(\$\{[^}]*\}|<[^>]*>|\\u[0-9a-f]{4})/i).map((x, i) => i % 2 ? x : convert(x)).join('') + m[0]);
function tables(file) {
  const src = fs.readFileSync(file, 'utf8'), nl = src.split('\n'), out = [];
  // last line of the entry that starts in line i (brackets balanced, strings ignored)
  const block = i => {
    let depth = 0;
    for (let e = i; e < nl.length; e++) {
      const code = nl[e].replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`|\/(?:[^\/\\\n]|\\.)+\/[gimu]*(?=[,\]])|\/\/ .*$/g, '');
      depth += (code.match(/[{[(]/g) || []).length - (code.match(/[}\])]/g) || []).length;
      if (depth <= 0) return e;
    }
    throw new Error(file + ':' + (i + 1) + ' has no end');
  };
  for (let i = 0; i < nl.length; i++) {
    let l = nl[i];
    if (/^\s*['"]pt-PT['"]: |^\s*T\['pt-PT'\] = \{$/.test(l)) { i = block(i); continue; }
    if (/^\s*(if|else if) \(lang === ["']pt-PT["']\)/.test(l)) continue;
    l = l.replace(/, "pt-PT": "(?:[^"\\]|\\.)*"/g, '');
    if (/^\s*T\.pt = \{$/.test(l)) { const e = block(i), b = nl.slice(i, e + 1); out.push(...b, ...quoted(b.join('\n')).replace('T.pt =', "T['pt-PT'] =").split('\n')); i = e; continue; }
    if (/^\s*pt: /.test(l) && block(i) > i) {
      const e = block(i), b = nl.slice(i, e + 1); out.push(...b);
      out.push(...quoted(b.join('\n')).replace(/^(\s*)pt: /, "$1'pt-PT': ").replace(/([}\]])$/, '$1,').split('\n'));
      if (!/,$/.test(b[b.length - 1])) out[out.length - 1 - b.length] += ',';
      i = e; continue;
    }
    if (/^\s*pt: /.test(l) && !/(^|[ ,])zh: /.test(l)) { out.push(/,\s*$/.test(l) ? l : l + ','); out.push(quoted(l).replace(/^(\s*)pt: /, "$1'pt-PT': ").replace(/([^,])$/, '$1,')); continue; }
    if (/(if|else if) \(lang === "pt"\) return /.test(l)) { out.push(l, quoted(l.replace('"pt"', '@@')).replace('@@', '"pt-PT"')); continue; }
    out.push(l.replace(/\bpt: ("(?:[^"\\]|\\.)*")/g, (m, t) => m + ', "pt-PT": ' + quoted(t)));
  }
  // lists of the language codes
  const s = out.join('\n').replace(/\[[^\][\n]*(['"])pt\1[^\][\n]*\]/g, m => /['"]zh['"]/.test(m) && !/pt-PT/.test(m) ? m.replace(/(['"])pt\1/, '$1pt$1, $1pt-PT$1') : m);
  if (s !== src) fs.writeFileSync(file, s);
}
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => /^(vendor|i18n)$/.test(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : /\.js$/.test(e.name) && !/^versionlog|recipeamounts|languages\.js|textcore\.js$/.test(e.name) ? [path.join(d, e.name)] : []);
['pb_public', 'pb_hooks', 'addons'].forEach(d => walk(path.join(ROOT, d)).forEach(tables));
['i18n-keys.js', 'check-addons.js', 'check-hooks.js'].forEach(f => tables(path.join(ROOT, '.github/scripts', f)));
Object.keys(own).filter(k => !used.has(k)).forEach(k => console.log('unused own text: ' + k));
