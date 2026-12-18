// Júlia: perguntas do dia a dia sem nome de pessoa —
// "quem faz aniversário hoje/amanhã/esta semana", "quem está de férias (hoje)", "férias de dezembro",
// "quem sai/volta de férias esta semana", "quantos colaboradores", "folgas de hoje", "quem está de atestado hoje".
import { and, gt, gte, lte } from "drizzle-orm";
import { naoComemora } from "../shared/naoComemora";
import { atestados, folgas, historicoFerias } from "../drizzle/schema";
import { getDb } from "./db";
import type { Colab, RespostaJulia } from "./julia";
import { mesNaPergunta, nomeBonito, normalizar, pessoaCitada } from "./julia";

const MESES_BR = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const DIAS_BR = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const iso = (d: unknown): string | null => {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  const s = String(d);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};
const br = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "—");
const tab = (colunas: string[], linhas: unknown[][]) => ({ colunas, linhas: linhas.map((l) => l.map((v) => (v == null ? "" : String(v)))) });
const brAno = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");

/** Hoje em Salvador (YYYY-MM-DD). */
export function hojeBahia(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}
export function somarDias(isoDia: string, n: number): string {
  const [y, m, d] = isoDia.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const diaDaSemana = (isoDia: string) => { const [y, m, d] = isoDia.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };

/** Período citado na pergunta: hoje, amanhã, esta semana (seg–dom) ou próxima semana. */
export function periodoNaPergunta(t: string, hoje: string): { ini: string; fim: string; rotulo: string } | null {
  if (/\bamanha\b/.test(t)) { const a = somarDias(hoje, 1); return { ini: a, fim: a, rotulo: "amanhã" }; }
  if (/\b(proxima|que vem)\b.*\bsemana\b|\bsemana que vem\b/.test(t)) {
    const seg = somarDias(hoje, ((8 - diaDaSemana(hoje)) % 7) || 7);
    return { ini: seg, fim: somarDias(seg, 6), rotulo: "na próxima semana" };
  }
  if (/\bsemana\b/.test(t)) {
    const seg = somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7));
    return { ini: seg, fim: somarDias(seg, 6), rotulo: "esta semana" };
  }
  if (/\b(hoje|agora|atualmente|neste momento|nesse momento|no momento)\b/.test(t)) return { ini: hoje, fim: hoje, rotulo: "hoje" };
  return null;
}

// Palavras do pedido que não são nome de pessoa (para não confundir "semana" com um nome)
const PALAVRAS_DO_PEDIDO = /\b(quem|quais?|quantos?|quantas?|tem|temos|ha|esta|estao|ta|tao|de|do|da|em|no|na|hoje|amanha|agora|atualmente|momento|neste|nesse|esta|essa|proxima|semana|que|vem|faz|fazem|aniversario|aniversarios|aniversariantes?|ferias|folgas?|atestados?|afastad[oa]s?|sai|saem|saindo|volta|voltam|retorna|retornam|voltando|comeca|comecam|colaboradores?|funcionarios?|empregados?|pessoas?|ativos?|inativos?|total|empresa|empresas|por|mes|de|o|a|os|as|e)\b/g;

export async function tentarDia(pergunta: string, cs: Colab[], agora = new Date()): Promise<RespostaJulia | null> {
  const t = normalizar(pergunta);
  if (/\bcards?\b|\bplanilha\b|\bexcel\b|\bpdf\b|\brelatorio\b/.test(t)) return null; // outros blocos cuidam
  const resto = t.replace(PALAVRAS_DO_PEDIDO, " ").replace(/\s+/g, " ").trim();
  if (resto && pessoaCitada(resto, cs)) return null; // pergunta sobre uma pessoa
  const hoje = hojeBahia(agora);
  const per = periodoNaPergunta(t, hoje);
  const ativos = cs.filter((c) => c.status === "ativo");
  const porId = new Map(cs.map((c) => [c.id, c]));

  // ── Aniversários hoje / amanhã / semana ──
  if (/\baniversari/.test(t) && per) {
    const dias = new Set<string>();
    for (let d = per.ini; d <= per.fim; d = somarDias(d, 1)) dias.add(d.slice(5));
    const ano = Number(hoje.slice(0, 4));
    const l = ativos.filter((c) => { const n = iso(c.dataNascimento); return n && dias.has(n.slice(5)); })
      .map((c) => ({ c, n: iso(c.dataNascimento)! }))
      .sort((a, b) => a.n.slice(5).localeCompare(b.n.slice(5)) || a.c.nome.localeCompare(b.c.nome));
    if (!l.length) return { texto: `Ninguém faz aniversário ${per.rotulo}.` };
    return {
      texto: `${l.length} aniversariante(s) ${per.rotulo}:`,
      tabela: tab(["Dia", "Nome", "Completa", "Empresa", "Setor"], l.map(({ c, n }) => [br(`${ano}-${n.slice(5)}`), nomeBonito(c.nome) + (naoComemora(c.id) ? " (não comemora — religião)" : ""), `${ano - Number(n.slice(0, 4))} anos`, c.empresa ?? "", c.setor ?? ""])),
      sugestoes: l.filter((x) => !naoComemora(x.c.id)).slice(0, 1).map((x) => `Card de aniversário de ${nomeBonito(x.c.nome)}`),
    };
  }

  // ── Férias ──
  if (/\bferias\b/.test(t) && !/\b(vencid|vencend|venc|saldo|limite|periodo|planej)/.test(t)) {
    const db = await getDb();
    if (!db) return null;
    const sai = /\b(sai|saem|saindo|comeca|comecam|inicia|iniciam)\b/.test(t);
    const volta = /\b(volta|voltam|voltando|retorna|retornam|retorno)\b/.test(t);
    const mes = mesNaPergunta(t);
    let ini: string, fim: string, rotulo: string;
    if (per) ({ ini, fim, rotulo } = per);
    else if (mes) {
      const h = new Date(`${hoje}T12:00:00Z`); let ano = h.getUTCFullYear(); if (mes < h.getUTCMonth() + 1 - 6) ano++;
      ini = `${ano}-${String(mes).padStart(2, "0")}-01`; fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10); rotulo = `em ${MESES_BR[mes - 1]}/${ano}`;
    } else if (/^(quem|quais|alguem|tem alguem|quantos|quantas)\b/.test(t) || /^(ferias|de ferias)$/.test(t)) { ini = hoje; fim = hoje; rotulo = "hoje"; }
    else return null;
    const lanc = await db.select({ id: historicoFerias.colaboradorId, saida: historicoFerias.dataSaida, retorno: historicoFerias.dataRetorno, dias: historicoFerias.diasGozados })
      .from(historicoFerias).where(and(lte(historicoFerias.dataSaida, fim as any), gte(historicoFerias.dataRetorno, ini as any), gt(historicoFerias.diasGozados, 0)));
    const l = lanc
      .map((x) => ({ ...x, s: iso(x.saida)!, r: iso(x.retorno)!, c: porId.get(x.id) }))
      .filter((x) => x.c?.status === "ativo")
      // no dia do retorno a pessoa já está trabalhando
      .filter((x) => sai ? x.s >= ini && x.s <= fim : volta ? x.r >= ini && x.r <= fim : x.s <= fim && x.r > ini)
      .sort((a, b) => (volta ? a.r.localeCompare(b.r) : a.s.localeCompare(b.s)));
    const oque = sai ? "sai(em) de férias" : volta ? "volta(m) de férias" : "de férias";
    if (!l.length) return { texto: `Ninguém ${sai ? "sai de férias" : volta ? "volta de férias" : "de férias"} ${rotulo}.` };
    return {
      texto: `${l.length} pessoa(s) ${oque} ${rotulo}:`,
      tabela: tab(["Nome", "Empresa", "Setor", "Saída", "Retorno", "Dias"], l.map((x) => [nomeBonito(x.c!.nome), x.c!.empresa ?? "", x.c!.setor ?? "", brAno(x.s), brAno(x.r), x.dias ?? ""])),
    };
  }

  // ── Folgas hoje / amanhã / semana / mês ──
  if (/\bfolgas?\b/.test(t)) {
    const mes = mesNaPergunta(t);
    let p = per;
    if (!p && mes) { const ano = Number(hoje.slice(0, 4)); p = { ini: `${ano}-${String(mes).padStart(2, "0")}-01`, fim: new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10), rotulo: `em ${MESES_BR[mes - 1]}` }; }
    if (!p && /^(quem|quais|alguem|tem alguem)\b/.test(t)) p = { ini: hoje, fim: hoje, rotulo: "hoje" };
    if (!p) return null;
    const db = await getDb();
    if (!db) return null;
    const lf = await db.select().from(folgas).where(and(lte(folgas.dataInicio, p.fim), gte(folgas.dataFim, p.ini)));
    const l = lf.map((f) => ({ f, c: porId.get(f.colaboradorId) })).filter((x) => x.c?.status === "ativo").sort((a, b) => a.f.dataInicio.localeCompare(b.f.dataInicio));
    if (!l.length) return { texto: `Ninguém de folga ${p.rotulo}.` };
    const tipo = (f: typeof lf[number]) => f.tipo === "compensatoria" ? "Compensatória" : f.tipo === "outros" ? (f.titulo || "Outros") : "Folga";
    return {
      texto: `${l.length} folga(s) ${p.rotulo}:`,
      tabela: tab(["Nome", "Empresa", "Tipo", "De", "Até", "Dias"], l.map(({ f, c }) => [nomeBonito(c!.nome), c!.empresa ?? "", tipo(f), brAno(f.dataInicio), brAno(f.dataFim), f.dias])),
    };
  }

  // ── Atestado hoje / semana ──
  if (/\b(atestados?|afastad)/.test(t) && per) {
    const db = await getDb();
    if (!db) return null;
    const la = await db.select({ id: atestados.colaboradorId, ini: atestados.dataInicio, fim: atestados.dataFim, dias: atestados.diasAfastamento })
      .from(atestados).where(and(lte(atestados.dataInicio, per.fim as any), gte(atestados.dataFim, per.ini as any)));
    const l = la.map((a) => ({ a, c: porId.get(a.id) })).filter((x) => x.c?.status === "ativo").sort((x, y) => String(iso(x.a.ini)).localeCompare(String(iso(y.a.ini))));
    if (!l.length) return { texto: `Ninguém de atestado ${per.rotulo}.` };
    return {
      texto: `${l.length} pessoa(s) de atestado ${per.rotulo}:`,
      tabela: tab(["Nome", "Empresa", "Setor", "De", "Até", "Dias"], l.map(({ a, c }) => [nomeBonito(c!.nome), c!.empresa ?? "", c!.setor ?? "", brAno(iso(a.ini)), brAno(iso(a.fim)), a.dias])),
    };
  }

  // ── Quantos colaboradores ──
  if (/\bquant[oa]s?\b/.test(t) && /\b(colaboradores?|funcionarios?|empregados?|pessoas|ativos?|inativos?)\b/.test(t)
    && !/\b(atestad|abono|ferias|plano|exame|aniver|folga|vr|vt|seguro|notebook|creche|bonus|dependente|odonto|saude)/.test(t)) {
    const inativos = cs.length - ativos.length;
    const porEmpresa = new Map<string, number>();
    for (const c of ativos) porEmpresa.set(c.empresa ?? "Sem empresa", (porEmpresa.get(c.empresa ?? "Sem empresa") ?? 0) + 1);
    const linhas = Array.from(porEmpresa.entries()).sort((a, b) => b[1] - a[1]).map(([e, n]) => [e, n] as (string | number)[]);
    return {
      texto: `Hoje são ${ativos.length} colaboradores ativos${inativos ? ` (e ${inativos} inativos no cadastro)` : ""}.`,
      tabela: tab(["Empresa", "Ativos"], linhas),
    };
  }

  return null;
}

/** Usado na legenda das respostas (ex.: "sexta, 04/12"). */
export const rotuloDia = (isoDia: string) => `${DIAS_BR[diaDaSemana(isoDia)]}, ${br(isoDia)}`;
