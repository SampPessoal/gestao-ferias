// Júlia — assistente do próprio sistema (sem IA externa, nenhum dado sai do servidor).
// Entende perguntas por palavras-chave + nome do colaborador (tolerante a erros de digitação)
// e responde com os dados do banco.
import { metadeEmpresa } from "../shared/seguroVida";
import { contextoSchema } from "./juliaContexto";
import { TRPCError } from "@trpc/server";
import { and, eq, gte, lte, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { colaboradores, empresas, folgas, historicoFerias, setores } from "../drizzle/schema";
import { protectedProcedure } from "./_core/trpc";
import { getDb } from "./db";
import { carregarDadosPlanos, planosDoColaborador } from "./planosColaborador";

export type LinhaJulia = { rotulo: string; valor: string };
export type PlanilhaJulia = { arquivo: string; titulo: string; colunas: string[]; linhas: (string | number | null)[][]; formato?: "xlsx" | "pdf" };
export type RespostaJulia = {
  previaFerias?: unknown[];
  planilha?: PlanilhaJulia;
  ficha?: { colaboradorId: number; formato: "pdf" | "docx" | "xlsx"; nome: string };
  /** Cards de aniversário para o navegador desenhar e baixar */
  cards?: { colaboradorId: number; nome: string; dia: number; mes: number }[];
  acao?: { tipo: string; titulo: string; colunas: string[]; itens: { id: number; nome: string; cols: string[]; dados: Record<string, string | number | null> }[]; foraDoAlcance?: string[] };
  texto: string;
  titulo?: string;
  linhas?: LinhaJulia[];
  tabela?: { colunas: string[]; linhas: string[][] };
  sugestoes?: string[];
  /** Pessoa de quem a resposta fala (a conversa lembra para "dele/dela/e a Fulana?") */
  sobre?: { id: number; nome: string };
  /** Botão com link (ex.: abrir o WhatsApp com a mensagem pronta) */
  link?: { rotulo: string; url: string };
};

// ── Texto ──
export const normalizar = (s: string | null | undefined) =>
  (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9/ ]/g, " ").replace(/\s+/g, " ").trim();
const PARTICULAS = new Set(["de", "da", "do", "dos", "das", "e"]);
export const tokens = (s: string) => normalizar(s).split(" ").filter((t) => t && !PARTICULAS.has(t));

function distancia(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  let ant = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const atual = [i];
    for (let j = 1; j <= n; j++) atual[j] = Math.min(ant[j] + 1, atual[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = atual;
  }
  return ant[n];
}
/** Palavras parecidas: igual, prefixo (>=4 letras) ou até 1 erro (2 se a palavra for longa). */
export function palavraConfere(q: string, n: string): boolean {
  if (q === n) return true;
  if (q.length >= 4 && n.startsWith(q)) return true;
  if (q.length < 4 || q[0] !== n[0]) return false; // erro de digitação só depois da 1ª letra
  return distancia(q, n) <= (q.length >= 8 ? 2 : 1);
}

// Palavras que indicam o assunto (são removidas antes de procurar o nome)
const PALAVRAS_PERGUNTA = new Set(normalizar(`qual quais quem quando onde como que e o a os as do da dos das de no na nos nas
 me fale fala diga mostra mostre ver informe informa sobre pra para por favor tem possui esta estao em
 data datas nascimento nasceu nascido nascida aniversario aniversariantes aniversarios idade anos
 admissao admitido admitida admitidos entrou contratado contratada tempo casa
 cargo cargos funcao setor setores empresa empresas cpf rg telefone celular email dados ficha tudo cadastro
 plano planos saude odonto odontologico amil odontoprev beneficiario numero carteirinha dependente dependentes
 beneficio beneficios vr vt vale refeicao transporte seguro vida auxilio
 ferias saldo vencimento periodo aquisitivo limite dias folga folgas mes ano hoje semana proximo proximos
 janeiro fevereiro abril maio junho julho agosto setembro outubro novembro dezembro colaborador colaboradora funcionario funcionaria
 foi foram eh sao ser era sera ta tava vai ira ele ela eles elas dele dela deles delas esse essa este esta isso desse dessa deste
 meu minha nosso nossa seu sua quanto quantos quanta quantas paga pagam pago valor valores numeros quero queria gostaria saber
 consegue pode poderia preciso favor obrigado obrigada ai la aqui ja ainda tambem mais menos atual atualmente hoje agora com sem
 uma um relacao relacoes lista listas listagem todos todas titular titulares
 sabe saber sei gostaria gostar queria quero preciso precisava informacao informacoes info situacao detalhe detalhes colaboradores funcionarios pessoa`).split(" "));

/** Palavras da pergunta que sobram para o nome (tira as de pergunta e números). */
export function palavrasDoNome(pergunta: string): string[] {
  const t = normalizar(pergunta).replace(/\b(de|em|mes de) marco\b/g, " ");
  return tokens(t).filter((w) => !PALAVRAS_PERGUNTA.has(w) && !/^\d/.test(w));
}

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_BR = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

// ── Formatação ──
const iso = (d: unknown): string | null => {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  const s = String(d);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};
const br = (d: unknown) => { const s = iso(d); return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—"; };
const reais = (n: number | null | undefined) => (n == null || !isFinite(n) ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const num = (v: unknown) => { if (v == null || v === "") return null; const n = Number(String(v).replace(/\./g, (m, o, s) => (String(s).includes(",") ? "" : ".")).replace(",", ".")); return isFinite(n) ? n : null; };
export const nomeBonito = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (m) => m.toLowerCase());
function idadeEm(nasc: string | null, ref = new Date()): number | null {
  if (!nasc) return null;
  const [y, m, d] = nasc.split("-").map(Number);
  let a = ref.getFullYear() - y;
  if (ref.getMonth() + 1 < m || (ref.getMonth() + 1 === m && ref.getDate() < d)) a--;
  return a;
}
function tempoDeCasa(adm: string | null): string {
  if (!adm) return "—";
  const [y, m, d] = adm.split("-").map(Number);
  const h = new Date();
  let meses = (h.getFullYear() - y) * 12 + (h.getMonth() + 1 - m);
  if (h.getDate() < d) meses--;
  if (meses < 0) return "ainda não começou";
  const a = Math.floor(meses / 12), r = meses % 12;
  return [a ? `${a} ano${a > 1 ? "s" : ""}` : "", r ? `${r} ${r > 1 ? "meses" : "mês"}` : ""].filter(Boolean).join(" e ") || "menos de 1 mês";
}

const AJUDA: string[] = [
  "Data de nascimento do Igor Santos",
  "Quando a Lorena foi admitida?",
  "Plano do Wellington Wanderley",
  "Benefícios da Ana Carolina",
  "Férias do Thiago Teles",
  "Aniversariantes de dezembro",
  "Quem está de férias em dezembro?",
];

export type Colab = {
  id: number; nome: string; status: string; cpf: string | null; cargo: string | null; admissao: unknown; dataNascimento: unknown;
  periodoAquisitivo: unknown; vencimento: unknown; dataLimite: unknown; saldo: number | null; diasDireito: number | null;
  temSeguroVida: boolean | null; valorSeguroVida: string | null; valorVR: string | null; valorVT: string | null; auxilioVeiculo: string | null;
  celular: string | null; emailCorporativo: string | null; empresa: string | null; setor: string | null; seguroEmpresa: string | null;
  dataDemissao?: unknown;
};

// ── Memória curta (15 s) para não ir ao banco várias vezes na mesma pergunta; limpa após qualquer alteração ──
const MEMORIA = new Map<string, { quando: number; valor: Promise<unknown> }>();
export function lembrar<T>(chave: string, fn: () => Promise<T>, ms = 15_000): Promise<T> {
  const m = MEMORIA.get(chave);
  if (m && Date.now() - m.quando < ms) return m.valor as Promise<T>;
  const valor = fn();
  MEMORIA.set(chave, { quando: Date.now(), valor });
  valor.catch(() => MEMORIA.delete(chave));
  return valor;
}
export function esquecerMemoriaJulia() { MEMORIA.clear(); }

export function carregarColaboradores(): Promise<Colab[]> {
  return lembrar("colaboradores", carregarColaboradoresDoBanco);
}
async function carregarColaboradoresDoBanco(): Promise<Colab[]> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
  return (await db.select({
    id: colaboradores.id, nome: colaboradores.nome, status: colaboradores.status, cpf: colaboradores.cpf, cargo: colaboradores.cargo,
    admissao: colaboradores.admissao, dataNascimento: colaboradores.dataNascimento, periodoAquisitivo: colaboradores.periodoAquisitivo,
    vencimento: colaboradores.vencimento, dataLimite: colaboradores.dataLimite, saldo: colaboradores.saldo, diasDireito: colaboradores.diasDireito,
    temSeguroVida: colaboradores.temSeguroVida, valorSeguroVida: colaboradores.valorSeguroVida, valorVR: colaboradores.valorVR,
    valorVT: colaboradores.valorVT, auxilioVeiculo: colaboradores.auxilioVeiculo, celular: colaboradores.celular,
    emailCorporativo: colaboradores.emailCorporativo, empresa: empresas.nome, setor: setores.nome, seguroEmpresa: empresas.valorSeguroVida,
    dataDemissao: colaboradores.dataDemissao,
  }).from(colaboradores)
    .leftJoin(empresas, eq(colaboradores.empresaId, empresas.id))
    .leftJoin(setores, eq(colaboradores.setorId, setores.id))) as unknown as Colab[];
}

/** Acha o colaborador pelas palavras do nome (ativos têm preferência). */
const EMPRESAS_E_MESES = new Set(["freire", "joanes", "solar", "sudoeste", "janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]);
// Palavras do próprio sistema não contam como nome ao decidir se a frase cita alguém
const PALAVRAS_DO_SISTEMA = new Set(`relatorio relacao planilha excel lista listagem desligados desligado desligada ativos ativo ativa inativos inativo
demitidos dependentes titulares beneficiarios aniversariantes colaboradores seguro odonto plano saude ferias folgas atestados abonos exames
movimentacao auxilios auxilio bonus indicacao setores feriados usuarios vr vt beneficios saldo admitidos cargo empresa`.split(/\s+/));

/** Acha pelo nome; se a frase tiver palavras a mais ("quero sabe ... do colaborador João Vitor Prates"),
 *  tenta com o final da frase, onde o nome costuma estar. */
export function acharPorNome<T extends { nome: string; status: string }>(palavras: string[], lista: T[]): T[] {
  const r = acharPorNomeExato(palavras, lista);
  if (r.length || palavras.length < 2) return r;
  for (let i = 1; i < palavras.length; i++) {
    const resto = palavras.slice(i);
    if (resto.length === 1 && (resto[0].length < 4 || EMPRESAS_E_MESES.has(resto[0]))) break;
    const r2 = acharPorNomeExato(resto, lista);
    if (r2.length) return r2;
  }
  return [];
}

/** A frase cita alguém pelo nome? (nome de empresa ou de mês não conta) */
export function pessoaCitada<T extends { nome: string; status: string }>(texto: string, lista: T[]): T | null {
  const pal = palavrasDoNome(texto).filter((w) => !EMPRESAS_E_MESES.has(w) && !PALAVRAS_DO_SISTEMA.has(w));
  if (!pal.length) return null;
  const a = acharPorNome(pal, lista);
  return a.length ? a[0] : null;
}

function acharPorNomeExato<T extends { nome: string; status: string }>(palavras: string[], lista: T[]): T[] {
  if (!palavras.length) return [];
  const pont = lista.map((c) => {
    const tn = tokens(c.nome);
    let ok = 0;
    for (const q of palavras) if (tn.some((n) => palavraConfere(q, n))) ok++;
    const primeiro = palavraConfere(palavras[0], tn[0]) ? 1 : 0;
    return { c, ok, primeiro, exato: normalizar(c.nome) === palavras.join(" ") ? 1 : 0 };
  }).filter((p) => p.ok === palavras.length || (palavras.length >= 3 && p.ok >= palavras.length - 1 && p.primeiro));
  if (!pont.length) return [];
  pont.sort((a, b) => b.exato - a.exato || b.ok - a.ok || b.primeiro - a.primeiro || (a.c.status === "ativo" ? -1 : 1) - (b.c.status === "ativo" ? -1 : 1));
  const top = pont.filter((p) => p.exato === pont[0].exato && p.ok === pont[0].ok && p.primeiro === pont[0].primeiro);
  const ativos = top.filter((p) => p.c.status === "ativo");
  return (ativos.length ? ativos : top).map((p) => p.c);
}

export function mesNaPergunta(t: string): number | null {
  // "marco" só é março quando vier como "de/em março" (senão pode ser o nome Marco)
  const m = MESES.findIndex((nome) => new RegExp(nome === "marco" ? `\\b(de|em|mes de) marco\\b` : `\\b${nome}\\b`).test(t));
  if (m >= 0) return m + 1;
  if (/\beste mes\b|\bmes atual\b|\bdeste mes\b|\bdo mes\b/.test(t)) return new Date().getMonth() + 1;
  if (/\bproximo mes\b/.test(t)) return ((new Date().getMonth() + 1) % 12) + 1;
  return null;
}

// ── Respostas por assunto ──
async function respostaPlanos(c: Colab, so?: "saude" | "odonto"): Promise<RespostaJulia> {
  const p = await planosDoColaborador(c.id, { dados: await lembrar("dadosPlanos", carregarDadosPlanos), colab: { id: c.id, nome: c.nome, cpf: c.cpf } });
  const linhas: LinhaJulia[] = [];
  const tabela: string[][] = [];
  const add = (titulo: string, plano: typeof p.saude) => {
    if (!plano) { linhas.push({ rotulo: titulo, valor: "não possui" }); return; }
    const deps = plano.linhas.filter((l) => l.tipo === "D").length;
    linhas.push({ rotulo: titulo, valor: `${plano.plano} · ${deps ? `${deps} dependente${deps > 1 ? "s" : ""}` : "sem dependentes"} · total ${reais(plano.total.valor)} (empresa ${reais(plano.total.empresaPaga)} · colaborador ${reais(plano.total.colaboradorPaga)})` });
    for (const l of plano.linhas) tabela.push([titulo.replace("Plano ", ""), nomeBonito(l.nome), l.parentesco, l.numero, l.plano, reais(l.valor), reais(l.empresaPaga), reais(l.colaboradorPaga)]);
  };
  if (so !== "odonto") add("Plano de saúde (AMIL)", p.saude);
  if (so !== "saude") add("Plano odontológico (OdontoPrev)", p.odonto);
  return {
    titulo: `${nomeBonito(c.nome)} · ${c.empresa ?? ""}`,
    texto: tabela.length ? "Planos e beneficiários:" : "Não encontrei plano para essa pessoa.",
    linhas,
    tabela: tabela.length ? { colunas: ["Plano", "Beneficiário", "Tipo", "Nº", "Plano", "Valor", "Empresa", "Colaborador"], linhas: tabela } : undefined,
  };
}

async function respostaBeneficios(c: Colab): Promise<RespostaJulia> {
  const p = await planosDoColaborador(c.id, { dados: await lembrar("dadosPlanos", carregarDadosPlanos), colab: { id: c.id, nome: c.nome, cpf: c.cpf } });
  const vr = num(c.valorVR), vt = num(c.valorVT), aux = num(c.auxilioVeiculo);
  const seg = c.temSeguroVida ? num(c.valorSeguroVida) ?? num(c.seguroEmpresa) : null;
  const linhas: LinhaJulia[] = [
    { rotulo: "Plano de saúde", valor: p.saude ? `${p.saude.plano} · nº ${p.saude.linhas[0]?.numero} · ${p.saude.linhas.length - 1} dependente(s) · colaborador paga ${reais(p.saude.total.colaboradorPaga)}` : "não possui" },
    { rotulo: "Plano odontológico", valor: p.odonto ? `${p.odonto.plano} · nº ${p.odonto.linhas[0]?.numero} · ${p.odonto.linhas.length - 1} dependente(s) · colaborador paga ${reais(p.odonto.total.colaboradorPaga)}` : "não possui" },
    { rotulo: "Seguro de vida", valor: c.temSeguroVida ? `sim · ${reais(seg)} (empresa ${reais(seg != null ? metadeEmpresa(seg) : null)} · colaborador ${reais(seg != null ? seg - metadeEmpresa(seg) : null)})` : "não possui" },
    { rotulo: "Vale-refeição", valor: vr ? `${reais(vr)} ${vr > 100 ? "por mês" : "por dia"}` : "não possui" },
    { rotulo: "Vale-transporte", valor: vt ? (vt >= 100 ? `${reais(vt)} (valor fixo)` : `${reais(vt)} por dia`) : "não possui" },
  ];
  if (aux) linhas.push({ rotulo: "Auxílio veículo", valor: reais(aux) });
  return { titulo: `${nomeBonito(c.nome)} · ${c.empresa ?? ""}`, texto: "Benefícios:", linhas };
}

async function respostaFerias(c: Colab): Promise<RespostaJulia> {
  const db = (await getDb())!;
  const lanc = await db.select({ saida: historicoFerias.dataSaida, retorno: historicoFerias.dataRetorno, dias: historicoFerias.diasGozados, vendidos: historicoFerias.diasVendidos, ref: historicoFerias.periodoRef })
    .from(historicoFerias).where(eq(historicoFerias.colaboradorId, c.id));
  lanc.sort((a, b) => String(iso(b.saida)).localeCompare(String(iso(a.saida))));
  const hoje = new Date().toISOString().slice(0, 10);
  const proximas = lanc.filter((l) => (iso(l.retorno) ?? "") >= hoje);
  const linhas: LinhaJulia[] = [
    { rotulo: "Período aquisitivo", valor: c.periodoAquisitivo ? `${br(c.periodoAquisitivo)} a ${br(c.vencimento)}` : "—" },
    { rotulo: "Saldo", valor: `${c.saldo ?? "—"} dia(s)` },
    { rotulo: "Data limite para sair", valor: br(c.dataLimite) },
  ];
  if (proximas.length) linhas.push({ rotulo: "Férias marcadas/em curso", valor: proximas.map((l) => `${br(l.saida)} a ${br(l.retorno)} (${l.dias} dias${l.vendidos ? ` + venda ${l.vendidos}` : ""})`).join("; ") });
  return {
    titulo: `${nomeBonito(c.nome)} · ${c.empresa ?? ""}`, texto: "Férias:", linhas,
    tabela: lanc.length ? { colunas: ["Saída", "Retorno", "Gozados", "Vendidos", "Período"], linhas: lanc.slice(0, 8).map((l) => [br(l.saida), br(l.retorno), String(l.dias ?? 0), String(l.vendidos ?? 0), l.ref ?? "—"]) } : undefined,
  };
}

async function respostaFolgas(c: Colab): Promise<RespostaJulia> {
  const db = (await getDb())!;
  try {
    const fs = await db.select().from(folgas).where(eq(folgas.colaboradorId, c.id));
    fs.sort((a, b) => b.dataInicio.localeCompare(a.dataInicio));
    const { lerMeias, textoMeia } = await import("./folgas");
    const meias = await lerMeias(fs.map((f) => f.id));
    const rot = (f: typeof fs[number]) => (f.tipo === "compensatoria" ? "Compensatória" : f.tipo === "normal" ? "Normal" : f.titulo || "Outros") + (meias.get(f.id) ? ` · ${textoMeia(meias.get(f.id)!)}` : "");
    return {
      titulo: nomeBonito(c.nome),
      texto: fs.length ? `${fs.length} folga(s) registrada(s):` : "Nenhuma folga registrada.",
      tabela: fs.length ? { colunas: ["Data", "Dias", "Tipo", "Motivo"], linhas: fs.map((f) => [f.dataInicio === f.dataFim ? br(f.dataInicio) : `${br(f.dataInicio)} a ${br(f.dataFim)}`, meias.get(f.id) ? "½" : String(f.dias), rot(f), f.motivo ?? "—"]) } : undefined,
    };
  } catch {
    return { texto: "A Relação de Folgas ainda não está disponível." };
  }
}

function respostaDados(c: Colab, foco?: string): RespostaJulia {
  const nasc = iso(c.dataNascimento), adm = iso(c.admissao);
  const todas: Record<string, LinhaJulia> = {
    nascimento: { rotulo: "Data de nascimento", valor: nasc ? `${br(nasc)} (${idadeEm(nasc)} anos)` : "não cadastrada" },
    admissao: { rotulo: "Admissão", valor: adm ? `${br(adm)} (${tempoDeCasa(adm)} de casa)` : "não cadastrada" },
    cargo: { rotulo: "Cargo", valor: c.cargo || "não cadastrado" },
    setor: { rotulo: "Setor", valor: c.setor || "—" },
    empresa: { rotulo: "Empresa", valor: c.empresa || "—" },
    cpf: { rotulo: "CPF", valor: c.cpf || "—" },
    contato: { rotulo: "Celular / e-mail", valor: [c.celular, c.emailCorporativo].filter(Boolean).join(" · ") || "—" },
    status: { rotulo: "Situação", valor: c.status === "ativo" ? "ativo" : "inativo" },
  };
  const linhas = foco && todas[foco] ? [todas[foco]] : Object.values(todas);
  return { titulo: `${nomeBonito(c.nome)} · ${c.empresa ?? ""}`, texto: foco ? "" : "Dados do cadastro:", linhas };
}

async function listaAniversariantes(mes: number, cs: Colab[]): Promise<RespostaJulia> {
  const ano = new Date().getFullYear();
  const l = cs.filter((c) => c.status === "ativo" && iso(c.dataNascimento)?.slice(5, 7) === String(mes).padStart(2, "0"))
    .map((c) => ({ c, d: iso(c.dataNascimento)! })).sort((a, b) => a.d.slice(8).localeCompare(b.d.slice(8)) || a.c.nome.localeCompare(b.c.nome));
  return {
    texto: l.length ? `${l.length} aniversariante(s) em ${MESES_BR[mes - 1]}:` : `Ninguém faz aniversário em ${MESES_BR[mes - 1]}.`,
    tabela: l.length ? { colunas: ["Dia", "Nome", "Completa", "Empresa"], linhas: l.map(({ c, d }) => [d.slice(8, 10), nomeBonito(c.nome), `${ano - Number(d.slice(0, 4))} anos`, c.empresa ?? ""]) } : undefined,
  };
}

async function listaFeriasDoMes(mes: number, cs: Colab[]): Promise<RespostaJulia> {
  const db = (await getDb())!;
  const h = new Date(); let ano = h.getFullYear(); if (mes < h.getMonth() + 1 - 6) ano++;
  const ini = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  const lanc = await db.select({ id: historicoFerias.colaboradorId, saida: historicoFerias.dataSaida, retorno: historicoFerias.dataRetorno, dias: historicoFerias.diasGozados, vend: historicoFerias.diasVendidos })
    .from(historicoFerias).where(and(lte(historicoFerias.dataSaida, fim as any), gte(historicoFerias.dataRetorno, ini as any)));
  const porId = new Map(cs.map((c) => [c.id, c]));
  const l = lanc.filter((x) => porId.get(x.id)?.status === "ativo").sort((a, b) => String(iso(a.saida)).localeCompare(String(iso(b.saida))));
  return {
    texto: l.length ? `${l.length} pessoa(s) de férias em ${MESES_BR[mes - 1]}/${ano}:` : `Ninguém de férias em ${MESES_BR[mes - 1]}/${ano}.`,
    tabela: l.length ? { colunas: ["Nome", "Empresa", "Saída", "Retorno", "Dias"], linhas: l.map((x) => { const c = porId.get(x.id)!; return [nomeBonito(c.nome), c.empresa ?? "", br(x.saida), br(x.retorno), `${x.dias}${x.vend ? ` + venda ${x.vend}` : ""}`]; }) } : undefined,
  };
}

// ── Roteador da pergunta ──
export async function responderJulia(perguntaOriginal: string, ctxJulia?: unknown): Promise<RespostaJulia> {
  // Vocabulário aberto: abreviações, sinônimos, pedidos livres e erros de digitação
  // Ponto (Zorya) antes do vocabulário, para "ponto" não virar nome de pessoa
  // Novidades (Folgas a tirar, Folha de ponto) antes do ponto e das folgas comuns
  // Planilha VR/VT: guia da tela e descontos (ausências) em lote
  const { tentarPlanilhaVRVT } = await import("./juliaPlanilhaVRVT");
  const pvr = await tentarPlanilhaVRVT(perguntaOriginal, await carregarColaboradores());
  if (pvr) return pvr;
  const { tentarPlanejamento } = await import("./juliaPlanejamento");
  const plan = await tentarPlanejamento(perguntaOriginal, await carregarColaboradores());
  if (plan) return plan;
  const { tentarGestao } = await import("./juliaGestao");
  const gestao = await tentarGestao(perguntaOriginal, await carregarColaboradores());
  if (gestao) return gestao;
  const { tentarNovidades } = await import("./juliaNovidades");
  const novo = await tentarNovidades(perguntaOriginal, await carregarColaboradores());
  if (novo) return novo;
  const { tentarTelas } = await import("./juliaTelas");
  const tela = await tentarTelas(perguntaOriginal, await carregarColaboradores());
  if (tela) return tela;
  const { tentarPontoMais } = await import("./juliaPontoMais");
  const pm = await tentarPontoMais(perguntaOriginal, await carregarColaboradores(), ctxJulia);
  if (pm) return pm;
  const { tentarPonto } = await import("./juliaPonto");
  const ponto = await tentarPonto(perguntaOriginal, await carregarColaboradores());
  if (ponto) return ponto;
  const { entenderPedido, sugestoesPorTema } = await import("./juliaVocabulario");
  const pergunta = entenderPedido(perguntaOriginal, await carregarColaboradores());
  const r = await responderJuliaBase(pergunta, ctxJulia);
  if (/^Não encontrei ninguém com/.test(r.texto ?? "")) {
    const sug = sugestoesPorTema(pergunta);
    if (sug.length) return { texto: "Não entendi direito o que você quer. É alguma destas?", sugestoes: sug };
  }
  return r;
}

async function responderJuliaBase(pergunta: string, ctxJulia?: unknown): Promise<RespostaJulia> {
  const t = normalizar(pergunta);
  if (/^(ajuda|help|menu|comandos|o que voce faz|o que voce sabe fazer)$/.test(t)) return (await import("./juliaConhecimento")).textoAjuda();
  if (!t || /^(oi|ola|bom dia|boa tarde|boa noite|ajuda|help|menu)\b/.test(t) && t.split(" ").length <= 3) {
    return { texto: "Oi! Eu sou a Júlia, assistente do sistema. Pergunte sobre um colaborador (nascimento, admissão, cargo, plano, benefícios, férias, folgas) ou peça listas como aniversariantes e férias do mês.", sugestoes: AJUDA };
  }
  const tem = (re: RegExp) => re.test(t);
  const cs = await carregarColaboradores();
  const mes = mesNaPergunta(t);

  // Ajuda, conferência, comandos (com prévia), regras e páginas
  const { textoAjuda, respostaPaginas, respostaRegras } = await import("./juliaConhecimento");
  if (/\b(o que (voce|vc) (sabe|faz|pode)|ajuda|comandos|como (te )?uso)\b/.test(t)) return textoAjuda();
  const { tentarCards } = await import("./juliaCards");
  const card = await tentarCards(pergunta, cs);
  if (card) return card;
  const { tentarDia } = await import("./juliaDia");
  const dia = await tentarDia(pergunta, cs);
  if (dia) return dia;
  const { tentarBloco6 } = await import("./juliaBloco6");
  const acesso = ctxJulia as { systemUser?: { role?: string }; user?: { role?: string } } | undefined;
  const podeVerHistorico = (acesso?.systemUser?.role ?? acesso?.user?.role) === "admin";
  const b6 = await tentarBloco6(pergunta, cs, podeVerHistorico);
  if (b6) return b6 as RespostaJulia;
  const { tentarRelatorio } = await import("./juliaRelatorios");
  const rel = await tentarRelatorio(pergunta, cs);
  if (rel) return rel;

  const { tentarBloco4 } = await import("./juliaBloco4");
  const b4 = await tentarBloco4(pergunta, cs, ctxJulia);
  if (b4) return b4 as RespostaJulia;
  const { tentarBloco3 } = await import("./juliaBloco3");
  const b3 = await tentarBloco3(pergunta, cs);
  if (b3) return b3 as RespostaJulia;
  const { tentarBloco2 } = await import("./juliaBloco2");
  const b2 = await tentarBloco2(pergunta, cs);
  if (b2) return b2 as RespostaJulia;
  const { tentarBloco1 } = await import("./juliaBloco1");
  const b1 = await tentarBloco1(pergunta, cs);
  if (b1) return b1 as RespostaJulia;
  const { tentarComando } = await import("./juliaComandos");
  const cmd = await tentarComando(pergunta, cs);
  if (cmd) return cmd;
  const regra = respostaRegras(t, cs as any);
  if (regra) return regra;
  const pag = respostaPaginas(t);
  if (pag) return pag;

  // Listas (sem pessoa)
  if (tem(/\baniversariantes?\b|\baniversarios\b|quem faz aniversario/) && mes) return listaAniversariantes(mes, cs);
  if (tem(/\bquem\b.*\bferias\b|\bferias do mes\b|\bde ferias em\b|\bferias em (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/) && mes) return listaFeriasDoMes(mes, cs);

  // Pessoa
  const palavras = palavrasDoNome(pergunta);
  const achados = acharPorNome(palavras, cs);
  if (!achados.length) {
    return {
      texto: palavras.length ? `Não encontrei ninguém com "${palavras.join(" ")}". Confira o nome ou tente só o primeiro e o último nome.` : "Não entendi a pergunta. Experimente um destes exemplos:",
      sugestoes: AJUDA,
    };
  }
  if (achados.length > 1) {
    const assunto = tem(/\bplanos?\b|\bbeneficiario\b|\bdependentes?\b|\bodonto|\bsaude\b/) ? "Plano do"
      : tem(/\bbeneficios?\b|\bvr\b|\bvt\b|\bseguro\b/) ? "Benefícios do"
      : tem(/\bfolgas?\b/) ? "Folgas do"
      : tem(/\bferias\b|\bsaldo\b|\bvencimento\b/) ? "Férias do"
      : tem(/\bnasc|\bidade\b/) ? "Nascimento do"
      : tem(/\badmi|\bentrou\b/) ? "Admissão do"
      : tem(/\bcargo\b|\bfuncao\b/) ? "Cargo do"
      : "Dados do";
    return { texto: `Encontrei ${achados.length} pessoas. Qual delas?`, sugestoes: achados.slice(0, 8).map((c) => `${assunto} ${nomeBonito(c.nome)}`) };
  }
  const c = achados[0];
  const aviso = c.status !== "ativo" ? " (inativo)" : "";
  let r: RespostaJulia;
  if (tem(/\bplanos?\b|\bbeneficiario\b|\bcarteirinha\b|\bdependentes?\b|\bamil\b|\bodonto|\bodontoprev\b|\bsaude\b/)) {
    r = await respostaPlanos(c, tem(/\bodonto|\bodontoprev\b/) && !tem(/\bsaude\b|\bamil\b/) ? "odonto" : tem(/\bsaude\b|\bamil\b/) && !tem(/\bodonto/) ? "saude" : undefined);
  } else if (tem(/\bbeneficios?\b|\bvr\b|\bvt\b|\bvale\b|\bseguro\b|\bauxilio\b/)) r = await respostaBeneficios(c);
  else if (tem(/\bfolgas?\b/)) r = await respostaFolgas(c);
  else if (tem(/\bferias\b|\bsaldo\b|\bvencimento\b|\bperiodo\b|\blimite\b/)) r = await respostaFerias(c);
  else if (tem(/\bnasc|\baniversario\b|\bidade\b/)) r = respostaDados(c, "nascimento");
  else if (tem(/\badmi|\bentrou\b|\bcontratad|\btempo de casa\b/)) r = respostaDados(c, "admissao");
  else if (tem(/\bcargo\b|\bfuncao\b/)) r = respostaDados(c, "cargo");
  else if (tem(/\bsetor\b/)) r = respostaDados(c, "setor");
  else if (tem(/\bempresa\b/)) r = respostaDados(c, "empresa");
  else if (tem(/\bcpf\b/)) r = respostaDados(c, "cpf");
  else if (tem(/\btelefone\b|\bcelular\b|\bemail\b|\bcontato\b/)) r = respostaDados(c, "contato");
  else r = respostaDados(c);
  if (aviso && r.titulo) r.titulo += aviso;
  const primeiro = nomeBonito(c.nome).split(" ")[0] + " " + nomeBonito(c.nome).split(" ").slice(-1)[0];
  r.sugestoes = [`Plano do ${primeiro}`, `Benefícios do ${primeiro}`, `Férias do ${primeiro}`, `Dados do ${primeiro}`];
  return r;
}

export const juliaProcedure = protectedProcedure
  .input(z.object({ pergunta: z.string().max(500), contexto: contextoSchema }))
  .mutation(async ({ input: entrada, ctx }) => {
    const role = (ctx as any).systemUser?.role ?? ((ctx as any).user?.role === "admin" ? "admin" : "usuario");
    // Conversa: "manda isso para…" e "dele / dela / e a Fulana?"
    const Conv = await import("./juliaConversa");
    const csConv = await carregarColaboradores();
    if (Conv.ehPedidoDeEnvio(entrada.pergunta)) {
      if (role !== "admin") return { texto: "Só administradores podem mandar resultados para outras pessoas." };
      return Conv.prepararEnvio(entrada.pergunta, entrada.contexto, csConv, (ctx as any).systemUser?.nome ?? null);
    }
    const perguntaResolvida = Conv.resolverReferencias(entrada.pergunta, entrada.contexto, csConv);
    const input = { pergunta: perguntaResolvida };
    const comContexto = <T extends RespostaJulia>(r: T): T => {
      const sobre = Conv.pessoaDaPergunta(perguntaResolvida, csConv) ?? r.sobre;
      const nota = perguntaResolvida !== entrada.pergunta ? `Entendi: "${perguntaResolvida}". ` : "";
      return { ...r, ...(sobre ? { sobre } : {}), ...(nota && r.texto ? { texto: nota + r.texto } : nota ? { texto: nota.trim() } : {}) };
    };
    // "Gemini, ..." ou "IA: ..." vai direto para a IA
    const direto = /^\s*(gemini|ia)\s*[,:]\s*([\s\S]+)$/i.exec(input.pergunta);
    if (direto) {
      const { responderComGemini } = await import("./configIA");
      return (await responderComGemini(direto[2])) ?? { texto: "A IA (Gemini) ainda não está ligada. Um administrador pode configurar em Configurações." };
    }
    // Só chamou a Júlia ("Júlia", "oi Júlia", "Júlia?")
    if (/^\s*(oi|ola|ei|e ai|bom dia|boa tarde|boa noite)?[\s,!]*j[uú]lia[\s,!?.]*$/i.test(input.pergunta)) {
      return { texto: "Oi! Tô aqui. Pode pedir: consultas de colaboradores, folgas a tirar, folha de ponto, relatórios, cards de aniversário… Diga \"ajuda\" para ver tudo o que eu sei fazer.", sugestoes: ["Ajuda", "Folgas a tirar", "Ponto de hoje", "Aniversariantes de dezembro"] };
    }
    // "Como faço…?", "onde fica…?", "passo a passo…": a IA explica com o mapa do sistema e os comandos da Júlia
    if (ehComoFazer(input.pergunta)) {
      const { responderComGemini } = await import("./configIA");
      const ia = await responderComGemini(input.pergunta);
      if (ia && ia.titulo !== "IA indisponível") return ia;
    }
    const { bloqueadoParaUsuario, paraUsuario } = await import("./juliaUsuario");
    // Admin: tudo; usuários: só consultas, relatórios e explicações (sem alterações, sem CPF)
    const responder = async (frase: string): Promise<RespostaJulia> => {
      if (role === "admin") return responderJulia(frase, ctx);
      const bloqueio = bloqueadoParaUsuario(frase);
      if (bloqueio) return bloqueio as RespostaJulia;
      return paraUsuario(await responderJulia(frase, ctx), frase) as RespostaJulia;
    };
    const r = await responder(input.pergunta);
    // Não reconheceu (ou faltou um dado): o Gemini reescreve no jeito que a Júlia entende e ela tenta de novo
    const { vale_traduzir, traduzirPedido } = await import("./juliaTradutor");
    if (vale_traduzir(r)) {
      const nova = await traduzirPedido(input.pergunta, await carregarColaboradores()).catch(() => null);
      if (nova) {
        const r2 = await responder(nova);
        if (!vale_traduzir(r2)) return comContexto({ ...r2, texto: `Entendi assim: "${nova}".${r2.texto ? ` ${r2.texto}` : ""}` });
      }
    }
    return comContexto(await anotarSeNaoEntendeu(input.pergunta, r, ctx));
  });

/** Pergunta de "como faço" (explicação), não um comando nem uma consulta de dados. */
export function ehComoFazer(p: string): boolean {
  const t = normalizar(p);
  return /^(como (eu |que |a gente |se |posso |devo |faco|faz|fazer|registr|lanc|cri|usa|uso|funciona)|onde (fica|eu|vejo|encontro|acho)|qual (e )?o passo|passo a passo|me (ensina|explica)|o que (significa|quer dizer)|para que serve|pra que serve)/.test(t);
}

/** Quando a Júlia não entende: guarda a pergunta (para o RH ensinar depois) e, se a IA estiver ligada,
 *  pede a resposta ao Gemini (só com informações do sistema e números gerais, sem dados pessoais). */
async function anotarSeNaoEntendeu<T extends { texto?: string; titulo?: string }>(pergunta: string, r: T, ctx: unknown): Promise<T> {
  const { naoEntendeu, guardarNaoEntendida } = await import("./juliaNaoEntendidas");
  if (!naoEntendeu(r.texto)) return r;
  void guardarNaoEntendida(pergunta, r.texto ?? "", (ctx as any)?.systemUser?.nome ?? null);
  const { responderComGemini } = await import("./configIA");
  const ia = await responderComGemini(pergunta);
  return ia ? ({ titulo: ia.titulo, texto: ia.texto } as unknown as T) : r;
}
