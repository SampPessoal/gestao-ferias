// Júlia — Bloco 6: perguntas combinadas, comparação entre meses, histórico e desfazer.
import { and, eq, gte, lte } from "drizzle-orm";
import { atestados, historicoFerias, planoOdontologico, planoSaude } from "../drizzle/schema";
import { getDb, getPlanilhaVRVT } from "./db";
import { type Colab, nomeBonito, normalizar, type RespostaJulia } from "./julia";
import type { AcaoJulia } from "./juliaComandos";
import { tipoVR } from "./juliaConhecimento";
import { ultimos } from "./juliaHistorico";

type R6 = RespostaJulia & { acao?: AcaoJulia };
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_BR = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const iso = (d: unknown): string | null => { if (!d) return null; if (d instanceof Date) return d.toISOString().slice(0, 10); const s = String(d); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; };
const br = (d: unknown) => { const s = iso(d); return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—"; };
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hoje = () => new Date().toISOString().slice(0, 10);
const idade = (nasc: string | null) => { if (!nasc) return null; const [y, m, d] = nasc.split("-").map(Number); const h = new Date(); let a = h.getFullYear() - y; if (h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) a--; return a; };
const dig = (s: string | null | undefined) => (s || "").replace(/\D/g, "");
const COD: Record<string, string> = { "prata qc": "967067", "prata qp": "967068", "ouro qc": "967077", "ouro qp": "967078", "s750": "963730" };
const NOME_COD: Record<string, string> = { "967067": "Prata QC", "967068": "Prata QP", "967077": "Ouro QC", "967078": "Ouro QP", "963730": "AMIL S750" };

/** "março de 2026", "03/2026", "15/03/2026" ou "2026" → data limite (início/fim do período). */
function dataDe(trecho: string, fim: boolean): string | null {
  let m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(trecho);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = /\b(\d{1,2})\/(\d{4})\b/.exec(trecho);
  const mm = m ? Number(m[1]) : (() => { const i = MESES.findIndex((x) => new RegExp(`\\b${x}\\b`).test(trecho)); return i >= 0 ? i + 1 : null; })();
  const ano = Number(m?.[2] ?? /\b(20\d{2}|19\d{2})\b/.exec(trecho)?.[1] ?? new Date().getFullYear());
  if (!mm) return /\b(20\d{2}|19\d{2})\b/.test(trecho) ? (fim ? `${ano}-12-31` : `${ano}-01-01`) : null;
  return fim ? new Date(Date.UTC(ano, mm, 0)).toISOString().slice(0, 10) : `${ano}-${String(mm).padStart(2, "0")}-01`;
}

type Filtro = { rotulo: string; ok: (c: Colab) => boolean; novo?: boolean };

export async function perguntaCombinada(t: string, cs: Colab[]): Promise<R6 | null> {
  if (!/\b(quem|quais|quantos|quantas|lista|liste|listar|mostra|mostre|relatorio|colaboradores|pessoas|funcionarios)\b/.test(t)) return null;
  const f: Filtro[] = [];
  const emp = ["freire", "joanes", "solar", "sudoeste"].find((e) => new RegExp(`\\b${e}\\b`).test(t));
  if (emp) f.push({ rotulo: `empresa ${emp.toUpperCase()}`, ok: (c) => normalizar(c.empresa ?? "") === emp });
  const setores = Array.from(new Set(cs.map((c) => c.setor).filter(Boolean))) as string[];
  const setor = setores.sort((a, b) => b.length - a.length).find((s) => t.includes(normalizar(s)));
  if (setor) f.push({ rotulo: `setor ${setor}`, ok: (c) => c.setor === setor });
  // admissão
  let m = /\b(?:admitid\w*|entr(?:ou|aram)|contratad\w*|admissao)\s+(depois de|apos|a partir de|desde|antes de|ate|em|no mes de|no ano de|de)\s+(.+?)(?=\s+(?:e|com|sem|que|da|na|do|no)\s|$)/.exec(t);
  if (m) {
    const op = m[1], trecho = m[2];
    const ini = dataDe(trecho, false), fim = dataDe(trecho, true);
    if (ini && fim) {
      const ad = (c: Colab) => iso(c.admissao) ?? "";
      if (/depois|apos/.test(op)) f.push({ rotulo: `admitidos depois de ${br(fim)}`, ok: (c) => ad(c) > fim, novo: true });
      else if (/a partir|desde/.test(op)) f.push({ rotulo: `admitidos a partir de ${br(ini)}`, ok: (c) => ad(c) >= ini, novo: true });
      else if (/antes/.test(op)) f.push({ rotulo: `admitidos antes de ${br(ini)}`, ok: (c) => !!ad(c) && ad(c) < ini, novo: true });
      else if (/ate/.test(op)) f.push({ rotulo: `admitidos até ${br(fim)}`, ok: (c) => !!ad(c) && ad(c) <= fim, novo: true });
      else f.push({ rotulo: `admitidos entre ${br(ini)} e ${br(fim)}`, ok: (c) => ad(c) >= ini && ad(c) <= fim, novo: true });
    }
  }
  // idade
  m = /\b(mais de|acima de|maior que|menos de|abaixo de|menor que|com)\s+(\d{1,2})\s+anos\b/.exec(t);
  if (m) { const n = Number(m[2]); const mais = /mais|acima|maior/.test(m[1]); const igual = m[1] === "com";
    f.push({ rotulo: `${igual ? "com" : mais ? "mais de" : "menos de"} ${n} anos`, ok: (c) => { const i = idade(iso(c.dataNascimento)); return i != null && (igual ? i === n : mais ? i > n : i < n); }, novo: true }); }
  // aniversário
  m = /\b(?:aniversario|aniversariam|fazem aniversario|nasceram|nascid\w*)\s+(?:em|de|no mes de)\s+(\w+)/.exec(t);
  if (m) { const i = MESES.indexOf(m[1]); if (i >= 0) f.push({ rotulo: `aniversário em ${MESES_BR[i]}`, ok: (c) => (iso(c.dataNascimento) ?? "").slice(5, 7) === String(i + 1).padStart(2, "0") }); }
  // cargo
  m = /\b(?:cargo(?: de)?|que sao|sao)\s+(analista|assistente|auxiliar|coordenador|gerente|supervisor|tecnico|estagiario|desenvolvedor|programador|diretor|analistas?|[a-z]{4,})\b/.exec(t);
  if (m && !/\b(ativos?|desligad\w*|inativ\w*)\b/.test(m[1])) { const k = m[1].replace(/s$/, ""); f.push({ rotulo: `cargo com "${k}"`, ok: (c) => normalizar(c.cargo ?? "").includes(k), novo: true }); }
  // VR / VT
  if (/\bestagiari\w*\b/.test(t) && !m) f.push({ rotulo: "estagiários (VR)", ok: (c) => tipoVR(c) === "estagiario", novo: true });
  if (/\bvr (mensal|fixo)\b/.test(t)) f.push({ rotulo: "VR mensal fixo", ok: (c) => tipoVR(c) === "mensal", novo: true });
  if (/\bvt fixo\b/.test(t)) f.push({ rotulo: "VT fixo", ok: (c) => Number(c.valorVT ?? 0) >= 100, novo: true });
  if (/\bsem vt\b/.test(t)) f.push({ rotulo: "sem VT", ok: (c) => !Number(c.valorVT ?? 0), novo: true });
  if (/\bsem vr\b/.test(t)) f.push({ rotulo: "sem VR", ok: (c) => tipoVR(c) === "sem", novo: true });
  // seguro
  if (/\bsem seguro\b/.test(t)) f.push({ rotulo: "sem seguro", ok: (c) => !c.temSeguroVida, novo: true });
  else if (/\b(com|tem|tenham|tem o) seguro\b/.test(t)) f.push({ rotulo: "com seguro", ok: (c) => !!c.temSeguroVida, novo: true });
  // planos (precisa do banco)
  const db = (await getDb())!;
  const querPlano = /\b(com|tem|tenham|tenha|sem) (o )?plano\b(?! odonto)|\bplano (de saude )?(ouro|prata|s750)\b|\b(ouro|prata) (qc|qp)\b|\bs750\b/.test(t);
  const querOdonto = /\b(com|tem|tenham|tenha|sem) (o )?(plano )?odonto\w*\b|\bodonto\w* (master|integral)\b|\b(plano )?master\b/.test(t);
  if (querPlano) {
    const ben = (await db.select().from(planoSaude).where(eq(planoSaude.ativo, true))).filter((b) => b.tipo === "T");
    const codPedido = Object.keys(COD).find((k) => t.includes(k)) ?? (/\bouro\b/.test(t) ? "ouro" : /\bprata\b/.test(t) ? "prata" : null);
    const planoDe = (c: Colab) => ben.find((b) => b.colaboradorId === c.id || (dig(c.cpf).length === 11 && dig(b.cpf) === dig(c.cpf)) || normalizar(b.nome.replace(/\d+/g, " ")) === normalizar(c.nome));
    if (/\bsem plano\b/.test(t)) f.push({ rotulo: "sem plano de saúde", ok: (c) => !planoDe(c), novo: true });
    else if (codPedido) {
      const codes = codPedido === "ouro" ? ["967077", "967078"] : codPedido === "prata" ? ["967067", "967068"] : [COD[codPedido]];
      f.push({ rotulo: `plano ${codPedido === "ouro" ? "Ouro" : codPedido === "prata" ? "Prata" : NOME_COD[COD[codPedido]]}`, ok: (c) => codes.includes(planoDe(c)?.plano ?? ""), novo: true });
    } else f.push({ rotulo: "com plano de saúde", ok: (c) => !!planoDe(c), novo: true });
  }
  if (querOdonto) {
    const ben = (await db.select().from(planoOdontologico).where(eq(planoOdontologico.ativo, true))).filter((b) => b.tipo === "T");
    const deC = (c: Colab) => ben.find((b) => b.colaboradorId === c.id || (dig(c.cpf).length === 11 && dig(b.cpf) === dig(c.cpf)) || normalizar(b.nome) === normalizar(c.nome));
    if (/\bsem odonto\w*\b/.test(t)) f.push({ rotulo: "sem odonto", ok: (c) => !deC(c), novo: true });
    else if (/\bmaster\b/.test(t)) f.push({ rotulo: "odonto Master", ok: (c) => deC(c)?.plano === "Master", novo: true });
    else if (/\bintegral\b/.test(t)) f.push({ rotulo: "odonto Integral DOC", ok: (c) => deC(c)?.plano === "Integral DOC", novo: true });
    else f.push({ rotulo: "com odonto", ok: (c) => !!deC(c), novo: true });
  }
  const desl = /\b(desligad\w*|inativ\w*|demitid\w*)\b/.test(t);
  const contagem = /\bquant(os|as)\b/.test(t);
  if (f.length < 2 && !f.some((x) => x.novo) && !(contagem && f.length)) return null; // deixa as consultas simples com as respostas que já existem
  const base = cs.filter((c) => (desl ? c.status !== "ativo" : c.status === "ativo"));
  const l = base.filter((c) => f.every((x) => x.ok(c))).sort((a, b) => String(a.empresa).localeCompare(String(b.empresa)) || a.nome.localeCompare(b.nome));
  const linhas = l.map((c) => [nomeBonito(c.nome), c.empresa ?? "", c.setor ?? "", c.cargo ?? "", br(c.admissao), String(idade(iso(c.dataNascimento)) ?? "—")]);
  const filtros = [desl ? "desligados" : "ativos", ...f.map((x) => x.rotulo)].join(" · ");
  const r: R6 = { titulo: `${l.length} colaborador(es)`, texto: `Filtros: ${filtros}.`, tabela: l.length ? { colunas: ["Nome", "Empresa", "Setor", "Cargo", "Admissão", "Idade"], linhas: linhas.slice(0, 200) } : undefined };
  if (/\b(relatorio|baix\w*|excel|planilha)\b/.test(t) && l.length) r.planilha = { arquivo: `Consulta_${hoje()}.xlsx`, titulo: `Consulta: ${filtros}`.slice(0, 120), colunas: ["Nome", "Empresa", "Setor", "Cargo", "Admissão", "Idade"], linhas };
  return r;
}

// ── Comparação entre meses ──
function mesesDoTexto(t: string): { mes: number; ano: number }[] {
  const h = new Date();
  return Array.from(t.matchAll(/\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+(?:de\s+)?(20\d{2}))?\b|\b(\d{1,2})\/(20\d{2})\b/g)).map((m) => {
    const mes = m[1] ? MESES.indexOf(m[1]) + 1 : Number(m[3]);
    const ano = Number(m[2] ?? m[4] ?? (mes <= h.getMonth() + 2 ? h.getFullYear() : h.getFullYear() - 1));
    return { mes, ano };
  });
}
export async function compararMeses(t: string, cs: Colab[]): Promise<R6 | null> {
  if (!/\b(compar\w*|diferenca entre|versus|x)\b/.test(t)) return null;
  const ms = mesesDoTexto(t);
  if (ms.length < 2) return /\bcompar\w*\b/.test(t) ? { texto: "Quais meses? Ex.: \"comparar outubro com novembro\"." } : null;
  const [a, b] = ms;
  const db = (await getDb())!;
  async function dados({ mes, ano }: { mes: number; ano: number }) {
    const ini = `${ano}-${String(mes).padStart(2, "0")}-01`, fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
    const adm = cs.filter((c) => { const d = iso(c.admissao); return d && d >= ini && d <= fim; }).length;
    const des = cs.filter((c) => { const d = iso(c.dataDemissao); return d && d >= ini && d <= fim; }).length;
    const ativos = cs.filter((c) => { const d = iso(c.admissao); const s = iso(c.dataDemissao); return d && d <= fim && (!s ? c.status === "ativo" : s > fim); }).length;
    const fer = (await db.select({ id: historicoFerias.id }).from(historicoFerias).where(and(gte(historicoFerias.dataSaida, ini as any), lte(historicoFerias.dataSaida, fim as any)))).length;
    const ate = (await db.select({ id: atestados.id, dias: atestados.diasAfastamento }).from(atestados).where(and(gte(atestados.dataInicio, ini as any), lte(atestados.dataInicio, fim as any))));
    let vr = 0, vt = 0;
    try { const p = await getPlanilhaVRVT(ano, mes); vr = p.setores.reduce((s, x) => s + Number(x.totalGeralVR ?? 0), 0); vt = p.setores.reduce((s, x) => s + Number(x.totalGeralVT ?? 0), 0); } catch { /* sem planilha */ }
    return { adm, des, ativos, fer, ate: ate.length, diasAte: ate.reduce((s, x) => s + Number(x.dias ?? 0), 0), vr, vt };
  }
  const [da, db2] = await Promise.all([dados(a), dados(b)]);
  const nome = (x: { mes: number; ano: number }) => `${MESES_BR[x.mes - 1]}/${x.ano}`;
  const lin = (rot: string, x: number, y: number, dinheiro = false) => [rot, dinheiro ? reais(x) : String(x), dinheiro ? reais(y) : String(y), `${y - x >= 0 ? "+" : ""}${dinheiro ? reais(Math.round((y - x) * 100) / 100) : y - x}`];
  return {
    titulo: `Comparação: ${nome(a)} × ${nome(b)}`, texto: "Dados atuais do sistema (VR/VT pela Planilha de cada mês).",
    tabela: { colunas: ["Indicador", nome(a), nome(b), "Diferença"], linhas: [
      lin("Ativos no fim do mês", da.ativos, db2.ativos), lin("Admissões", da.adm, db2.adm), lin("Desligamentos", da.des, db2.des),
      lin("Saídas de férias", da.fer, db2.fer), lin("Atestados", da.ate, db2.ate), lin("Dias de atestado", da.diasAte, db2.diasAte),
      lin("VR (Planilha)", da.vr, db2.vr, true), lin("VT (Planilha)", da.vt, db2.vt, true),
    ] },
  };
}

// ── Histórico e desfazer ──
const AVISO_TABELA = "O histórico e o \"desfazer\" precisam de uma tabela nova no banco (juliaHistorico), e o sistema não tem permissão para criá-la sozinho. Peça ao Juaci para rodar o arquivo migrations/20261130_julia_historico.sql (é só adicionar a tabela, não mexe em nada existente). Depois disso, toda alteração feita pela Júlia passa a poder ser desfeita.";
export async function historicoEDesfazer(t: string): Promise<R6 | null> {
  try { return await historicoEDesfazerInterno(t); }
  catch (e) { if (e instanceof Error && e.message === "TABELA_HISTORICO_AUSENTE") return { titulo: "Histórico ainda não ativado", texto: AVISO_TABELA }; throw e; }
}
async function historicoEDesfazerInterno(t: string): Promise<R6 | null> {
  const quando = (s: string) => { const d = new Date(s); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  if (/\b(desfaz\w*|desfac\w*|reverter|reverta|voltar atras|volta atras|undo)\b/.test(t)) {
    const l = await ultimos(10);
    const alvo = l.find((r) => !r.desfeito);
    if (!alvo) return { texto: "Não há alteração para desfazer." };
    return {
      titulo: "Desfazer a última alteração", texto: "Volta tudo como estava antes dela (o que ela criou é apagado). Só a mais recente pode ser desfeita; repita para voltar mais. Nada foi alterado ainda.",
      acao: { tipo: "desfazer" as any, titulo: "Desfazer", colunas: ["Quando", "Quem", "Alteração"], itens: [{ id: alvo.id, nome: alvo.descricao, cols: [quando(alvo.criadoEm), alvo.usuario ?? "—", alvo.descricao], dados: {} }] },
    };
  }
  if (/^historico$|\bhistorico (da julia|de alteracoes|das alteracoes|de mudancas)\b|\bultimas alteracoes\b|\bo que voce (alterou|mudou|fez|gravou)\b/.test(t)) {
    const l = await ultimos(15);
    return { titulo: "Últimas alterações feitas pela Júlia", texto: l.length ? `${l.length} registro(s):` : "Ainda não há alterações registradas.", tabela: l.length ? { colunas: ["Quando", "Quem", "Alteração", "Situação"], linhas: l.map((r) => [quando(r.criadoEm), r.usuario ?? "—", r.descricao, r.desfeito ? "Desfeita" : "Feita"]) } : undefined, sugestoes: l.some((r) => !r.desfeito) ? ["Desfazer a última alteração"] : undefined };
  }
  return null;
}

export async function tentarBloco6(texto: string, cs: Colab[]): Promise<R6 | null> {
  const { normCmd } = await import("./juliaComandos");
  const t = normCmd(texto).replace(/[,.;:!?]/g, " ").replace(/\s+/g, " ").trim();
  return (await historicoEDesfazer(t)) ?? (await compararMeses(t, cs)) ?? (await perguntaCombinada(t, cs));
}
