// Painel de custos: quanto cada empresa gasta por mês em VR, VT, planos, seguro e auxílios.
// VR/VT vem da Planilha VR/VT do mês (com comparação com o mês anterior); planos, seguro e auxílios
// são o cadastro atual (o sistema não guarda o histórico mensal desses valores).
import { and, eq, gte, lte } from "drizzle-orm";
import { z } from "zod/v4";
import { colaboradores, empresas, movimentacaoBonusIndicacao, planoOdontologico, planoSaude, setores } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getAuxilioCrecheAtivos, getAuxilioNotebookAtivos, getDb, getResumoSeguroPorEmpresa } from "./db";

export const EMPRESAS = ["FREIRE", "JOANES", "SOLAR", "SUDOESTE"] as const;
export type Empresa = (typeof EMPRESAS)[number];
export const empresaDe = (nome: string | null | undefined): Empresa | "OUTRA" => {
  const n = (nome ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  return EMPRESAS.find((e) => n.includes(e)) ?? "OUTRA";
};
const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => { const n = Number(String(v ?? "").replace(",", ".")); return isFinite(n) ? n : 0; };
export type PorEmpresa = Record<string, number>;
export function somarPor<T>(lista: T[], empresa: (x: T) => string | null | undefined, valor: (x: T) => number): PorEmpresa {
  const m: PorEmpresa = {};
  for (const x of lista) { const e = empresaDe(empresa(x)); m[e] = r2((m[e] ?? 0) + valor(x)); }
  return m;
}

export async function fixos() {
  const db = (await getDb())!;
  const [saude, odonto, seguro, nb, cr, folha] = await Promise.all([
    db.select({ empresa: planoSaude.empresa, v: planoSaude.mensalidade }).from(planoSaude).where(eq(planoSaude.ativo, true)),
    db.select({ empresa: planoOdontologico.empresa, v: planoOdontologico.valor }).from(planoOdontologico).where(eq(planoOdontologico.ativo, true)).catch(() => []),
    getResumoSeguroPorEmpresa(),
    getAuxilioNotebookAtivos({}),
    getAuxilioCrecheAtivos({}),
    db.select({ empresa: empresas.nome, veic: colaboradores.auxilioVeiculoFolha, cel: colaboradores.auxilioCelularFolha })
      .from(colaboradores).leftJoin(empresas, eq(colaboradores.empresaId, empresas.id)).where(eq(colaboradores.status, "ativo")),
  ]);
  return {
    planoSaude: somarPor(saude, (x) => x.empresa, (x) => num(x.v)),
    odonto: somarPor(odonto as { empresa: string; v: unknown }[], (x) => x.empresa, (x) => num(x.v)),
    seguro: somarPor(seguro, (x) => x.empresaNome, (x) => x.totalMensal),
    notebook: somarPor(nb as any[], (x) => x.empresa, (x) => num(x.valor)),
    creche: somarPor(cr as any[], (x) => x.empresa, (x) => num(x.valorAtual ?? x.valor)),
    auxVeiculoFolha: somarPor(folha, (x) => x.empresa, (x) => num(x.veic)),
    auxCelularFolha: somarPor(folha, (x) => x.empresa, (x) => num(x.cel)),
  };
}

export async function vrvt(ano: number, mes: number) {
  const p = await (await import("./custosExplicacao")).planilhaCache(ano, mes);
  return {
    vr: somarPor(p.setores, (s) => s.empresaNome, (s) => s.totalVrQ1 + s.totalVrQ2),
    vt: somarPor(p.setores, (s) => s.empresaNome, (s) => s.totalVtQ1 + s.totalVtQ2),
    auxVeiculoCaju: somarPor(p.setores, (s) => s.empresaNome, (s) => (s as any).totalAuxilioVeiculo ?? 0),
  };
}

export async function bonusPagos(ano: number, mes: number) {
  const db = (await getDb())!;
  const ini = `${ano}-${String(mes).padStart(2, "0")}-01`;
  const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  const l = await db.select({ empresa: movimentacaoBonusIndicacao.empresa, v: movimentacaoBonusIndicacao.valorBonus }).from(movimentacaoBonusIndicacao)
    .where(and(eq(movimentacaoBonusIndicacao.status, "pago"), gte(movimentacaoBonusIndicacao.dataPagamentoEfetivo, ini as any), lte(movimentacaoBonusIndicacao.dataPagamentoEfetivo, fim as any)));
  return somarPor(l, (x) => x.empresa, (x) => num(x.v));
}

// ─── Custos por setor (e Live / Fábrica) ─────────────────────────────────────
export const CHAVES_CUSTO = ["vr", "vt", "auxCaju", "saude", "odonto", "seguro", "notebook", "creche", "veicFolha", "celFolha", "bonus"] as const;
export type ChaveCusto = (typeof CHAVES_CUSTO)[number];
export type LinhaSetor = { empresa: string; setor: string; tipo: "Live" | "Fábrica" | "Sem setor"; valores: Partial<Record<ChaveCusto, number>> };
export const SEM_SETOR = "Sem setor (fora do cadastro)";
export const tipoDoSetor = (setor: string): LinhaSetor["tipo"] => (setor === SEM_SETOR ? "Sem setor" : /\blive\b/i.test(setor) ? "Live" : "Fábrica");

const semAcento = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();
const soDig = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");
const PART = new Set(["DE", "DA", "DO", "DOS", "DAS", "E"]);
const palavras = (s: string) => semAcento(s).split(" ").filter((w) => w.length > 1 && !PART.has(w));

type Pessoa = { id: number; nome: string; cpf: string | null; setor: string | null; _n?: string; _cpf?: string; _pal?: string[] };
/** Prepara nomes/CPFs uma vez só (a busca roda para cada linha das faturas). */
export function prepararPessoas<T extends Pessoa>(lista: T[]): T[] {
  for (const p of lista) { p._n = semAcento(p.nome); p._cpf = soDig(p.cpf); p._pal = palavras(p.nome); }
  return lista;
}
/** Acha o colaborador de uma linha da fatura: vínculo, CPF ou nome (a fatura corta o nome). */
export function acharPessoa(linha: { colaboradorId?: number | null; cpf?: string | null; nome: string }, pessoas: Pessoa[], porId: Map<number, Pessoa>): Pessoa | null {
  if (linha.colaboradorId && porId.has(linha.colaboradorId)) return porId.get(linha.colaboradorId)!;
  if (pessoas.length && pessoas[0]._n === undefined) prepararPessoas(pessoas);
  const cpf = soDig(linha.cpf);
  if (cpf.length === 11) { const p = pessoas.find((x) => x._cpf === cpf); if (p) return p; }
  const n = semAcento(linha.nome);
  if (!n) return null;
  const exato = pessoas.filter((x) => x._n === n);
  if (exato.length === 1) return exato[0];
  const comeca = pessoas.filter((x) => x._n!.startsWith(n));
  if (comeca.length === 1) return comeca[0];
  const pl = palavras(linha.nome);
  if (pl.length < 2) return null;
  const parecidos = pessoas.filter((x) => { const px = x._pal!; if (px[0] !== pl[0]) return false; const set = new Set(px); return pl.filter((w) => set.has(w)).length >= Math.min(3, pl.length); });
  return parecidos.length === 1 ? parecidos[0] : null;
}

// Guarda o resultado por 1 minuto (a tela e a troca de visão pedem várias vezes seguidas)
const cacheSetor = new Map<string, { em: number; p: Promise<LinhaSetor[]> }>();
export function custosPorSetorCache(ano: number, mes: number): Promise<LinhaSetor[]> {
  const k = `${ano}-${mes}`;
  const c = cacheSetor.get(k);
  if (c && Date.now() - c.em < 120_000) return c.p;
  const p = custosPorSetor(ano, mes);
  cacheSetor.set(k, { em: Date.now(), p });
  p.catch(() => cacheSetor.delete(k));
  return p;
}

export async function custosPorSetor(ano: number, mes: number): Promise<LinhaSetor[]> {
  const db = (await getDb())!;
  const { planilhaCache } = await import("./custosExplicacao");
  const [planilha, saude, odonto, todos, nb, cr, bonusRows] = await Promise.all([
    planilhaCache(ano, mes),
    db.select({ empresa: planoSaude.empresa, v: planoSaude.mensalidade, colaboradorId: planoSaude.colaboradorId, cpf: planoSaude.cpf, nome: planoSaude.nome, tipo: planoSaude.tipo, numero: planoSaude.numeroBeneficiario, titular: planoSaude.titularNumeroBeneficiario })
      .from(planoSaude).where(eq(planoSaude.ativo, true)),
    db.select({ empresa: planoOdontologico.empresa, v: planoOdontologico.valor, colaboradorId: planoOdontologico.colaboradorId, cpf: planoOdontologico.cpf, nome: planoOdontologico.nome, tipo: planoOdontologico.tipo, numero: planoOdontologico.numeroOdontoprev, titular: planoOdontologico.titularNumeroOdontoprev })
      .from(planoOdontologico).where(eq(planoOdontologico.ativo, true)).catch(() => []),
    db.select({ id: colaboradores.id, nome: colaboradores.nome, cpf: colaboradores.cpf, status: colaboradores.status, empresa: empresas.nome, setor: setores.nome,
      temSeguro: colaboradores.temSeguroVida, seguro: colaboradores.valorSeguroVida, veic: colaboradores.auxilioVeiculoFolha, cel: colaboradores.auxilioCelularFolha })
      .from(colaboradores).leftJoin(empresas, eq(colaboradores.empresaId, empresas.id)).leftJoin(setores, eq(colaboradores.setorId, setores.id)),
    getAuxilioNotebookAtivos({}),
    getAuxilioCrecheAtivos({}),
    (async () => {
      const ini = `${ano}-${String(mes).padStart(2, "0")}-01`;
      const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
      return db.select({ empresa: movimentacaoBonusIndicacao.empresa, v: movimentacaoBonusIndicacao.valorBonus, indicadorId: movimentacaoBonusIndicacao.indicadorId }).from(movimentacaoBonusIndicacao)
        .where(and(eq(movimentacaoBonusIndicacao.status, "pago"), gte(movimentacaoBonusIndicacao.dataPagamentoEfetivo, ini as any), lte(movimentacaoBonusIndicacao.dataPagamentoEfetivo, fim as any)));
    })(),
  ]);

  const mapa = new Map<string, LinhaSetor>();
  const somar = (empresaNome: string | null | undefined, setor: string | null | undefined, chave: ChaveCusto, valor: number) => {
    if (!valor) return;
    const e = empresaDe(empresaNome);
    const st = (setor ?? "").trim() || SEM_SETOR;
    const k = `${e}|${st}`;
    let l = mapa.get(k);
    if (!l) { l = { empresa: e, setor: st, tipo: tipoDoSetor(st), valores: {} }; mapa.set(k, l); }
    l.valores[chave] = r2((l.valores[chave] ?? 0) + valor);
  };

  // VR / VT / auxílio veículo do Caju: setores da Planilha VR/VT
  for (const s of planilha.setores) {
    somar(s.empresaNome, s.setorNome, "vr", s.totalVrQ1 + s.totalVrQ2);
    somar(s.empresaNome, s.setorNome, "vt", s.totalVtQ1 + s.totalVtQ2);
    somar(s.empresaNome, s.setorNome, "auxCaju", (s as any).totalAuxilioVeiculo ?? 0);
  }

  const pessoas: Pessoa[] = todos.map((c) => ({ id: c.id, nome: c.nome, cpf: c.cpf, setor: c.setor }));
  const ativoIds = new Set(todos.filter((c) => c.status === "ativo").map((c) => c.id));
  const ativosPrimeiro = prepararPessoas([...pessoas].sort((a, b) => (ativoIds.has(a.id) ? 0 : 1) - (ativoIds.has(b.id) ? 0 : 1)));
  const porId = new Map(pessoas.map((p) => [p.id, p]));

  // Planos: titular pelo cadastro; dependente vai para o setor do titular
  const porPlano = (rows: { empresa: string; v: unknown; colaboradorId: number | null; cpf: string | null; nome: string; tipo: string; numero: string; titular: string | null }[], chave: ChaveCusto) => {
    const setorDoTitular = new Map<string, string | null>();
    for (const r of rows) if (r.tipo === "T") setorDoTitular.set(r.numero, acharPessoa(r, ativosPrimeiro, porId)?.setor ?? null);
    for (const r of rows) {
      const setor = r.tipo === "T" ? setorDoTitular.get(r.numero) : (r.titular ? setorDoTitular.get(r.titular) : null) ?? acharPessoa(r, ativosPrimeiro, porId)?.setor ?? null;
      somar(r.empresa, setor, chave, num(r.v));
    }
  };
  porPlano(saude as any, "saude");
  porPlano(odonto as any, "odonto");

  const ativos = todos.filter((c) => c.status === "ativo");
  const setorDe = (id: number) => porId.get(id)?.setor ?? null;
  for (const c of ativos) {
    if (c.temSeguro) somar(c.empresa, c.setor, "seguro", num(c.seguro));
    somar(c.empresa, c.setor, "veicFolha", num(c.veic));
    somar(c.empresa, c.setor, "celFolha", num(c.cel));
  }
  for (const x of nb as any[]) somar(x.empresa, setorDe(x.colaboradorId), "notebook", num(x.valor));
  for (const x of cr as any[]) somar(x.empresa, setorDe(x.colaboradorId), "creche", num(x.valorAtual ?? x.valor));
  for (const b of bonusRows) somar(b.empresa, setorDe(b.indicadorId), "bonus", num(b.v));

  return Array.from(mapa.values()).sort((a, b) => a.empresa.localeCompare(b.empresa) || (a.tipo === b.tipo ? a.setor.localeCompare(b.setor, "pt-BR") : ["Live", "Fábrica", "Sem setor"].indexOf(a.tipo) - ["Live", "Fábrica", "Sem setor"].indexOf(b.tipo)));
}

const MES = z.object({ ano: z.number().int().min(2020).max(2100), mes: z.number().int().min(1).max(12) });
export const custosRouter = router({
  fixos: protectedProcedure.query(() => fixos()),
  vrvt: protectedProcedure.input(MES).query(async ({ input }) => {
    const ant = input.mes === 1 ? { ano: input.ano - 1, mes: 12 } : { ano: input.ano, mes: input.mes - 1 };
    const [atual, anterior] = await Promise.all([vrvt(input.ano, input.mes), vrvt(ant.ano, ant.mes)]);
    return { atual, anterior };
  }),
  bonus: protectedProcedure.input(MES).query(({ input }) => bonusPagos(input.ano, input.mes)),
  porSetor: protectedProcedure.input(MES).query(({ input }) => custosPorSetorCache(input.ano, input.mes)),
  /** Por que o VR/VT mudou em relação ao mês anterior (por empresa, Live/Fábrica e setor) */
  explicar: protectedProcedure.input(MES).query(async ({ input }) => (await import("./custosExplicacao")).explicarVRVT(input.ano, input.mes)),
});
