// Ações em lote do painel Auxílios & Bônus: incluir várias pessoas no auxílio notebook,
// mudar valor/data/status de vários registros e tirar várias pessoas do auxílio (lança "excluir").
import { and, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { movimentacaoAuxilioNotebook, movimentacaoAuxilioCreche, movimentacaoBonusIndicacao } from "../drizzle/schema";

type Ctx = { systemUser?: { id?: number; nome?: string; role?: string } | null; user?: { id?: number; name?: string; role?: string } | null };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores podem fazer isso." });
}
const autor = (ctx: unknown) => {
  const c = ctx as Ctx;
  return { createdByUserId: c.systemUser?.id ?? c.user?.id, createdByNome: c.systemUser?.nome ?? c.user?.name ?? undefined };
};
async function banco() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
  return db;
}

const EMPRESAS = ["FREIRE", "JOANES", "SUDOESTE", "SOLAR"] as const;
/** "Sudoeste Serviços" → "SUDOESTE"; null se não for uma das 4 empresas. */
export function empresaDoEnum(nome: string | null | undefined): (typeof EMPRESAS)[number] | null {
  const n = (nome ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  return EMPRESAS.find((e) => n.includes(e)) ?? null;
}

const DATA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const IDS = z.array(z.number().int().positive()).min(1).max(1000);

export const auxiliosLoteRouter = router({
  /** Inclui várias pessoas no auxílio notebook de uma vez (um lançamento "incluir" para cada). */
  incluirNotebook: protectedProcedure
    .input(z.object({
      pessoas: z.array(z.object({ id: z.number().int().positive(), nome: z.string().max(200), empresa: z.string().max(60) })).min(1).max(500),
      dataInicio: DATA,
      valor: z.number().min(0).max(100000),
      observacao: z.string().max(500).optional(),
    }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const db = await banco();
      const semEmpresa = input.pessoas.filter((p) => !empresaDoEnum(p.empresa)).map((p) => p.nome);
      if (semEmpresa.length) throw new TRPCError({ code: "BAD_REQUEST", message: `Empresa não reconhecida para: ${semEmpresa.join(", ")}` });
      const quem = autor(ctx);
      await db.insert(movimentacaoAuxilioNotebook).values(input.pessoas.map((p) => ({
        colaboradorId: p.id, nomeColaborador: p.nome, empresa: empresaDoEnum(p.empresa)!, tipo: "incluir" as const,
        dataInicio: input.dataInicio as any, valor: input.valor.toFixed(2), observacao: input.observacao, ...quem,
      })));
      return { incluidos: input.pessoas.length };
    }),

  /** Muda valor (e data de início no notebook / status no bônus) de vários registros. */
  editar: protectedProcedure
    .input(z.object({
      aba: z.enum(["notebook", "creche", "bonus"]),
      ids: IDS,
      valor: z.number().min(0).max(100000).optional(),
      dataInicio: DATA.optional(),
      status: z.enum(["pendente", "pago", "cancelado"]).optional(),
      dataPagamentoEfetivo: DATA.optional(),
    }).refine((v) => v.valor !== undefined || v.dataInicio !== undefined || v.status !== undefined, "Escolha o que alterar"))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const db = await banco();
      const ids = Array.from(new Set(input.ids));
      if (input.aba === "notebook") {
        const set: Record<string, unknown> = {};
        if (input.valor !== undefined) set.valor = input.valor.toFixed(2);
        if (input.dataInicio) set.dataInicio = input.dataInicio;
        if (!Object.keys(set).length) throw new TRPCError({ code: "BAD_REQUEST", message: "Nada para alterar." });
        const r = await db.update(movimentacaoAuxilioNotebook).set(set as any).where(inArray(movimentacaoAuxilioNotebook.id, ids)).returning({ id: movimentacaoAuxilioNotebook.id });
        return { atualizados: r.length };
      }
      if (input.aba === "creche") {
        if (input.valor === undefined) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o valor." });
        const r = await db.update(movimentacaoAuxilioCreche).set({ valor: input.valor.toFixed(2) }).where(inArray(movimentacaoAuxilioCreche.id, ids)).returning({ id: movimentacaoAuxilioCreche.id });
        return { atualizados: r.length };
      }
      const set: Record<string, unknown> = {};
      if (input.valor !== undefined) set.valorBonus = input.valor.toFixed(2);
      if (input.status) {
        set.status = input.status;
        set.dataPagamentoEfetivo = input.status === "pago" ? (input.dataPagamentoEfetivo ?? new Date().toISOString().slice(0, 10)) : null;
      }
      if (!Object.keys(set).length) throw new TRPCError({ code: "BAD_REQUEST", message: "Nada para alterar." });
      const r = await db.update(movimentacaoBonusIndicacao).set(set as any).where(inArray(movimentacaoBonusIndicacao.id, ids)).returning({ id: movimentacaoBonusIndicacao.id });
      return { atualizados: r.length };
    }),

  /** Tira várias pessoas do auxílio: lança um "excluir" para cada (o histórico fica guardado). */
  remover: protectedProcedure
    .input(z.object({ aba: z.enum(["notebook", "creche"]), ids: IDS, data: DATA, observacao: z.string().max(500).optional() }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const db = await banco();
      const quem = autor(ctx);
      const ids = Array.from(new Set(input.ids));
      if (input.aba === "notebook") {
        const regs = await db.select().from(movimentacaoAuxilioNotebook).where(inArray(movimentacaoAuxilioNotebook.id, ids));
        if (!regs.length) return { removidos: 0 };
        await db.insert(movimentacaoAuxilioNotebook).values(regs.map((r) => ({
          colaboradorId: r.colaboradorId, nomeColaborador: r.nomeColaborador, empresa: r.empresa, tipo: "excluir" as const,
          dataInicio: input.data as any, valor: r.valor, observacao: input.observacao, ...quem,
        })));
        return { removidos: regs.length };
      }
      const regs = await db.select().from(movimentacaoAuxilioCreche).where(inArray(movimentacaoAuxilioCreche.id, ids));
      if (!regs.length) return { removidos: 0 };
      const [ano, mes] = input.data.split("-").map(Number);
      await db.insert(movimentacaoAuxilioCreche).values(regs.map((r) => ({
        colaboradorId: r.colaboradorId, nomeColaborador: r.nomeColaborador, empresa: r.empresa, tipo: "excluir" as const,
        nomeFilho: r.nomeFilho, dataNascimentoFilho: r.dataNascimentoFilho, valor: r.valor, observacao: input.observacao,
        competenciaMes: mes, competenciaAno: ano, ...quem,
      })));
      return { removidos: regs.length };
    }),

  /** Apaga de vez: no notebook e na creche, todos os lançamentos daquela pessoa (e daquele filho) nesse auxílio,
   *  para ela não voltar à lista por um lançamento antigo; no bônus, só o registro escolhido. */
  apagar: protectedProcedure
    .input(z.object({ aba: z.enum(["notebook", "creche", "bonus"]), ids: IDS }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const db = await banco();
      const ids = Array.from(new Set(input.ids));
      if (input.aba === "bonus") {
        const r = await db.delete(movimentacaoBonusIndicacao).where(inArray(movimentacaoBonusIndicacao.id, ids)).returning({ id: movimentacaoBonusIndicacao.id });
        return { apagados: r.length };
      }
      if (input.aba === "notebook") {
        const regs = await db.select({ c: movimentacaoAuxilioNotebook.colaboradorId }).from(movimentacaoAuxilioNotebook).where(inArray(movimentacaoAuxilioNotebook.id, ids));
        const colabs = Array.from(new Set(regs.map((r) => r.c)));
        if (!colabs.length) return { apagados: 0 };
        await db.delete(movimentacaoAuxilioNotebook).where(inArray(movimentacaoAuxilioNotebook.colaboradorId, colabs));
        return { apagados: colabs.length };
      }
      const regs = await db.select({ c: movimentacaoAuxilioCreche.colaboradorId, f: movimentacaoAuxilioCreche.nomeFilho }).from(movimentacaoAuxilioCreche).where(inArray(movimentacaoAuxilioCreche.id, ids));
      let n = 0;
      for (const k of Array.from(new Map(regs.map((r) => [`${r.c}__${r.f}`, r])).values())) {
        await db.delete(movimentacaoAuxilioCreche).where(and(eq(movimentacaoAuxilioCreche.colaboradorId, k.c), eq(movimentacaoAuxilioCreche.nomeFilho, k.f)));
        n++;
      }
      return { apagados: n };
    }),
});
