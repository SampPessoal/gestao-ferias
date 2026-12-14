// Avaliação de desempenho e pesquisa de clima.
// • Ciclo de avaliação: cada participante recebe 2 links (autoavaliação e gestor); o RH registra o feedback.
// • Pesquisa de clima: um link único e anônimo (eNPS + 6 perguntas + comentário); resultado por empresa/setor
//   só aparece para grupos com 3 ou mais respostas.
// Tudo na tabela "configuracao": avalCiclo:<id>, avalResp:<ciclo>:<colab>, avalToken:<token>, clima:<id>, climaResp:<id>.
import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { hojeBahia } from "./juliaDia";
import { COMPETENCIAS_PADRAO, media, PERGUNTAS_CLIMA, resultadoClima, type Competencia, type RespostaAvaliacao, type RespostaClima } from "../shared/desempenho";

type Participante = { colaboradorId: number; nome: string; empresa: string | null; setor: string | null; tokenAuto: string; tokenGestor: string };
export type Ciclo = { id: string; nome: string; prazo: string; competencias: Competencia[]; status: "aberto" | "encerrado"; criadoEm: string; criadoPor: string | null; participantes: Participante[] };
type RespCiclo = { auto?: RespostaAvaliacao; gestor?: RespostaAvaliacao; feedback?: { texto: string; plano: string | null; em: string; por: string | null } };
export type Clima = { id: string; nome: string; prazo: string; token: string; status: "aberta" | "encerrada"; criadoEm: string; criadoPor: string | null; perguntarSetor: boolean };

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { name?: string; role?: string } | null };
const quem = (ctx: unknown) => (ctx as Ctx).systemUser?.nome ?? (ctx as Ctx).user?.name ?? null;
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}
const nomeBonito = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (m) => m.toLowerCase());
const novoToken = () => randomBytes(18).toString("base64url");
const novoId = () => randomBytes(6).toString("hex");
const TOKEN = z.string().regex(/^[A-Za-z0-9_-]{20,64}$/);

async function db() { const d = await getDb(); if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível" }); return d; }
async function ler<T>(chave: string): Promise<T | null> {
  const d = await db();
  const [r] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${chave}`)) as unknown as { valor: string }[];
  if (!r) return null;
  try { return JSON.parse(r.valor) as T; } catch { return null; }
}
async function lerVarios<T>(prefixo: string): Promise<{ chave: string; v: T }[]> {
  const d = await db();
  const ls = (await d.execute(sql`SELECT "chave", "valor" FROM "configuracao" WHERE "chave" LIKE ${prefixo + "%"}`)) as unknown as { chave: string; valor: string }[];
  const out: { chave: string; v: T }[] = [];
  for (const l of ls) { try { out.push({ chave: l.chave, v: JSON.parse(l.valor) as T }); } catch { /* ignora */ } }
  return out;
}
async function gravar(chave: string, valor: unknown, por: string | null) {
  const d = await db();
  await d.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${chave}, ${JSON.stringify(valor)}, now(), ${por})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}
/** Acrescenta uma resposta de clima sem risco de perder outra que chegou ao mesmo tempo. */
async function acrescentarClima(id: string, r: RespostaClima) {
  const d = await db();
  await d.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${"climaResp:" + id}, ${JSON.stringify([r])}, now(), ${"anônimo"})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = ("configuracao"."valor"::jsonb || EXCLUDED."valor"::jsonb)::text, "atualizadoEm" = now()`);
}

const notasSchema = z.record(z.string().max(40), z.number().int().min(1).max(5));

// ── Público: avaliação (auto ou gestor) ──
async function porToken(token: string) {
  const t = await ler<{ cicloId: string; colaboradorId: number; papel: "auto" | "gestor" }>(`avalToken:${token}`);
  if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Link inválido. Peça um novo ao RH." });
  const c = await ler<Ciclo>(`avalCiclo:${t.cicloId}`);
  const p = c?.participantes.find((x) => x.colaboradorId === t.colaboradorId);
  if (!c || !p) throw new TRPCError({ code: "NOT_FOUND", message: "Avaliação não encontrada." });
  return { t, c, p };
}

export const avaliacaoPublicaRouter = router({
  ver: publicProcedure.input(z.object({ token: TOKEN })).query(async ({ input }) => {
    const { t, c, p } = await porToken(input.token);
    const r = (await ler<RespCiclo>(`avalResp:${c.id}:${p.colaboradorId}`)) ?? {};
    return { ciclo: c.nome, prazo: c.prazo, aberto: c.status === "aberto", papel: t.papel, nome: nomeBonito(p.nome), setor: p.setor, competencias: c.competencias, resposta: r[t.papel] ?? null };
  }),
  enviar: publicProcedure.input(z.object({ token: TOKEN, notas: notasSchema, comentario: z.string().max(3000).nullable() })).mutation(async ({ input }) => {
    const { t, c, p } = await porToken(input.token);
    if (c.status !== "aberto") throw new TRPCError({ code: "BAD_REQUEST", message: "Este ciclo de avaliação já foi encerrado." });
    const faltam = c.competencias.filter((k) => !input.notas[k.chave]);
    if (faltam.length) throw new TRPCError({ code: "BAD_REQUEST", message: `Dê nota para: ${faltam.map((k) => k.rotulo).join(", ")}.` });
    const chave = `avalResp:${c.id}:${p.colaboradorId}`;
    const r = (await ler<RespCiclo>(chave)) ?? {};
    r[t.papel] = { notas: input.notas, comentario: input.comentario?.trim() || null, em: new Date().toISOString() };
    await gravar(chave, r, t.papel === "auto" ? `Autoavaliação: ${p.nome}` : `Gestor de ${p.nome}`);
    return { ok: true };
  }),
});

// ── Público: clima (anônimo) ──
async function climaPorToken(token: string) {
  const idx = await ler<{ id: string }>(`climaToken:${token}`);
  const c = idx ? await ler<Clima>(`clima:${idx.id}`) : null;
  if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Pesquisa não encontrada." });
  return c;
}
async function gruposAtivos() {
  const d = await db();
  return (await d.execute(sql`SELECT DISTINCT e."nome" AS empresa, s."nome" AS setor FROM "colaboradores" c
    LEFT JOIN "empresas" e ON e."id" = c."empresaId" LEFT JOIN "setores" s ON s."id" = c."setorId" WHERE c."status" = 'ativo' ORDER BY 1, 2`)) as unknown as { empresa: string | null; setor: string | null }[];
}
export const climaPublicaRouter = router({
  ver: publicProcedure.input(z.object({ token: TOKEN })).query(async ({ input }) => {
    const c = await climaPorToken(input.token);
    const g = await gruposAtivos();
    return {
      nome: c.nome, prazo: c.prazo, aberta: c.status === "aberta" && c.prazo >= hojeBahia(), perguntas: PERGUNTAS_CLIMA,
      empresas: Array.from(new Set(g.map((x) => x.empresa).filter(Boolean))) as string[],
      setores: c.perguntarSetor ? g.filter((x) => x.setor).map((x) => ({ empresa: x.empresa, setor: x.setor! })) : [],
    };
  }),
  responder: publicProcedure.input(z.object({
    token: TOKEN, enps: z.number().int().min(0).max(10), notas: notasSchema, comentario: z.string().max(3000).nullable(),
    empresa: z.string().max(150).nullable(), setor: z.string().max(150).nullable(),
  })).mutation(async ({ input }) => {
    const c = await climaPorToken(input.token);
    if (c.status !== "aberta" || c.prazo < hojeBahia()) throw new TRPCError({ code: "BAD_REQUEST", message: "Esta pesquisa já foi encerrada." });
    // Data sem hora: não dá para cruzar a resposta com quem estava online
    await acrescentarClima(c.id, { enps: input.enps, notas: input.notas, comentario: input.comentario?.trim() || null, empresa: input.empresa, setor: c.perguntarSetor ? input.setor : null, em: hojeBahia() });
    return { ok: true };
  }),
});

// ── RH ──
export async function listarCiclos(): Promise<Ciclo[]> {
  return (await lerVarios<Ciclo>("avalCiclo:")).map((x) => x.v).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}
export async function listarClimas(): Promise<Clima[]> {
  return (await lerVarios<Clima>("clima:")).map((x) => x.v).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
}
export const respostasClima = async (id: string) => (await ler<RespostaClima[]>(`climaResp:${id}`)) ?? [];
export async function situacaoCiclo(c: Ciclo) {
  const resp = new Map((await lerVarios<RespCiclo>(`avalResp:${c.id}:`)).map((x) => [Number(x.chave.split(":")[2]), x.v]));
  const linhas = c.participantes.map((p) => {
    const r = resp.get(p.colaboradorId) ?? {};
    return { ...p, nome: nomeBonito(p.nome), auto: r.auto ?? null, gestor: r.gestor ?? null, feedback: r.feedback ?? null, mediaAuto: media(r.auto?.notas), mediaGestor: media(r.gestor?.notas) };
  });
  const porComp = c.competencias.map((k) => ({ ...k, media: media(Object.fromEntries(linhas.filter((l) => l.gestor?.notas[k.chave]).map((l) => [String(l.colaboradorId), l.gestor!.notas[k.chave]]))) }));
  return {
    linhas, porComp,
    totais: { participantes: linhas.length, auto: linhas.filter((l) => l.auto).length, gestor: linhas.filter((l) => l.gestor).length, feedback: linhas.filter((l) => l.feedback).length },
  };
}

export const desempenhoRouter = router({
  ciclos: protectedProcedure.query(async ({ ctx }) => {
    soAdmin(ctx);
    const cs = await listarCiclos();
    return Promise.all(cs.map(async (c) => ({ id: c.id, nome: c.nome, prazo: c.prazo, status: c.status, criadoEm: c.criadoEm, ...(await situacaoCiclo(c)).totais })));
  }),
  criarCiclo: protectedProcedure.input(z.object({
    nome: z.string().trim().min(3).max(120), prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    empresaId: z.number().int().positive().nullable(), setorId: z.number().int().positive().nullable(),
    competencias: z.array(z.object({ chave: z.string().max(40), rotulo: z.string().max(120), dica: z.string().max(200).optional() })).min(3).max(12).optional(),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const d = await db();
    const pessoas = (await d.execute(sql`SELECT c."id", c."nome", e."nome" AS empresa, s."nome" AS setor FROM "colaboradores" c
      LEFT JOIN "empresas" e ON e."id" = c."empresaId" LEFT JOIN "setores" s ON s."id" = c."setorId"
      WHERE c."status" = 'ativo' ${input.empresaId ? sql`AND c."empresaId" = ${input.empresaId}` : sql``} ${input.setorId ? sql`AND c."setorId" = ${input.setorId}` : sql``}
      ORDER BY c."nome"`)) as unknown as { id: number; nome: string; empresa: string | null; setor: string | null }[];
    if (!pessoas.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Nenhum colaborador ativo nesse filtro." });
    const c: Ciclo = {
      id: novoId(), nome: input.nome, prazo: input.prazo, competencias: input.competencias ?? COMPETENCIAS_PADRAO.map((x) => ({ ...x })),
      status: "aberto", criadoEm: new Date().toISOString(), criadoPor: quem(ctx),
      participantes: pessoas.map((p) => ({ colaboradorId: Number(p.id), nome: p.nome, empresa: p.empresa, setor: p.setor, tokenAuto: novoToken(), tokenGestor: novoToken() })),
    };
    await gravar(`avalCiclo:${c.id}`, c, quem(ctx));
    for (const p of c.participantes) {
      await gravar(`avalToken:${p.tokenAuto}`, { cicloId: c.id, colaboradorId: p.colaboradorId, papel: "auto" }, quem(ctx));
      await gravar(`avalToken:${p.tokenGestor}`, { cicloId: c.id, colaboradorId: p.colaboradorId, papel: "gestor" }, quem(ctx));
    }
    return { id: c.id, participantes: c.participantes.length };
  }),
  verCiclo: protectedProcedure.input(z.object({ id: z.string().max(20) })).query(async ({ input, ctx }) => {
    soAdmin(ctx);
    const c = await ler<Ciclo>(`avalCiclo:${input.id}`);
    if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Ciclo não encontrado." });
    return { ciclo: { id: c.id, nome: c.nome, prazo: c.prazo, status: c.status, competencias: c.competencias }, ...(await situacaoCiclo(c)) };
  }),
  feedback: protectedProcedure.input(z.object({ cicloId: z.string().max(20), colaboradorId: z.number().int().positive(), texto: z.string().trim().min(3).max(4000), plano: z.string().max(2000).nullable() }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const chave = `avalResp:${input.cicloId}:${input.colaboradorId}`;
      const r = (await ler<RespCiclo>(chave)) ?? {};
      r.feedback = { texto: input.texto, plano: input.plano?.trim() || null, em: new Date().toISOString(), por: quem(ctx) };
      await gravar(chave, r, quem(ctx));
      return { ok: true };
    }),
  encerrarCiclo: protectedProcedure.input(z.object({ id: z.string().max(20), aberto: z.boolean() })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const c = await ler<Ciclo>(`avalCiclo:${input.id}`);
    if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Ciclo não encontrado." });
    c.status = input.aberto ? "aberto" : "encerrado";
    await gravar(`avalCiclo:${c.id}`, c, quem(ctx));
    return { ok: true };
  }),
  /** Histórico de avaliações de um colaborador (para a ficha e a Júlia). */
  doColaborador: protectedProcedure.input(z.object({ colaboradorId: z.number().int().positive() })).query(async ({ input, ctx }) => {
    soAdmin(ctx);
    const out: { ciclo: string; prazo: string; mediaAuto: number | null; mediaGestor: number | null; feedback: string | null }[] = [];
    for (const c of await listarCiclos()) {
      if (!c.participantes.some((p) => p.colaboradorId === input.colaboradorId)) continue;
      const r = (await ler<RespCiclo>(`avalResp:${c.id}:${input.colaboradorId}`)) ?? {};
      out.push({ ciclo: c.nome, prazo: c.prazo, mediaAuto: media(r.auto?.notas), mediaGestor: media(r.gestor?.notas), feedback: r.feedback?.texto ?? null });
    }
    return out;
  }),

  climas: protectedProcedure.query(async ({ ctx }) => {
    soAdmin(ctx);
    const cs = (await lerVarios<Clima>("clima:")).map((x) => x.v).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
    return Promise.all(cs.map(async (c) => {
      const rs = (await ler<RespostaClima[]>(`climaResp:${c.id}`)) ?? [];
      return { ...c, respostas: rs.length, enps: resultadoClima(rs).geral.valor };
    }));
  }),
  criarClima: protectedProcedure.input(z.object({ nome: z.string().trim().min(3).max(120), prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), perguntarSetor: z.boolean() }))
    .mutation(async ({ input, ctx }) => {
      soAdmin(ctx);
      const c: Clima = { id: novoId(), nome: input.nome, prazo: input.prazo, token: novoToken(), status: "aberta", criadoEm: new Date().toISOString(), criadoPor: quem(ctx), perguntarSetor: input.perguntarSetor };
      await gravar(`clima:${c.id}`, c, quem(ctx));
      await gravar(`climaToken:${c.token}`, { id: c.id }, quem(ctx));
      return { id: c.id, token: c.token };
    }),
  verClima: protectedProcedure.input(z.object({ id: z.string().max(20), grupo: z.enum(["empresa", "setor"]).optional() })).query(async ({ input, ctx }) => {
    soAdmin(ctx);
    const c = await ler<Clima>(`clima:${input.id}`);
    if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Pesquisa não encontrada." });
    const rs = (await ler<RespostaClima[]>(`climaResp:${c.id}`)) ?? [];
    return { clima: c, ...resultadoClima(rs, input.grupo ?? "empresa") };
  }),
  encerrarClima: protectedProcedure.input(z.object({ id: z.string().max(20), aberta: z.boolean() })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const c = await ler<Clima>(`clima:${input.id}`);
    if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Pesquisa não encontrada." });
    c.status = input.aberta ? "aberta" : "encerrada";
    await gravar(`clima:${c.id}`, c, quem(ctx));
    return { ok: true };
  }),
});
