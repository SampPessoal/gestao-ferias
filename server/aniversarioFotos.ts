import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";

// Fotos dos aniversariantes para o card de aniversário (uma por colaborador, já reduzida no navegador).

const ehAdmin = (ctx: unknown) => {
  const c = ctx as { systemUser?: { role?: string } | null; user?: { role?: string } | null };
  return (c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario")) === "admin";
};
const soAdmin = (ctx: unknown) => {
  if (!ehAdmin(ctx)) throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
};

let tabelaOk = false;
async function garantirTabela() {
  if (tabelaOk) return;
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
  const [r] = (await db.execute(sql`SELECT to_regclass('public."aniversarioFoto"') IS NOT NULL AS existe`)) as unknown as { existe: boolean }[];
  if (r?.existe) { tabelaOk = true; return; }
  try {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS "aniversarioFoto" (
      "colaboradorId" integer PRIMARY KEY, "foto" text NOT NULL, "atualizadoEm" timestamptz NOT NULL DEFAULT now(), "enviadoPor" varchar(200))`);
    tabelaOk = true;
  } catch (e) {
    // Mostra o motivo do banco (ex.: sem permissão para criar tabelas) para quem for rodar a migração
    const motivo = e instanceof Error ? (e as Error & { cause?: { message?: string } }).cause?.message ?? e.message : String(e);
    console.error("[aniversarioFoto] não consegui criar a tabela:", motivo);
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: `A tabela das fotos ainda não existe: rode a migração 20261202_aniversario_foto.sql. (Banco: ${motivo.slice(0, 160)})` });
  }
}

const FOTO = z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Foto inválida").max(1_500_000, "Foto grande demais");

/** Quem tem foto guardada (sem a imagem, para a lista ficar leve). */
export async function idsComFoto(ids?: number[]): Promise<Map<number, string>> {
  await garantirTabela();
  const db = (await getDb())!;
  const rows = (await db.execute(sql`SELECT "colaboradorId" AS id, "atualizadoEm" AS em FROM "aniversarioFoto"`)) as unknown as { id: number; em: string | Date }[];
  const m = new Map<number, string>();
  for (const r of rows) if (!ids || ids.includes(Number(r.id))) m.set(Number(r.id), new Date(r.em).toISOString());
  return m;
}

export async function fotoDe(id: number): Promise<string | null> {
  await garantirTabela();
  const db = (await getDb())!;
  const [r] = (await db.execute(sql`SELECT "foto" FROM "aniversarioFoto" WHERE "colaboradorId" = ${id}`)) as unknown as { foto: string }[];
  return r?.foto ?? null;
}

export const aniversarioFotosRouter = router({
  /** { colaboradorId: data ISO do envio } de quem já tem foto */
  listar: protectedProcedure.query(async () => Object.fromEntries(await idsComFoto())),

  obter: protectedProcedure
    .input(z.object({ colaboradorId: z.number().int().positive() }))
    .query(async ({ input }) => ({ foto: await fotoDe(input.colaboradorId) })),

  salvar: protectedProcedure
    // Exigir a versão nova do cliente: abas antigas não distinguem envio automático de manual.
    .input(z.object({ colaboradorId: z.number().int().positive(), foto: FOTO, origem: z.literal("envio-manual") }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      await garantirTabela();
      const db = (await getDb())!;
      const quem = (ctx as { systemUser?: { nome?: string } | null }).systemUser?.nome ?? null;
      await db.execute(sql`INSERT INTO "aniversarioFoto" ("colaboradorId", "foto", "atualizadoEm", "enviadoPor")
        VALUES (${input.colaboradorId}, ${input.foto}, now(), ${quem})
        ON CONFLICT ("colaboradorId") DO UPDATE SET "foto" = EXCLUDED."foto", "atualizadoEm" = now(), "enviadoPor" = EXCLUDED."enviadoPor"`);
      return { ok: true };
    }),

  remover: protectedProcedure
    .input(z.object({ colaboradorId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      await garantirTabela();
      const db = (await getDb())!;
      await db.execute(sql`DELETE FROM "aniversarioFoto" WHERE "colaboradorId" = ${input.colaboradorId}`);
      return { ok: true };
    }),
});
