// Júlia — vocabulário aberto: reescreve o pedido no vocabulário que a Júlia entende.
// Acentos e maiúsculas já são ignorados em tudo (normalizar). Aqui: abreviações, sinônimos,
// pedidos livres ("puxa os dependentes do odonto") e erros de digitação em palavras-chave.
// Nomes de pessoas nunca são alterados.
import { acharPorNome, type Colab, normalizar, palavrasDoNome } from "./julia";

// Abreviações e grafias comuns (palavra inteira, já sem acento e em minúsculas)
const ABREV: Record<string, string> = {
  vc: "voce", vcs: "voces", tbm: "tambem", tb: "tambem", q: "que", oq: "o que", pq: "porque", td: "todos", tds: "todos", tdo: "todos",
  msm: "mesmo", nd: "nada", qnt: "quanto", qnto: "quanto", qnts: "quantos", qntos: "quantos", qtos: "quantos", qd: "quando", qdo: "quando",
  hj: "hoje", dps: "depois", p: "para", pra: "para", pro: "para o", ngm: "ninguem", blz: "", vlw: "", obg: "", pfv: "", pf: "", plz: "",
  func: "colaboradores", funcs: "colaboradores", colab: "colaborador", colabs: "colaboradores", dep: "dependente", deps: "dependentes",
  aniver: "aniversario", niver: "aniversario", anivers: "aniversariantes", nivers: "aniversariantes", aniversarios: "aniversariantes",
  excell: "excel", exel: "excel", exell: "excel", xls: "excel", xlsx: "excel", planilia: "planilha", pdf: "pdf",
  odontologico: "odonto", odontologica: "odonto", odontologia: "odonto", odontologicos: "odonto", dental: "odonto", dentario: "odonto", dentista: "odonto",
  funcionarios: "colaboradores", funcionario: "colaborador", funcionaria: "colaboradora", empregados: "colaboradores", trabalhadores: "colaboradores",
  pessoal: "colaboradores", equipe: "colaboradores", galera: "colaboradores", povo: "colaboradores",
  demitidos: "desligados", demitidas: "desligados", desligadas: "desligados", inativos: "desligados", inativas: "desligados",
  levantamento: "relacao", apanhado: "relacao", quadro: "relacao", tabela: "relacao", listagem: "relacao", relatorios: "relatorio",
  ticket: "vr", alimentacao: "vr", passagem: "vt", passagens: "vt",
};

// Expressões com mais de uma palavra (aplicadas no texto já normalizado)
const FRASES: [RegExp, string][] = [
  [/\ba gente\b/g, "nos"],
  [/\bvale (refeicao|alimentacao)\b/g, "vr"], [/\bvale transporte\b/g, "vt"],
  [/\b(convenio medico|convenio|plano medico|assistencia medica|plano da amil|amil)\b/g, "plano de saude"],
  [/\bplano odonto\b/g, "odonto"],
  [/\b(que sairam|que saiu|ex (funcionarios|colaboradores))\b/g, "desligados"],
  [/\b(todo mundo|todo o pessoal|todas as pessoas|todos os colaboradores)\b/g, "colaboradores"],
  // "tira/puxa/monta/faz/gera/manda/passa/joga/me da/traz uma relação/lista/planilha" → relatório
  [/\b(me )?(puxa|puxe|puxar|tira|tire|tirar|monta|monte|montar|gera|gere|gerar|faz|faca|fazer|manda|mande|mandar|passa|passe|passar|joga|jogue|jogar|da|de|dar|traz|traga|trazer|preciso de|quero) (um|uma|o|a)? ?(relacao|relatorio|lista|planilha|excel)\b/g, "relatorio"],
  [/\b(no|em|pro|para o|num) excel\b/g, "relatorio excel"],
];

// Pedido livre de lista: "puxa os dependentes do odonto", "me mostra todos do seguro", "lista do VR"
const VERBO_LISTA = /^(me )?(puxa|puxe|puxar|traz|traga|trazer|mostra|mostre|mostrar|ver|veja|lista|liste|listar|passa|passe|quero ver|quero|preciso)\b/;
const TEMA = /\b(dependentes?|titulares?|plano de saude|odonto|seguro|vr|vt|beneficios?|auxilios?|bonus|movimentacao|desligados|colaboradores|ativos)\b/;

// Palavras-chave que a Júlia usa (para corrigir erros de digitação)
const CHAVES = `relatorio relacao planilha excel dependentes dependente titulares titular colaboradores colaborador colaboradora odonto plano saude seguro
beneficios beneficio aniversariantes aniversario ferias folgas folga atestados atestado abonos abono exames exame admissao admitido admitidos nascimento
desligados desligado ativos ativo movimentacao auxilio auxilios bonus indicacao setores setor feriados feriado usuarios usuario cargo empresa
sudoeste freire joanes solar janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro comparar desfazer historico
vencimento saldo venda cancelar lancar registrar alterar incluir excluir trocar desligar reativar cadastrar quantos quantas quais mostrar mostre
dependentes coparticipacao mensalidade carteirinha beneficiario notebook creche veiculo transporte refeicao valores valor regras funciona
odontologico odontologia funcionarios funcionario aniversarios demitidos levantamento alimentacao convenio trabalhadores empregados listagem`.split(/\s+/);
const SET_CHAVES = new Set(CHAVES);
// Palavras comuns que nunca são "corrigidas" (parecidas com palavras-chave, mas corretas)
const PROTEGIDAS = new Set(`folha folhas ficha fichas registro registros campos contas pagar pagamento salario salarios cartao ponto outros outras
certos mesmos nomes titulo titulos cadastro pessoas sabado domingo feriado semana semanas hoje amanha ontem quantia quantidade
empresas setores pagina paginas aba abas tela telas sistema sistemas pedido pedidos numero numeros periodo periodos`.split(/\s+/));

function dist(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let menor = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      menor = Math.min(menor, d[i][j]);
    }
    if (menor > max) return max + 1;
  }
  return d[a.length][b.length];
}

/** Corrige uma palavra digitada errado para a palavra-chave mais próxima (mesma 1ª letra). */
export function corrigirPalavra(w: string): string {
  if (w.length < 6 || SET_CHAVES.has(w) || PROTEGIDAS.has(w)) return w;
  const max = w.length >= 8 ? 2 : 1;
  let melhor = w, md = max + 1;
  for (const k of CHAVES) {
    if (k[0] !== w[0]) continue;
    const dd = dist(w, k, max);
    if (dd < md) { md = dd; melhor = k; }
  }
  return md <= max ? melhor : w;
}

/** Reescreve o pedido no vocabulário da Júlia. Mantém intactos os nomes de pessoas e números/datas. */
export function entenderPedido(pergunta: string, cs: Colab[]): string {
  const nomes = new Set<string>();
  for (const c of cs) for (const p of normalizar(c.nome).split(" ")) if (p.length >= 3) nomes.add(p);
  // 1) palavra a palavra: abreviações e erros de digitação (sem tocar em nomes, números e datas)
  const partes = pergunta.split(/(\s+)/);
  const saida = partes.map((tok) => {
    if (/^\s+$/.test(tok) || !tok) return tok;
    const m = /^([^A-Za-zÀ-ÿ\d]*)([A-Za-zÀ-ÿ\d]+)([^A-Za-zÀ-ÿ\d]*)$/.exec(tok);
    if (!m) return tok;
    const [, pre, palavra, pos] = m;
    const n = normalizar(palavra);
    if (!n || /\d/.test(n)) return tok;
    if (ABREV[n] !== undefined) return pre + ABREV[n] + pos;
    if (nomes.has(n)) return tok;
    const cor = corrigirPalavra(n);
    if (cor === n) return tok;
    return pre + (ABREV[cor] !== undefined ? ABREV[cor] : cor) + pos;
  }).join("");
  // 2) expressões
  const base = normalizar(saida);
  let t = base;
  for (const [re, por] of FRASES) t = t.replace(re, por);
  // 3) pedido livre de lista sem nome de pessoa → relatório
  let prefixo = "";
  if (!/\brelatorio\b|\brelacao\b/.test(t) && VERBO_LISTA.test(t) && TEMA.test(t)) {
    const pal = palavrasDoNome(t);
    if (!pal.length || !acharPorNome(pal, cs).length) prefixo = "relacao ";
  }
  // Sem expressões trocadas: preserva acentos e maiúsculas do original (nomes de setor, feriado etc.)
  if (t === base) return (prefixo + saida).replace(/\s+/g, " ").trim();
  return (prefixo + t).replace(/\s+/g, " ").trim();
}

/** Temas citados na pergunta — para sugerir quando a Júlia não entender. */
export function sugestoesPorTema(t: string): string[] {
  const s: string[] = [];
  if (/\bdependentes?\b/.test(t)) s.push("Relação dos dependentes do odonto", "Relação dos dependentes do plano de saúde");
  if (/\bodonto\b/.test(t)) s.push("Relação do odonto", "Quem tem odonto Master");
  if (/\bplano\b|\bsaude\b/.test(t)) s.push("Relatório do plano de saúde", "Quem está sem plano");
  if (/\bseguro\b/.test(t)) s.push("Relatório do seguro", "Quem está sem seguro");
  if (/\bferias\b/.test(t)) s.push("Quem está de férias em dezembro", "Relatório de saldo de férias");
  if (/\baniversari/.test(t)) s.push("Aniversariantes de dezembro");
  if (/\bvr\b|\bvt\b|\bbeneficio/.test(t)) s.push("Relatório de VR e VT", "Regras do VR");
  if (/\bcolaborador|\bativos\b|\bdesligad/.test(t)) s.push("Relatório de colaboradores ativos", "Relatório dos desligados");
  return Array.from(new Set(s)).slice(0, 6);
}
