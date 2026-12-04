// Histórico de alterações (tela de administradores): quem mudou o quê, com "desfazer" para as alterações em lote,
// desligamentos e admissões feitos pelas telas. Usa a mesma tabela do histórico da Júlia.
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";

/** Só estas são desfeitas pela tela (o escopo guardado é pequeno e seguro de restaurar). */
export const DESFAZIVEIS = new Set(["loteBeneficios", "loteAuxilios", "desligamento", "admissao"]);

function soAdmin(ctx: unknown) {
  const c = ctx as { systemUser?: { role?: string } | null; user?: { role?: string } | null };
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}

export const historicoRouter = router({
  listar: protectedProcedure
    .input(z.object({ limite: z.number().int().min(10).max(300).default(100) }).optional())
    .query(async ({ input, ctx }) => {
      soAdmin(ctx);
      const H = await import("./juliaHistorico");
      try {
        const l = await H.ultimos(input?.limite ?? 100);
        const ultimoAberto = l.find((r) => !r.desfeito)?.id ?? null;
        return { ausente: false, itens: l.map((r) => ({ ...r, podeDesfazer: !r.desfeito && r.id === ultimoAberto && DESFAZIVEIS.has(r.tipo) })) };
      } catch (e) {
        if (e instanceof H.HistoricoAusente) return { ausente: true, itens: [] };
        throw e;
      }
    }),
  desfazer: protectedProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const db = (await getDb())!;
      const [r] = (await db.execute(sql`SELECT "tipo" FROM "juliaHistorico" WHERE "id" = ${input.id}`)) as unknown as { tipo: string }[];
      if (!r) throw new TRPCError({ code: "NOT_FOUND", message: "Registro não encontrado." });
      if (!DESFAZIVEIS.has(r.tipo)) throw new TRPCError({ code: "BAD_REQUEST", message: "Esse tipo de alteração não pode ser desfeito por aqui." });
      const H = await import("./juliaHistorico");
      try {
        const res = await H.desfazer(input.id);
        (await import("./julia")).esquecerMemoriaJulia();
        return res;
      } catch (e) {
        throw new TRPCError({ code: "BAD_REQUEST", message: e instanceof Error ? e.message : "Não foi possível desfazer." });
      }
    }),
  juliaNaoEntendidas: protectedProcedure.query(async ({ ctx }) => {
    soAdmin(ctx);
    const { listarNaoEntendidas } = await import("./juliaNaoEntendidas");
    return listarNaoEntendidas();
  }),
});
