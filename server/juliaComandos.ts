// Júlia — comandos que alteram dados (sempre com prévia + Confirmar) e conferência do sistema.
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod/v4";
import { ausenciasVRVT, colaboradores, folgas, planoOdontologico, planoSaude } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb, updateSeguroVida, upsertAusencia } from "./db";
import { diasEntre } from "./folgas";
import { acharPorNome, type Colab, mesNaPergunta, nomeBonito, normalizar, palavrasDoNome, type RespostaJulia } from "./julia";
import { moda, tipoVR } from "./juliaConhecimento";

export type TipoAcao = "vr" | "vt" | "desconto" | "folga" | "seguroIncluir" | "seguroTirar" | "editar" | "status" | "cancelarFerias" | "atestado" | "abono" | "exame" | "planoIncluir" | "planoExcluir" | "planoTrocar" | "odontoIncluir" | "odontoExcluir" | "odontoTrocar" | "seguroValor" | "movBonus" | "movBonusPago" | "movNotebook" | "movCreche" | "movSeguro" | "movVT" | "folgaEditar" | "folgaExcluir" | "depIncluir" | "depExcluir" | "setorCriar" | "setorRenomear" | "feriadoCriar" | "feriadoExcluir" | "usuarioAlterar" | "desfazer" | "folgaListaIncluir" | "folgaListaTirou" | "folgaListaRemover" | "jornada" | "planejamento" | "pisoCreche";
export type AcaoJulia = {
  tipo: TipoAcao; titulo: string; colunas: string[];
  itens: { id: number; nome: string; cols: string[]; dados: Record<string, string | number | null> }[];
  foraDoAlcance?: string[];
};
export type RespostaComAcao = RespostaJulia & { acao?: AcaoJulia };

const reais = (v: number | null | undefined) => (v == null || !isFinite(v) ? "—" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const num = (v: unknown) => (v == null || v === "" ? null : Number(String(v).includes(",") ? String(v).replace(/\./g, "").replace(",", ".") : v));
const iso = (d: unknown): string | null => { if (!d) return null; if (d instanceof Date) return d.toISOString().slice(0, 10); const s = String(d); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; };
const br = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const MESES_BR = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** Normaliza o comando sem perder vírgula/ponto dos valores (ex.: 42,50). */
export const normCmd = (s: string) =>
  (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9/,. ]/g, " ").replace(/(\D)[.,](?!\d)/g, "$1 ").replace(/\s+/g, " ").trim();

/** Palavras do nome num comando, tirando as palavras do próprio comando. */
function nomeNoComando(t: string, tirar: RegExp[]): string[] {
  let s = t;
  for (const r of tirar) s = s.replace(r, " ");
  return palavrasDoNome(s);
}
function umaPessoa(palavras: string[], cs: Colab[]): { c?: Colab; erro?: RespostaComAcao } {
  const ativos = cs.filter((c) => c.status === "ativo");
  const a = acharPorNome(palavras, ativos);
  if (!palavras.length || !a.length) return { erro: { texto: palavras.length ? `Não encontrei colaborador ativo com "${palavras.join(" ")}".` : "Faltou dizer de quem é. Ex.: \"alterar VT do Igor Santos para 11,80\"." } };
  if (a.length > 1) return { erro: { texto: `Encontrei ${a.length} pessoas: ${a.slice(0, 6).map((c) => nomeBonito(c.nome)).join(", ")}. Repita o comando com o nome completo.` } };
  return { c: a[0] };
}

// ── Alterar VR / VT ──
export function comandoValor(t: string, cs: Colab[]): RespostaComAcao | null {
  const m = /\b(alterar|altera|altere|mudar|muda|mude|atualizar|atualiza|atualize|trocar|troca|troque|colocar|coloca|coloque|ajustar|ajusta|ajuste)\b.*\b(vr|vt|vale refeicao|vale transporte)\b/.exec(t);
  if (!m) return null;
  const campo: "vr" | "vt" = /\bvt\b|vale transporte/.test(m[2]) ? "vt" : "vr";
  const vm = /\bpara\s+(?:r\s*)?(\d+(?:[.,]\d{1,2})?)\s*$/.exec(t) ?? /\bpara\s+(?:r\s*)?(\d+(?:[.,]\d{1,2})?)\b/.exec(t);
  if (!vm) return { texto: `Para quanto? Ex.: "alterar ${campo.toUpperCase()} de todos para 42,50".` };
  const novo = Math.round(Number(vm[1].replace(",", ".")) * 100) / 100;
  if (!(novo > 0) || novo > (campo === "vr" ? 2000 : 2000)) return { texto: "Valor inválido." };
  const ativos = cs.filter((c) => c.status === "ativo");
  const atual = (c: Colab) => num(campo === "vr" ? c.valorVR : c.valorVT);
  let alvo: Colab[] = []; let escopo = ""; const fora: string[] = [];

  const empresas = Array.from(new Set(ativos.map((c) => c.empresa).filter(Boolean))) as string[];
  const emp = empresas.find((e) => new RegExp(`\\b(da|do|de)\\s+${normalizar(e)}\\b`).test(t));
  const quem = /\bde quem (recebe|tem|ganha)\s+(?:r\s*)?(\d+(?:[.,]\d{1,2})?)/.exec(t);
  const setor = /\bdo setor\s+(.+?)\s+para\b/.exec(t);
  if (/\b(de )?todos\b|\btodo mundo\b|\bgeral\b/.test(t) || emp || quem || setor) {
    let base = ativos;
    if (emp) { base = base.filter((c) => c.empresa === emp); escopo = `da ${emp}`; }
    if (setor) { const s = normalizar(setor[1]); base = base.filter((c) => normalizar(c.setor).includes(s)); escopo += ` do setor ${setor[1]}`; }
    if (quem) { const v = Number(quem[2].replace(",", ".")); base = base.filter((c) => atual(c) != null && Math.abs(atual(c)! - v) < 0.005); escopo += ` de quem recebe ${reais(v)}`; }
    if (campo === "vr") {
      for (const c of base) {
        const tp = tipoVR(c);
        if (tp === "clt") alvo.push(c);
        else if (tp === "estagiario") fora.push(`${nomeBonito(c.nome)} — estagiário`);
        else if (tp === "mensal") fora.push(`${nomeBonito(c.nome)} — VR mensal fixo`);
        else fora.push(`${nomeBonito(c.nome)} — não recebe VR`);
      }
      escopo = `dos CLT${escopo ? " " + escopo : ""}`;
    } else {
      if (!quem && !setor) {
        return { texto: "O VT muda conforme o local de cada pessoa (Salvador e interior têm valores diferentes), então não altero o VT de todos de uma vez. Diga de quem: \"alterar VT de quem recebe 11,80 para 12,00\", \"alterar VT do setor Fábrica FSA para 10,00\" ou \"alterar VT do Igor para 11,80\".", sugestoes: ["Regras do VT"] };
      }
      for (const c of base) {
        const v = atual(c);
        if (v != null && v >= 100) fora.push(`${nomeBonito(c.nome)} — VT fixo (${reais(v)})`);
        else alvo.push(c);
      }
      escopo = escopo.trim();
    }
  } else {
    const p = umaPessoa(nomeNoComando(t, [/\b(alterar|altera|altere|mudar|muda|mude|atualizar|atualiza|atualize|trocar|troca|troque|colocar|coloca|coloque|ajustar|ajusta|ajuste)\b/g, /\b(vr|vt|vale refeicao|vale transporte)\b/g, /\bpara\s+(r\s*)?\d+([.,]\d+)?/g]), cs);
    if (p.erro) return p.erro;
    alvo = [p.c!]; escopo = `de ${nomeBonito(p.c!.nome)}`;
    if (campo === "vr" && tipoVR(p.c!) !== "clt" && tipoVR(p.c!) !== "sem") fora.push(`atenção: ${nomeBonito(p.c!.nome)} hoje é ${tipoVR(p.c!) === "mensal" ? "VR mensal fixo" : "estagiário"}`);
  }
  const muda = alvo.filter((c) => atual(c) == null || Math.abs((atual(c) ?? 0) - novo) >= 0.005);
  const iguais = alvo.length - muda.length;
  if (!muda.length) return { texto: `Nada a alterar: ${alvo.length ? `todos ${escopo} já estão com ${reais(novo)}` : "ninguém se encaixa nesse filtro"}.`, linhas: fora.length ? [{ rotulo: "Fora da alteração", valor: fora.join("; ") }] : undefined };
  const nome = campo === "vr" ? "VR" : "VT";
  return {
    titulo: `Alterar ${nome} ${escopo} para ${reais(novo)}`,
    texto: `${muda.length} pessoa(s) vão mudar${iguais ? ` · ${iguais} já estão com esse valor` : ""}${fora.length ? ` · ${fora.length} fora da alteração` : ""}. Nada foi gravado ainda.`,
    acao: {
      tipo: campo, titulo: `${nome} → ${reais(novo)}`, colunas: ["Colaborador", "Empresa", "De", "Para"],
      itens: muda.map((c) => ({ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), c.empresa ?? "", reais(atual(c)), reais(novo)], dados: { para: novo } })),
      foraDoAlcance: fora,
    },
  };
}

// ── Descontar dias na Planilha VR/VT ──
async function comandoDesconto(t: string, cs: Colab[]): Promise<RespostaComAcao | null> {
  const m = /\bdescont\w*\s+(\d{1,2})\s+dias?\b/.exec(t);
  if (!m) return null;
  const dias = Number(m[1]);
  const hoje = new Date();
  const mes = mesNaPergunta(t) ?? hoje.getMonth() + 1;
  const ano = mes < hoje.getMonth() + 1 - 6 ? hoje.getFullYear() + 1 : hoje.getFullYear();
  const p = umaPessoa(nomeNoComando(t, [/\bdescont\w*\s+\d+\s+dias?\b/g, /\b(de|do|no|na)?\s*(vr|vt|vr e vt|vale refeicao|vale transporte|planilha)\b/g, /\b(em|no mes de|mes de)\s+\w+\b/g]), cs);
  if (p.erro) return p.erro;
  const c = p.c!;
  const db = (await getDb())!;
  const [aus] = await db.select().from(ausenciasVRVT).where(and(eq(ausenciasVRVT.colaboradorId, c.id), eq(ausenciasVRVT.ano, ano), eq(ausenciasVRVT.mes, mes))).limit(1);
  const antes = aus?.diasAusencia ?? 0, depois = antes + dias;
  if (depois > 31) return { texto: `Ficaria com ${depois} dias de ausência manual em ${MESES_BR[mes - 1]}, mais que o mês tem. Confira o número.` };
  const vr = num(c.valorVR), vt = num(c.valorVT);
  const menosVR = vr && vr <= 100 ? vr * dias : null, menosVT = vt && vt < 100 ? vt * dias : null;
  return {
    titulo: `Descontar ${dias} dia(s) de ${nomeBonito(c.nome)} em ${MESES_BR[mes - 1]}/${ano}`,
    texto: `Na Planilha VR/VT, a ausência manual vai de ${antes} para ${depois} dia(s) — desconta VR e VT desses dias. Nada foi gravado ainda.`,
    linhas: [
      { rotulo: "VR a menos", valor: menosVR != null ? `${reais(menosVR)} (${dias} × ${reais(vr)})` : vr ? "VR mensal fixo — confira a regra" : "não recebe VR" },
      { rotulo: "VT a menos", valor: menosVT != null ? `${reais(menosVT)} (${dias} × ${reais(vt)})` : vt ? "VT fixo — não muda por dia" : "não recebe VT" },
    ],
    acao: {
      tipo: "desconto", titulo: `Ausência manual ${antes} → ${depois}`, colunas: ["Colaborador", "Mês", "Ausência atual", "Nova ausência"],
      itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), `${MESES_BR[mes - 1]}/${ano}`, String(antes), String(depois)], dados: { ano, mes, dias: depois, obs: `Desconto de ${dias} dia(s) pela Júlia` } }],
    },
  };
}

// ── Registrar folga ──
export async function comandoFolga(t: string, cs: Colab[]): Promise<RespostaComAcao | null> {
  if (!/\b(registr|lanc|marc|da|dar|coloc)\w*\b.*\bfolgas?\b/.test(t)) return null;
  const datas = Array.from(t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/g)).map((d) => {
    const ano = d[3] ? Number(d[3]) : new Date().getFullYear();
    return `${ano}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}`;
  });
  if (!datas.length) return { texto: "Qual o dia da folga? Ex.: \"registrar folga compensatória do Igor dia 05/12\" ou \"de 05/12 a 06/12\"." };
  const tipo = /compensat/.test(t) ? "compensatoria" : /\boutros?\b|premio|aniversario|doacao/.test(t) ? "outros" : "normal";
  const titulo = tipo === "outros" ? (/premio/.test(t) ? "Prêmio" : /aniversario/.test(t) ? "Aniversário" : /doacao/.test(t) ? "Doação de sangue" : "Outros") : null;
  const p = umaPessoa(nomeNoComando(t, [/\b(meia|meio periodo|manha|tarde|das|as|ate|trabalh\w*|veio|vem|folgou|folgar|folga a|e|\d{1,2}h|\d{1,2}:\d{2})\b/g, /\b(registrar|registra|registre|lancar|lanca|lance|marcar|marca|marque|dar|da|de|colocar|coloca)\b/g, /\bfolgas?\b/g, /\b(compensatoria|normal|outros?|premio|aniversario|doacao|sangue)\b/g, /\b(dia|dias|em|no|na|a|ate)\b/g]), cs);
  if (p.erro) return p.erro;
  const c = p.c!;
  const { meiaDoTexto } = await import("./juliaNovidades");
  const meia = meiaDoTexto(t);
  const ini = datas[0], fim = meia ? ini : datas[1] && datas[1] >= ini ? datas[1] : ini;
  const rot = (tipo === "compensatoria" ? "Compensatória" : tipo === "normal" ? "Normal" : titulo!) + (meia ? ` · meia folga (${meia.periodo === "manha" ? "manhã" : "tarde"} ${meia.inicio}–${meia.fim})` : "");
  return {
    titulo: `Registrar folga de ${nomeBonito(c.nome)}`,
    texto: "Folga é só controle do RH (não mexe no VR/VT). Nada foi gravado ainda.",
    acao: {
      tipo: "folga", titulo: "Nova folga", colunas: ["Colaborador", "Data", "Dias", "Tipo"],
      itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), ini === fim ? br(ini) : `${br(ini)} a ${br(fim)}`, meia ? "½" : String(diasEntre(ini, fim)), rot],
        dados: { inicio: ini, fim, tipoFolga: tipo, titulo, ...(meia ? { meia: 1, periodo: meia.periodo, horaInicio: meia.inicio, horaFim: meia.fim } : {}) } }],
    },
  };
}

// ── Seguro de vida ──
export function comandoSeguro(t: string, cs: Colab[]): RespostaComAcao | null {
  const incluir = /\b(incluir|inclui|inclua|colocar|coloca|coloque|adicionar|adiciona|adicione|por|bota)\b.*\bseguro\b/.test(t);
  const tirar = /\b(tirar|tira|tire|remover|remove|remova|excluir|exclui|exclua)\b.*\bseguro\b/.test(t);
  if (!incluir && !tirar) return null;
  const p = umaPessoa(nomeNoComando(t, [/\b(incluir|inclui|inclua|colocar|coloca|coloque|adicionar|adiciona|adicione|por|bota|tirar|tira|tire|remover|remove|remova|excluir|exclui|exclua)\b/g, /\b(no|do|ao|o|a)\s+seguro( de vida)?\b/g, /\bseguro( de vida)?\b/g]), cs);
  if (p.erro) return p.erro;
  const c = p.c!;
  if (incluir && c.temSeguroVida) return { texto: `${nomeBonito(c.nome)} já tem seguro de vida (${c.valorSeguroVida ?? "—"}).` };
  if (tirar && !c.temSeguroVida) return { texto: `${nomeBonito(c.nome)} não tem seguro de vida.` };
  const valor = c.seguroEmpresa ?? null;
  return {
    titulo: `${incluir ? "Incluir" : "Tirar"} ${nomeBonito(c.nome)} ${incluir ? "no" : "do"} seguro de vida`,
    texto: `${incluir ? `Valor da ${c.empresa}: ${valor ? reais(num(valor)) : "—"} (empresa paga 50%). Lembre de incluir também na Zurich.` : "Lembre de excluir também na Zurich."} Nada foi gravado ainda.`,
    acao: {
      tipo: incluir ? "seguroIncluir" : "seguroTirar", titulo: incluir ? "Incluir no seguro" : "Tirar do seguro", colunas: ["Colaborador", "Empresa", "Valor"],
      itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), c.empresa ?? "", incluir ? reais(num(valor)) : "—"], dados: { valor: valor ? String(valor) : null } }],
    },
  };
}

// ── Conferência do sistema ──
async function conferirSistema(cs: Colab[]): Promise<RespostaComAcao> {
  const db = (await getDb())!;
  const ativos = cs.filter((c) => c.status === "ativo");
  const inativos = cs.filter((c) => c.status !== "ativo");
  const hoje = new Date().toISOString().slice(0, 10);
  const em30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const dg = (s: string | null) => (s || "").replace(/\D/g, "");
  const linhas: string[][] = [];
  const add = (area: string, quem: string, problema: string, fazer: string) => linhas.push([area, quem, problema, fazer]);

  // Cadastro (pessoas dispensadas pelo RH não entram neste aviso)
  for (const c of ativos) {
    if (CADASTRO_DISPENSADO.some((p) => normalizar(c.nome).startsWith(p + " "))) continue;
    if (!iso(c.dataNascimento)) add("Cadastro", nomeBonito(c.nome), "sem data de nascimento", "completar na ficha");
    if (dg(c.cpf).length !== 11) add("Cadastro", nomeBonito(c.nome), "sem CPF válido", "completar na ficha");
    if (!iso(c.admissao)) add("Cadastro", nomeBonito(c.nome), "sem data de admissão", "completar na ficha");
  }
  // VR
  const padrao = moda(ativos.filter((c) => tipoVR(c) === "clt").map((c) => num(c.valorVR)!));
  for (const c of ativos) {
    const tp = tipoVR(c);
    if (tp === "sem") add("VR", nomeBonito(c.nome), "sem VR", "conferir na aba Benefícios");
    else if (tp === "clt" && padrao != null && Math.abs(num(c.valorVR)! - padrao) >= 0.005) add("VR", nomeBonito(c.nome), `VR ${reais(num(c.valorVR))} diferente do padrão CLT ${reais(padrao)}`, "confirmar se é correto");
  }
  // Férias
  for (const c of ativos) {
    const lim = iso(c.dataLimite), saldo = c.saldo ?? 0;
    if (saldo < 0) add("Férias", nomeBonito(c.nome), `saldo negativo (${saldo})`, "conferir lançamentos");
    if (lim && saldo > 0 && lim < hoje) add("Férias", nomeBonito(c.nome), `passou da data limite (${br(lim)}) com ${saldo} dia(s)`, "agendar férias com urgência");
    else if (lim && saldo > 0 && lim <= em30) add("Férias", nomeBonito(c.nome), `data limite em ${br(lim)} com ${saldo} dia(s)`, "agendar férias");
  }
  // Plano de saúde: titulares sem colaborador ativo
  const cpfsAtivos = new Set(ativos.map((c) => dg(c.cpf)));
  const tit = await db.select({ nome: planoSaude.nome, cpf: planoSaude.cpf, empresa: planoSaude.empresa }).from(planoSaude).where(and(eq(planoSaude.tipo, "T"), eq(planoSaude.ativo, true)));
  const planoDispensado = (nome: string) => { const n = normalizar(nome.replace(/\d+/g, " ")); return PLANO_DISPENSADO.some((p) => n.startsWith(p)); };
  for (const t of tit) if (dg(t.cpf).length === 11 && !cpfsAtivos.has(dg(t.cpf)) && !planoDispensado(t.nome)) add("Plano de saúde", nomeBonito(t.nome), "titular no plano, mas não é colaborador ativo", "conferir se saiu (excluir da AMIL)");
  // Odonto: titulares sem colaborador ativo (por nome)
  try {
    const to = await db.select({ nome: planoOdontologico.nome }).from(planoOdontologico).where(and(eq(planoOdontologico.tipo, "T"), eq(planoOdontologico.ativo, true)));
    const nomesAtivos = new Set(ativos.map((c) => normalizar(c.nome)));
    for (const t of to) if (!nomesAtivos.has(normalizar(t.nome)) && !acharPorNome(palavrasDoNome(t.nome), ativos).length) add("Odontológico", nomeBonito(t.nome), "titular no odonto sem colaborador ativo com esse nome", "conferir nome ou desligamento");
  } catch { /* odonto indisponível */ }
  // Seguro
  for (const c of inativos) if (c.temSeguroVida) add("Seguro de vida", nomeBonito(c.nome), "inativo ainda marcado com seguro", "tirar do seguro (e da Zurich)");
  for (const c of ativos) if (c.temSeguroVida && !num(c.valorSeguroVida) && !num(c.seguroEmpresa)) add("Seguro de vida", nomeBonito(c.nome), "seguro sem valor", "conferir valor da empresa");

  const porArea = new Map<string, number>(); linhas.forEach((l) => porArea.set(l[0], (porArea.get(l[0]) ?? 0) + 1));
  return {
    titulo: linhas.length ? `Conferência: ${linhas.length} ponto(s) de atenção` : "Conferência: tudo em ordem ✓",
    texto: linhas.length ? Array.from(porArea.entries()).map(([a, q]) => `${a}: ${q}`).join(" · ") : `Conferi ${ativos.length} colaboradores ativos: cadastro, VR, férias, plano de saúde, odontológico e seguro.`,
    tabela: linhas.length ? { colunas: ["Área", "Quem", "Problema", "O que fazer"], linhas } : undefined,
  };
}

export async function tentarComando(textoOriginal: string, cs: Colab[]): Promise<RespostaComAcao | null> {
  const t = normCmd(textoOriginal);
  if (/\b(confer|verific|checa|chequ|audit|revis)\w*\b.*\b(sistema|tudo|geral|dados|cadastros?)\b|\btudo certo\b|\besta tudo (certo|em ordem)\b/.test(t)) return conferirSistema(cs);
  return (await comandoDesconto(t, cs)) ?? (await comandoFolga(t, cs)) ?? comandoSeguro(t, cs) ?? comandoValor(t, cs);
}

// ── Executar (depois do Confirmar) ──
const itemSchema = z.object({ id: z.number().int(), dados: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) });
/** Colaboradores que o RH dispensou do aviso de cadastro incompleto (CPF, nascimento, admissão) na conferência. */
export const CADASTRO_DISPENSADO = ["kayla"];

/** Titulares do plano de saúde que não são colaboradores, mas ficam no plano por decisão do RH (não aparecem na conferência). */
export const PLANO_DISPENSADO = ["raine andrade dos santos", "alexandre silva souza", "maria raimunda fontes da hora"];

export const juliaAcaoRouter = router({
  executar: protectedProcedure
    .input(z.object({ tipo: z.enum(["vr", "vt", "desconto", "folga", "seguroIncluir", "seguroTirar", "editar", "status", "cancelarFerias", "atestado", "abono", "exame", "planoIncluir", "planoExcluir", "planoTrocar", "odontoIncluir", "odontoExcluir", "odontoTrocar", "seguroValor", "movBonus", "movBonusPago", "movNotebook", "movCreche", "movSeguro", "movVT", "folgaEditar", "folgaExcluir", "depIncluir", "depExcluir", "setorCriar", "setorRenomear", "feriadoCriar", "feriadoExcluir", "usuarioAlterar", "desfazer", "folgaListaIncluir", "folgaListaTirou", "folgaListaRemover", "jornada", "planejamento", "pisoCreche", "enviarEmail"]), itens: z.array(itemSchema).min(1).max(400) }))
    .mutation(async ({ input, ctx }) => {
      const role = (ctx as any).systemUser?.role ?? ((ctx as any).user?.role === "admin" ? "admin" : "usuario");
      if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
      let ok = 0; const erros: string[] = [];
      if (input.tipo === "desfazer") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "O desfazer ainda está em validação." });
      }
      if (input.tipo === "enviarEmail") {
        const { executarEnvio } = await import("./juliaConversa");
        return executarEnvio(input.itens);
      }
      if (input.tipo === "jornada") {
        const { executarJornada } = await import("./juliaPontoMais");
        const r = await executarJornada(input.itens, ctx);
        if (r.ok) (await import("./julia")).esquecerMemoriaJulia();
        return r;
      }
      if (input.tipo === "folgaListaIncluir" || input.tipo === "folgaListaTirou" || input.tipo === "folgaListaRemover") {
        const { executarNovidades } = await import("./juliaNovidades");
        const r = await executarNovidades(input.tipo, input.itens, ctx);
        if (r.ok) (await import("./julia")).esquecerMemoriaJulia();
        return r;
      }
      const H = await import("./juliaHistorico");
      const colabIds = Array.from(new Set(input.itens.map((i) => i.id)));
      const fotos = await H.fotografar(H.escopo(input.tipo, colabIds)).catch(() => null);
      for (const it of input.itens) {
        try {
          const d = it.dados;
          if (input.tipo === "vr" || input.tipo === "vt") {
            const v = Number(d.para);
            if (!(v > 0 && v < 5000)) throw new Error("valor inválido");
            await db.update(colaboradores).set(input.tipo === "vr" ? { valorVR: v.toFixed(2) } as any : { valorVT: v.toFixed(2) } as any).where(eq(colaboradores.id, it.id));
          } else if (input.tipo === "desconto") {
            await upsertAusencia(it.id, Number(d.ano), Number(d.mes), Number(d.dias), String(d.obs ?? ""));
          } else if (input.tipo === "folga") {
            const ini = String(d.inicio), fim = String(d.fim);
            const [nova] = await db.insert(folgas).values({ colaboradorId: it.id, tipo: String(d.tipoFolga), titulo: d.titulo ? String(d.titulo) : null, dataInicio: ini, dataFim: fim, dias: diasEntre(ini, fim), motivo: "Registrada pela Júlia", registradoPor: (ctx as any).systemUser?.nome ?? null }).returning({ id: folgas.id });
            if (Number(d.meia) === 1 && nova) {
              const { gravarMeia } = await import("./folgas");
              await gravarMeia(nova.id, { periodo: d.periodo === "manha" ? "manha" : "tarde", inicio: d.horaInicio ? String(d.horaInicio) : null, fim: d.horaFim ? String(d.horaFim) : null }, (ctx as any).systemUser?.nome ?? null);
            }
          } else if (input.tipo === "planejamento") {
            const { executarPlanejamento } = await import("./juliaPlanejamento");
            await executarPlanejamento(it.id, d);
          } else if (input.tipo === "seguroIncluir") {
            await updateSeguroVida(it.id, { temSeguroVida: true, valorSeguroVida: d.valor ? String(d.valor) : null });
          } else if (input.tipo === "seguroTirar") {
            await updateSeguroVida(it.id, { temSeguroVida: false, valorSeguroVida: null });
          } else if (["folgaEditar", "folgaExcluir", "depIncluir", "depExcluir", "setorCriar", "setorRenomear", "feriadoCriar", "feriadoExcluir", "usuarioAlterar"].includes(input.tipo)) {
            const { executarBloco4 } = await import("./juliaBloco4");
            await executarBloco4(input.tipo, it.id, d, ctx);
          } else if (["movBonus", "movBonusPago", "movNotebook", "movCreche", "movSeguro", "movVT", "pisoCreche"].includes(input.tipo)) {
            const { executarBloco3 } = await import("./juliaBloco3");
            await executarBloco3(input.tipo, it.id, d, ctx);
          } else if (["planoIncluir", "planoExcluir", "planoTrocar", "odontoIncluir", "odontoExcluir", "odontoTrocar", "seguroValor"].includes(input.tipo)) {
            const { executarBloco2 } = await import("./juliaBloco2");
            await executarBloco2(input.tipo, it.id, d);
          } else {
            const { executarBloco1 } = await import("./juliaBloco1");
            await executarBloco1(input.tipo, it.id, d, ctx);
          }
          ok++;
        } catch (e) { erros.push(`${it.id}: ${e instanceof Error ? e.message.slice(0, 80) : "erro"}`); }
      }
      if (ok && fotos) await H.registrar(input.tipo, input.itens, fotos, (ctx as any).systemUser?.nome ?? null);
      if (ok) (await import("./julia")).esquecerMemoriaJulia();
      return { ok, erros };
    }),
});
