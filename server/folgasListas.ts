// Relação de Folgas › aba "Folgas a tirar": listas de pessoas que precisam tirar uma folga (ex.: Novembro Azul).
// O RH cria a lista, escolhe as pessoas e vai marcando "Sim, já tirou"; quem tirou sai da lista (e, se pedido,
// a folga já entra na aba "Folgas registradas"). Guardado na tabela "configuracao", uma linha por lista.
import { TRPCError } from "@trpc/server";
import { eq, inArray, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { colaboradores, empresas, folgas, setores } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { gravarMeia, meiaSchema, type MeiaFolga } from "./folgas";

const PREFIXO = "folgaLista:";
const DATA = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");

export type PessoaLista = {
  colaboradorId: number; status: "pendente" | "tirou" | "removido";
  /** Precisa tirar meia folga (senão, folga inteira). */
  meia?: boolean;
  /** Quando tirou meia folga: período e horário. */
  periodo?: "manha" | "tarde" | null; horaInicio?: string | null; horaFim?: string | null;
  incluidoEm: string; incluidoPor: string | null;
  data?: string | null; marcadoEm?: string | null; marcadoPor?: string | null; folgaId?: number | null;
};
export type ListaFolga = {
  id: string; nome: string; prazo: string | null; obs: string | null;
  criadoEm: string; criadoPor: string | null; pessoas: PessoaLista[];
};

async function db() {
  const d = await getDb();
  if (!d) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco de dados indisponível" });
  return d;
}
const quem = (ctx: unknown) => (ctx as { user?: { name?: string } }).user?.name ?? null;

export async function lerTodas(): Promise<ListaFolga[]> {
  const d = await db();
  const linhas = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" LIKE ${PREFIXO + "%"}`)) as unknown as { valor: string }[];
  const out: ListaFolga[] = [];
  for (const l of linhas) { try { out.push(JSON.parse(l.valor) as ListaFolga); } catch { /* linha estragada: ignora */ } }
  return out;
}
export async function ler(id: string): Promise<ListaFolga> {
  const d = await db();
  const [l] = (await d.execute(sql`SELECT "valor" FROM "configuracao" WHERE "chave" = ${PREFIXO + id}`)) as unknown as { valor: string }[];
  if (!l) throw new TRPCError({ code: "NOT_FOUND", message: "Lista não encontrada" });
  return JSON.parse(l.valor) as ListaFolga;
}
export async function gravar(l: ListaFolga, por: string | null) {
  const d = await db();
  await d.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${PREFIXO + l.id}, ${JSON.stringify(l)}, now(), ${por})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}

/** Junta pessoas novas na lista (quem já está pendente ou já tirou não entra de novo; quem foi tirado volta). */
export function juntarPessoas(l: ListaFolga, ids: number[], por: string | null, agora: string, meias: number[] = []): ListaFolga {
  const pessoas = [...l.pessoas];
  const meia = new Set(meias);
  for (const id of Array.from(new Set(ids))) {
    const i = pessoas.findIndex((p) => p.colaboradorId === id);
    const nova: PessoaLista = { colaboradorId: id, status: "pendente", incluidoEm: agora, incluidoPor: por, ...(meia.has(id) ? { meia: true } : {}) };
    if (i < 0) pessoas.push(nova);
    else if (pessoas[i].status === "removido") pessoas[i] = nova;
  }
  return { ...l, pessoas };
}

/** Resumo para a tela: quem falta (só ativos), quem já tirou e se a lista acabou. */
export function resumir(l: ListaFolga, ativos: Set<number>) {
  const pendentes = l.pessoas.filter((p) => p.status === "pendente" && ativos.has(p.colaboradorId));
  const tiraram = l.pessoas.filter((p) => p.status === "tirou");
  return { pendentes: pendentes.length, tiraram: tiraram.length, total: pendentes.length + tiraram.length, concluida: pendentes.length === 0 };
}

/** Marca que a pessoa já tirou a folga da lista; com registrar, lança também em Folgas registradas. */
export async function marcarTirou(listaId: string, colaboradorId: number, data: string, registrar: boolean, por: string | null, meia?: MeiaFolga | null): Promise<number | null> {
  const l = await ler(listaId);
  const i = l.pessoas.findIndex((p) => p.colaboradorId === colaboradorId);
  if (i < 0) throw new TRPCError({ code: "NOT_FOUND", message: "Essa pessoa não está na lista" });
  let folgaId: number | null = null;
  if (registrar) {
    const d = await db();
    const [nova] = await d.insert(folgas).values({
      colaboradorId, tipo: "outros", titulo: l.nome.slice(0, 100), dataInicio: data, dataFim: data, dias: 1,
      motivo: `Lista de folgas a tirar: ${l.nome}`, registradoPor: por,
    }).returning({ id: folgas.id });
    folgaId = nova?.id ?? null;
    if (folgaId && meia) await gravarMeia(folgaId, meia, por);
  }
  l.pessoas[i] = { ...l.pessoas[i], status: "tirou", data, marcadoEm: new Date().toISOString(), marcadoPor: por, folgaId,
    ...(meia ? { periodo: meia.periodo, horaInicio: meia.inicio ?? null, horaFim: meia.fim ?? null } : {}) };
  await gravar(l, por);
  return folgaId;
}

/** Acha a lista pelo nome (sem acento/maiúscula) ou cria uma nova; junta as pessoas. */
export async function incluirNaLista(nome: string, colaboradorIds: number[], por: string | null, meias: number[] = []): Promise<ListaFolga> {
  const chave = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const agora = new Date().toISOString();
  const existente = (await lerTodas()).find((l) => chave(l.nome) === chave(nome));
  const base: ListaFolga = existente ?? { id: Date.now().toString(36), nome: nome.trim(), prazo: null, obs: null, criadoEm: agora, criadoPor: por, pessoas: [] };
  const l = juntarPessoas(base, colaboradorIds, por, agora, meias);
  await gravar(l, por);
  return l;
}

/** Tira da lista quem entrou por engano (não conta como folga tirada). */
export async function removerDaLista(listaId: string, colaboradorId: number, por: string | null) {
  const l = await ler(listaId);
  l.pessoas = l.pessoas.map((p) => (p.colaboradorId === colaboradorId && p.status === "pendente" ? { ...p, status: "removido" as const } : p));
  await gravar(l, por);
}

const ids = z.array(z.number().int().positive()).min(1, "Escolha pelo menos um colaborador").max(500);
const cabecalho = { nome: z.string().trim().min(1, "Dê um nome à lista").max(100), prazo: DATA.optional().nullable(), obs: z.string().trim().max(500).optional().nullable() };

export const folgasListasRouter = router({
  /** Todas as listas, com nome/empresa/setor das pessoas. Inativos somem das listas. */
  list: protectedProcedure.query(async () => {
    const d = await db();
    const listas = await lerTodas();
    const todos = Array.from(new Set(listas.flatMap((l) => l.pessoas.map((p) => p.colaboradorId))));
    const info = todos.length ? await d.select({
      id: colaboradores.id, nome: colaboradores.nome, status: colaboradores.status, empresaNome: empresas.nome, setorNome: setores.nome,
    }).from(colaboradores).leftJoin(empresas, eq(colaboradores.empresaId, empresas.id)).leftJoin(setores, eq(colaboradores.setorId, setores.id))
      .where(inArray(colaboradores.id, todos)) : [];
    const porId = new Map(info.map((c) => [c.id, c]));
    const ativos = new Set(info.filter((c) => c.status === "ativo").map((c) => c.id));
    return listas.map((l) => ({
      id: l.id, nome: l.nome, prazo: l.prazo, obs: l.obs, criadoEm: l.criadoEm, criadoPor: l.criadoPor, ...resumir(l, ativos),
      pessoas: l.pessoas.filter((p) => p.status !== "removido" && (p.status === "tirou" || ativos.has(p.colaboradorId))).map((p) => {
        const c = porId.get(p.colaboradorId);
        return { ...p, nome: c?.nome ?? "—", empresaNome: c?.empresaNome ?? null, setorNome: c?.setorNome ?? null };
      }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    })).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  }),

  criar: protectedProcedure.input(z.object({ ...cabecalho, colaboradorIds: ids, meias: z.array(z.number().int()).max(500).optional() })).mutation(async ({ input, ctx }) => {
    const agora = new Date().toISOString(); const por = quem(ctx);
    const base: ListaFolga = { id: Date.now().toString(36), nome: input.nome, prazo: input.prazo ?? null, obs: input.obs || null, criadoEm: agora, criadoPor: por, pessoas: [] };
    const l = juntarPessoas(base, input.colaboradorIds, por, agora, input.meias ?? []);
    await gravar(l, por);
    return { id: l.id };
  }),

  editar: protectedProcedure.input(z.object({ id: z.string().min(1), ...cabecalho })).mutation(async ({ input, ctx }) => {
    const l = await ler(input.id);
    await gravar({ ...l, nome: input.nome, prazo: input.prazo ?? null, obs: input.obs || null }, quem(ctx));
    return { success: true };
  }),

  adicionar: protectedProcedure.input(z.object({ id: z.string().min(1), colaboradorIds: ids, meias: z.array(z.number().int()).max(500).optional() })).mutation(async ({ input, ctx }) => {
    const l = await ler(input.id);
    await gravar(juntarPessoas(l, input.colaboradorIds, quem(ctx), new Date().toISOString(), input.meias ?? []), quem(ctx));
    return { success: true };
  }),

  /** "Sim, já tirou": sai da lista; com registrar, a folga entra também na aba Folgas registradas. */
  tirou: protectedProcedure.input(z.object({ id: z.string().min(1), colaboradorId: z.number().int(), data: DATA, registrar: z.boolean(), meia: meiaSchema.optional().nullable() })).mutation(async ({ input, ctx }) => {
    const folgaId = await marcarTirou(input.id, input.colaboradorId, input.data, input.registrar, quem(ctx), input.meia);
    return { success: true, folgaId };
  }),

  /** Desfaz o "já tirou": volta para a lista e apaga a folga que tinha sido registrada junto. */
  desfazer: protectedProcedure.input(z.object({ id: z.string().min(1), colaboradorId: z.number().int() })).mutation(async ({ input, ctx }) => {
    const l = await ler(input.id);
    const i = l.pessoas.findIndex((p) => p.colaboradorId === input.colaboradorId && p.status === "tirou");
    if (i < 0) return { success: true };
    const fid = l.pessoas[i].folgaId;
    if (fid) { const d = await db(); await d.delete(folgas).where(eq(folgas.id, fid)); }
    if (fid) await gravarMeia(fid, null, null).catch(() => undefined);
    l.pessoas[i] = { ...l.pessoas[i], status: "pendente", data: null, marcadoEm: null, marcadoPor: null, folgaId: null, periodo: null, horaInicio: null, horaFim: null };
    await gravar(l, quem(ctx));
    return { success: true };
  }),

  /** Troca entre folga inteira e meia folga para quem ainda precisa tirar. */
  trocarTipo: protectedProcedure.input(z.object({ id: z.string().min(1), colaboradorId: z.number().int(), meia: z.boolean() })).mutation(async ({ input, ctx }) => {
    const l = await ler(input.id);
    l.pessoas = l.pessoas.map((p) => (p.colaboradorId === input.colaboradorId && p.status === "pendente" ? { ...p, meia: input.meia } : p));
    await gravar(l, quem(ctx));
    return { success: true };
  }),

  /** Tira alguém que entrou por engano (não conta como folga tirada). */
  remover: protectedProcedure.input(z.object({ id: z.string().min(1), colaboradorId: z.number().int() })).mutation(async ({ input, ctx }) => {
    const l = await ler(input.id);
    l.pessoas = l.pessoas.map((p) => (p.colaboradorId === input.colaboradorId && p.status === "pendente" ? { ...p, status: "removido" as const } : p));
    await gravar(l, quem(ctx));
    return { success: true };
  }),

  /** Apaga a lista inteira (as folgas já registradas continuam na aba Folgas registradas). */
  excluir: protectedProcedure.input(z.object({ id: z.string().min(1) })).mutation(async ({ input }) => {
    const d = await db();
    await d.execute(sql`DELETE FROM "configuracao" WHERE "chave" = ${PREFIXO + input.id}`);
    return { success: true };
  }),
});
