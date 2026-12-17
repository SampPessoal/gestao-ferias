// Aba "Documentos" da ficha: os arquivos do colaborador (RG, CPF, título, comprovantes, foto 3x4…).
// O banco não deixa criar tabela nova, então fica na tabela "configuracao":
//   "docColab:<colaboradorId>:<docId>"    → dados do documento (JSON pequeno)
//   "docColabArq:<colaboradorId>:<docId>" → o arquivo (data URL da foto/PDF)
// Quando o RH efetiva uma admissão digital, os documentos que o candidato mandou vêm para cá sozinhos.
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { rotuloDocColab, TIPOS_DOC_COLAB } from "../shared/documentosColaborador";

const PM = "docColab:";
const PA = "docColabArq:";
const PI = "docColabImport:";
const MAX = 1_450_000;

export type DocColab = { id: string; tipo: string; rotulo: string; nome: string; mime: string; tamanho: number; em: string; por: string | null; origem: "admissao" | "rh" };

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { name?: string; role?: string } | null };
const quem = (ctx: unknown) => (ctx as Ctx).systemUser?.nome ?? (ctx as Ctx).user?.name ?? null;
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}
async function db() { const d = await getDb(); if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" }); return d; }
async function gravar(chave: string, valor: string, por: string | null) {
  const d = await db();
  await d.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${chave}, ${valor}, now(), ${por})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}

export async function listarDocs(colaboradorId: number): Promise<DocColab[]> {
  const d = await db();
  const rows = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" LIKE ${`${PM}${colaboradorId}:%`}`)) as unknown as { valor: string }[];
  const out: DocColab[] = [];
  for (const r of rows) { try { out.push(JSON.parse(r.valor) as DocColab); } catch { /* ignora */ } }
  return out.sort((a, b) => b.em.localeCompare(a.em));
}

export async function guardarDoc(colaboradorId: number, doc: { tipo: string; nome: string; arquivo: string; rotulo?: string | null; origem?: DocColab["origem"]; em?: string }, por: string | null): Promise<DocColab> {
  const id = randomBytes(8).toString("hex");
  const mime = doc.arquivo.slice(5, doc.arquivo.indexOf(";"));
  const meta: DocColab = {
    id, tipo: doc.tipo, rotulo: (doc.rotulo ?? "").trim() || rotuloDocColab(doc.tipo), nome: doc.nome.slice(0, 120), mime,
    tamanho: Math.round((doc.arquivo.length * 3) / 4), em: doc.em ?? new Date().toISOString(), por, origem: doc.origem ?? "rh",
  };
  await gravar(`${PA}${colaboradorId}:${id}`, doc.arquivo, por);
  await gravar(`${PM}${colaboradorId}:${id}`, JSON.stringify(meta), por);
  return meta;
}

/** Copia para a ficha os documentos de uma admissão digital (uma vez só por admissão). */
export async function copiarDaAdmissao(token: string, colaboradorId: number, por: string | null): Promise<number> {
  const d = await db();
  const [ja] = (await d.execute(sql`SELECT 1 FROM "configuracao" WHERE "chave" = ${PI + colaboradorId + ":" + token}`)) as unknown as unknown[];
  if (ja) return 0;
  const [adm] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${"admissao:" + token}`)) as unknown as { valor: string }[];
  if (!adm) return 0;
  let docs: Record<string, { nome: string; em: string }> = {};
  try { docs = (JSON.parse(adm.valor).docs ?? {}) as typeof docs; } catch { return 0; }
  let n = 0;
  for (const [tipo, info] of Object.entries(docs)) {
    const [arq] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${`admissaoDoc:${token}:${tipo}`}`)) as unknown as { valor: string }[];
    if (!arq?.valor?.startsWith("data:")) continue;
    await guardarDoc(colaboradorId, { tipo, nome: info.nome || `${tipo}.jpg`, arquivo: arq.valor, origem: "admissao", em: info.em }, por ?? "Admissão digital");
    n++;
  }
  await gravar(PI + colaboradorId + ":" + token, new Date().toISOString(), por);
  return n;
}

/** Admissões digitais já efetivadas para essa pessoa (para trazer os documentos de quem entrou antes da aba existir). */
async function admissoesDe(colaboradorId: number): Promise<string[]> {
  const d = await db();
  const rows = (await d.execute(sql`SELECT "chave", "valor" FROM "configuracao" WHERE "chave" LIKE 'admissao:%' AND "valor" LIKE ${`%"colaboradorId":${colaboradorId}%`}`)) as unknown as { chave: string; valor: string }[];
  const out: string[] = [];
  for (const r of rows) {
    try { const a = JSON.parse(r.valor); if (a.colaboradorId === colaboradorId) out.push(r.chave.slice("admissao:".length)); } catch { /* ignora */ }
  }
  return out;
}

const ARQUIVO = z.string().max(MAX, "Arquivo grande demais (até ~1 MB).").regex(/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,[A-Za-z0-9+/=]+$/, "Envie uma foto (JPG/PNG) ou PDF.");
const ID = z.object({ colaboradorId: z.number().int().positive(), id: z.string().regex(/^[a-f0-9]{16}$/) });

export const documentosColaboradorRouter = router({
  listar: protectedProcedure.input(z.object({ colaboradorId: z.number().int().positive() })).query(async ({ input, ctx }) => {
    // traz os documentos da admissão digital de quem foi efetivado antes desta aba existir
    try { for (const t of await admissoesDe(input.colaboradorId)) await copiarDaAdmissao(t, input.colaboradorId, quem(ctx)); } catch { /* segue */ }
    return listarDocs(input.colaboradorId);
  }),
  baixar: protectedProcedure.input(ID).query(async ({ input }) => {
    const d = await db();
    const [m] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${`${PM}${input.colaboradorId}:${input.id}`}`)) as unknown as { valor: string }[];
    const [a] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${`${PA}${input.colaboradorId}:${input.id}`}`)) as unknown as { valor: string }[];
    if (!m || !a) throw new TRPCError({ code: "NOT_FOUND", message: "Documento não encontrado." });
    return { ...(JSON.parse(m.valor) as DocColab), arquivo: a.valor };
  }),
  enviar: protectedProcedure.input(z.object({
    colaboradorId: z.number().int().positive(), tipo: z.string().max(40), nome: z.string().max(120), arquivo: ARQUIVO, rotulo: z.string().max(80).nullish(),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    if (!TIPOS_DOC_COLAB.some((t) => t.tipo === input.tipo)) throw new TRPCError({ code: "BAD_REQUEST", message: "Tipo de documento desconhecido." });
    return guardarDoc(input.colaboradorId, { tipo: input.tipo, nome: input.nome, arquivo: input.arquivo, rotulo: input.rotulo }, quem(ctx));
  }),
  remover: protectedProcedure.input(ID).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const d = await db();
    await d.execute(sql`DELETE FROM "configuracao" WHERE "chave" IN (${`${PM}${input.colaboradorId}:${input.id}`}, ${`${PA}${input.colaboradorId}:${input.id}`})`);
    return { ok: true };
  }),
});
