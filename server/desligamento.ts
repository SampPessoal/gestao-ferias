// Checklist de desligamento (motivo + tarefas depois de inativar), guardado na tabela "configuracao"
// em "desligamento:<colaboradorId>". Aparece na ficha do inativo, em Pendências e na Júlia.
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { hojeBahia, somarDias } from "./juliaDia";
import { MOTIVOS_DESLIGAMENTO, novoDesligamento, TAREFAS_DESLIGAMENTO, tarefasAbertas, type ChaveTarefa, type Desligamento, type MotivoDesligamento } from "../shared/desligamento";

const PREFIXO = "desligamento:";
/** Até quantos dias depois da demissão o checklist aberto aparece em Pendências. */
export const DIAS_CHECKLIST = 60;

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { name?: string; role?: string } | null };
const quem = (ctx: unknown) => { const c = ctx as Ctx; return c.systemUser?.nome ?? c.user?.name ?? null; };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores podem fazer isso." });
}
async function db() {
  const d = await getDb();
  if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" });
  return d;
}

export async function lerDesligamento(id: number): Promise<Desligamento | null> {
  const d = await db();
  const [l] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${PREFIXO + id}`)) as unknown as { valor: string }[];
  if (!l) return null;
  try { return JSON.parse(l.valor) as Desligamento; } catch { return null; }
}
export async function lerTodosDesligamentos(): Promise<Map<number, Desligamento>> {
  const d = await db();
  const linhas = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" LIKE ${PREFIXO + "%"}`)) as unknown as { valor: string }[];
  const m = new Map<number, Desligamento>();
  for (const l of linhas) { try { const x = JSON.parse(l.valor) as Desligamento; m.set(x.colaboradorId, x); } catch { /* ignora */ } }
  return m;
}
export async function gravarDesligamento(x: Desligamento, por: string | null) {
  const d = await db();
  await d.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${PREFIXO + x.colaboradorId}, ${JSON.stringify(x)}, now(), ${por})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}

/** Chamado ao inativar: abre o checklist com o motivo. */
export async function abrirChecklist(id: number, data: string | null, motivo: MotivoDesligamento | null, obs: string | null, por: string | null) {
  const atual = await lerDesligamento(id);
  const agora = new Date().toISOString();
  const x = atual ? { ...atual, data: data ?? atual.data, motivo: motivo ?? atual.motivo, obs: obs ?? atual.obs } : novoDesligamento(id, data, motivo, obs, por, agora);
  await gravarDesligamento(x, por);
  return x;
}

/** Inativos dos últimos 60 dias com checklist aberto (ou sem motivo). */
export async function checklistsAbertos(): Promise<{ id: number; nome: string; data: string | null; motivo: string | null; abertas: string[] }[]> {
  const d = await db();
  const desde = somarDias(hojeBahia(), -DIAS_CHECKLIST);
  const inativos = (await d.execute(sql`SELECT "id", "nome", to_char("dataDemissao", 'YYYY-MM-DD') AS data FROM "colaboradores"
    WHERE "status" = 'inativo' AND "dataDemissao" >= ${desde}::date ORDER BY "dataDemissao" DESC`)) as unknown as { id: number; nome: string; data: string | null }[];
  const todos = await lerTodosDesligamentos();
  return inativos.map((c) => {
    const x = todos.get(c.id) ?? novoDesligamento(c.id, c.data, null, null, null, "");
    return { id: c.id, nome: c.nome, data: c.data, motivo: x.motivo, abertas: tarefasAbertas(x).map((t) => t.rotulo) };
  }).filter((x) => x.abertas.length || !x.motivo);
}

const motivoSchema = z.enum(MOTIVOS_DESLIGAMENTO.map((m) => m.valor) as [MotivoDesligamento, ...MotivoDesligamento[]]);
const chaveSchema = z.enum(TAREFAS_DESLIGAMENTO.map((t) => t.chave) as [ChaveTarefa, ...ChaveTarefa[]]);

export const desligamentoRouter = router({
  ver: protectedProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
    const d = await db();
    const [c] = (await d.execute(sql`SELECT "status", to_char("dataDemissao", 'YYYY-MM-DD') AS data FROM "colaboradores" WHERE "id" = ${input.id}`)) as unknown as { status: string; data: string | null }[];
    if (!c || c.status !== "inativo") return null;
    return (await lerDesligamento(input.id)) ?? novoDesligamento(input.id, c.data, null, null, null, "");
  }),
  salvar: protectedProcedure.input(z.object({
    id: z.number().int().positive(),
    motivo: motivoSchema.nullable().optional(),
    obs: z.string().max(1000).nullable().optional(),
    entrevista: z.object({ texto: z.string().max(4000).nullable(), nota: z.number().int().min(0).max(10).nullable() }).nullable().optional(),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const d = await db();
    const [c] = (await d.execute(sql`SELECT to_char("dataDemissao", 'YYYY-MM-DD') AS data FROM "colaboradores" WHERE "id" = ${input.id}`)) as unknown as { data: string | null }[];
    const agora = new Date().toISOString();
    const x = (await lerDesligamento(input.id)) ?? novoDesligamento(input.id, c?.data ?? null, null, null, quem(ctx), agora);
    if (input.motivo !== undefined) x.motivo = input.motivo;
    if (input.obs !== undefined) x.obs = input.obs?.trim() || null;
    if (input.entrevista !== undefined) {
      x.entrevista = input.entrevista;
      if (input.entrevista?.texto?.trim() || input.entrevista?.nota != null) x.tarefas.entrevista = { feito: true, por: quem(ctx), em: agora };
    }
    await gravarDesligamento(x, quem(ctx));
    return x;
  }),
  marcar: protectedProcedure.input(z.object({ id: z.number().int().positive(), chave: chaveSchema, feito: z.boolean(), naoSeAplica: z.boolean().optional() }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const agora = new Date().toISOString();
      let x = await lerDesligamento(input.id);
      if (!x) {
        const d = await db();
        const [c] = (await d.execute(sql`SELECT to_char("dataDemissao", 'YYYY-MM-DD') AS data FROM "colaboradores" WHERE "id" = ${input.id}`)) as unknown as { data: string | null }[];
        x = novoDesligamento(input.id, c?.data ?? null, null, null, quem(ctx), agora);
      }
      x.tarefas[input.chave] = { feito: input.feito, naoSeAplica: input.naoSeAplica || undefined, por: quem(ctx), em: agora };
      await gravarDesligamento(x, quem(ctx));
      return x;
    }),
  abertos: protectedProcedure.query(() => checklistsAbertos()),
});
