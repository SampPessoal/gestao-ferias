// Ações em lote do painel Auxílios & Bônus: incluir várias pessoas no auxílio notebook,
// mudar valor/data/status de vários registros e tirar várias pessoas do auxílio (lança "excluir").
import { inArray, sql } from "drizzle-orm";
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
/** Guarda no Histórico de alterações o "antes" (para dar para desfazer). */
async function comHistorico<T>(ctx: unknown, detalhe: string, escopo: { nome: string; col?: "id" | "colaboradorId"; ids?: number[] }[], nomes: { id: number; nome: string }[], fazer: () => Promise<T>): Promise<T> {
  const H = await import("./juliaHistorico");
  const fotos = await H.fotografar(escopo as any).catch(() => null);
  const r = await fazer();
  if (fotos) await H.registrar("loteAuxilios", nomes, fotos, (ctx as Ctx).systemUser?.nome ?? null, detalhe);
  return r;
}
const TABELA_DA_ABA = { notebook: "movimentacaoAuxilioNotebook", creche: "movimentacaoAuxilioCreche", bonus: "movimentacaoBonusIndicacao" } as const;
async function nomesDosRegistros(aba: keyof typeof TABELA_DA_ABA, ids: number[]) {
  const db = await banco();
  if (aba === "bonus") return (await db.select({ id: movimentacaoBonusIndicacao.id, a: movimentacaoBonusIndicacao.nomeIndicador, b: movimentacaoBonusIndicacao.nomeIndicado }).from(movimentacaoBonusIndicacao).where(inArray(movimentacaoBonusIndicacao.id, ids))).map((r) => ({ id: r.id, nome: `${r.a ?? ""} → ${r.b ?? ""}` }));
  const t = aba === "notebook" ? movimentacaoAuxilioNotebook : movimentacaoAuxilioCreche;
  return (await db.select({ id: t.id, nome: t.nomeColaborador }).from(t).where(inArray(t.id, ids))).map((r) => ({ id: r.id, nome: r.nome ?? "" }));
}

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

let tabelaOcultoOk = false;
async function garantirTabelaOculto(): Promise<void> {
  if (tabelaOcultoOk) return;
  const db = await banco();
  const [r] = (await db.execute(sql`SELECT to_regclass('public."auxilioOculto"') IS NOT NULL AS existe`)) as unknown as { existe: boolean }[];
  if (r?.existe) { tabelaOcultoOk = true; return; }
  await db.execute(sql`CREATE TABLE IF NOT EXISTS "auxilioOculto" (
    "aba" varchar(20) NOT NULL, "registroId" integer NOT NULL, "ocultadoEm" timestamptz NOT NULL DEFAULT now(), "ocultadoPor" varchar(200),
    PRIMARY KEY ("aba", "registroId"))`);
  tabelaOcultoOk = true;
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
      await comHistorico(ctx, `incluir no notebook, R$ ${input.valor.toFixed(2).replace(".", ",")}`, [{ nome: "movimentacaoAuxilioNotebook", col: "colaboradorId", ids: input.pessoas.map((p) => p.id) }], input.pessoas, () =>
        db.insert(movimentacaoAuxilioNotebook).values(input.pessoas.map((p) => ({
          colaboradorId: p.id, nomeColaborador: p.nome, empresa: empresaDoEnum(p.empresa)!, tipo: "incluir" as const,
          dataInicio: input.dataInicio as any, valor: input.valor.toFixed(2), observacao: input.observacao, ...quem,
        }))));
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
      const det = [input.valor !== undefined ? `valor R$ ${input.valor.toFixed(2).replace(".", ",")}` : "", input.dataInicio ? `início ${input.dataInicio.split("-").reverse().join("/")}` : "", input.status ? `situação ${input.status}` : ""].filter(Boolean).join(", ");
      return comHistorico(ctx, `${input.aba}: ${det}`, [{ nome: TABELA_DA_ABA[input.aba], col: "id", ids }], await nomesDosRegistros(input.aba, ids), async () => {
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
      });
    }),

  /** Tira várias pessoas do auxílio: lança um "excluir" para cada (o histórico fica guardado). */
  remover: protectedProcedure
    .input(z.object({ aba: z.enum(["notebook", "creche"]), ids: IDS, data: DATA, observacao: z.string().max(500).optional() }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const db = await banco();
      const quem = autor(ctx);
      const ids = Array.from(new Set(input.ids));
      const tab = input.aba === "notebook" ? movimentacaoAuxilioNotebook : movimentacaoAuxilioCreche;
      const donos = await db.select({ c: tab.colaboradorId, nome: tab.nomeColaborador }).from(tab).where(inArray(tab.id, ids));
      return comHistorico(ctx, `tirar do ${input.aba}`, [{ nome: TABELA_DA_ABA[input.aba], col: "colaboradorId", ids: donos.map((d) => d.c) }], donos.map((d) => ({ id: d.c, nome: d.nome ?? "" })), async () => {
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
      });
    }),

  /** "Apagar" do painel: só esconde da lista do painel. A Movimentação do Mês continua com todos os lançamentos.
   *  Notebook/creche: esconde todos os lançamentos atuais daquela pessoa (e daquele filho), para não voltar por um lançamento antigo;
   *  se ela for incluída de novo depois, o lançamento novo aparece normalmente. Bônus: só o registro escolhido. */
  apagar: protectedProcedure
    .input(z.object({ aba: z.enum(["notebook", "creche", "bonus"]), ids: IDS }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const db = await banco();
      try { await garantirTabelaOculto(); } catch (e) {
        const motivo = e instanceof Error ? (e as Error & { cause?: { message?: string } }).cause?.message ?? e.message : String(e);
        console.error("[auxilioOculto] não consegui criar a tabela:", motivo);
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Falta criar a tabela "auxilioOculto" no banco: rode a migração 20261203_auxilio_oculto.sql. (Banco: ${motivo.slice(0, 160)})` });
      }
      const ids = Array.from(new Set(input.ids));
      let esconder: number[] = ids;
      let pessoas = ids.length;
      if (input.aba === "notebook") {
        const regs = await db.select({ c: movimentacaoAuxilioNotebook.colaboradorId }).from(movimentacaoAuxilioNotebook).where(inArray(movimentacaoAuxilioNotebook.id, ids));
        const colabs = Array.from(new Set(regs.map((r) => r.c)));
        pessoas = colabs.length;
        esconder = colabs.length ? (await db.select({ id: movimentacaoAuxilioNotebook.id }).from(movimentacaoAuxilioNotebook).where(inArray(movimentacaoAuxilioNotebook.colaboradorId, colabs))).map((r) => r.id) : [];
      } else if (input.aba === "creche") {
        const regs = await db.select({ c: movimentacaoAuxilioCreche.colaboradorId, f: movimentacaoAuxilioCreche.nomeFilho }).from(movimentacaoAuxilioCreche).where(inArray(movimentacaoAuxilioCreche.id, ids));
        const chaves = new Set(regs.map((r) => `${r.c}__${r.f}`));
        pessoas = chaves.size;
        const colabs = Array.from(new Set(regs.map((r) => r.c)));
        esconder = colabs.length ? (await db.select({ id: movimentacaoAuxilioCreche.id, c: movimentacaoAuxilioCreche.colaboradorId, f: movimentacaoAuxilioCreche.nomeFilho })
          .from(movimentacaoAuxilioCreche).where(inArray(movimentacaoAuxilioCreche.colaboradorId, colabs))).filter((r) => chaves.has(`${r.c}__${r.f}`)).map((r) => r.id) : [];
      } else {
        pessoas = (await db.select({ id: movimentacaoBonusIndicacao.id }).from(movimentacaoBonusIndicacao).where(inArray(movimentacaoBonusIndicacao.id, ids))).length;
      }
      const quem = (ctx as Ctx).systemUser?.nome ?? (ctx as Ctx).user?.name ?? null;
      for (const id of esconder) {
        await db.execute(sql`INSERT INTO "auxilioOculto" ("aba", "registroId", "ocultadoPor") VALUES (${input.aba}, ${id}, ${quem}) ON CONFLICT DO NOTHING`);
      }
      return { apagados: pessoas };
    }),
});
