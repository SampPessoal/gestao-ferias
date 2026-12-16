// Painel de custos: quanto cada empresa gasta por mês em VR, VT, planos, seguro e auxílios.
// VR/VT vem da Planilha VR/VT do mês (com comparação com o mês anterior); planos, seguro e auxílios
// são o cadastro atual (o sistema não guarda o histórico mensal desses valores).
import { and, eq, gte, lte } from "drizzle-orm";
import { z } from "zod/v4";
import { colaboradores, empresas, movimentacaoBonusIndicacao, planoOdontologico, planoSaude } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getAuxilioCrecheAtivos, getAuxilioNotebookAtivos, getDb, getPlanilhaVRVT, getResumoSeguroPorEmpresa } from "./db";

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
  const p = await getPlanilhaVRVT(ano, mes);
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

const MES = z.object({ ano: z.number().int().min(2020).max(2100), mes: z.number().int().min(1).max(12) });
export const custosRouter = router({
  fixos: protectedProcedure.query(() => fixos()),
  vrvt: protectedProcedure.input(MES).query(async ({ input }) => {
    const ant = input.mes === 1 ? { ano: input.ano - 1, mes: 12 } : { ano: input.ano, mes: input.mes - 1 };
    const [atual, anterior] = await Promise.all([vrvt(input.ano, input.mes), vrvt(ant.ano, ant.mes)]);
    return { atual, anterior };
  }),
  bonus: protectedProcedure.input(MES).query(({ input }) => bonusPagos(input.ano, input.mes)),
});
