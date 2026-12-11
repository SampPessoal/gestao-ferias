// Parametrização da IA (Gemini) e perguntas da Júlia ao Gemini.
// O token fica guardado cifrado (AES-256-GCM com a chave do servidor) na tabela "configuracao";
// a tela só vê os 4 últimos caracteres. Sem a tabela, aceita a variável GEMINI_API_KEY do Railway.
// Ao Gemini vão só informações do sistema e números agregados — nunca nomes, CPF ou dados pessoais.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { ENV } from "./_core/env";
import { getDb } from "./db";

const API = "https://generativelanguage.googleapis.com/v1beta";
export const MODELO_PADRAO = "gemini-3.6-flash";
type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { role?: string } | null };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}

// ── Cifra do token ──
const chaveCifra = () => createHash("sha256").update(`gemini:${ENV.cookieSecret}`).digest();
export function cifrar(texto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", chaveCifra(), iv);
  const dados = Buffer.concat([c.update(texto, "utf8"), c.final()]);
  return `v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${dados.toString("base64")}`;
}
export function decifrar(guardado: string): string | null {
  try {
    const [v, iv, tag, dados] = guardado.split(":");
    if (v !== "v1") return null;
    const d = createDecipheriv("aes-256-gcm", chaveCifra(), Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(dados, "base64")), d.final()]).toString("utf8");
  } catch { return null; }
}

// ── Tabela de configuração ──
let tabelaOk: boolean | null = null;
export async function temTabela(criar = false): Promise<boolean> {
  if (tabelaOk) return true;
  const db = await getDb();
  if (!db) return false;
  const [r] = (await db.execute(sql`SELECT to_regclass('public."configuracao"') IS NOT NULL AS existe`)) as unknown as { existe: boolean }[];
  if (r?.existe) return (tabelaOk = true);
  if (!criar) return false;
  try {
    await db.execute(sql`CREATE TABLE IF NOT EXISTS "configuracao" ("chave" varchar(80) PRIMARY KEY, "valor" text NOT NULL, "atualizadoEm" timestamptz NOT NULL DEFAULT now(), "atualizadoPor" varchar(200))`);
    return (tabelaOk = true);
  } catch { return false; }
}
export async function ler(chave: string): Promise<{ valor: string; atualizadoEm: string; atualizadoPor: string | null } | null> {
  if (!(await temTabela())) return null;
  const db = (await getDb())!;
  const [r] = (await db.execute(sql`SELECT "valor", "atualizadoEm", "atualizadoPor" FROM "configuracao" WHERE "chave" = ${chave}`)) as unknown as { valor: string; atualizadoEm: unknown; atualizadoPor: string | null }[];
  return r ? { valor: r.valor, atualizadoEm: r.atualizadoEm instanceof Date ? r.atualizadoEm.toISOString() : String(r.atualizadoEm), atualizadoPor: r.atualizadoPor } : null;
}
export async function gravar(chave: string, valor: string, quem: string | null) {
  const db = (await getDb())!;
  await db.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${chave}, ${valor}, now(), ${quem})
    ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
}
export async function apagar(chave: string) {
  const db = (await getDb())!;
  await db.execute(sql`DELETE FROM "configuracao" WHERE "chave" = ${chave}`);
}

type ConfigIA = { token: string | null; origem: "tela" | "ambiente" | null; modelo: string; ativo: boolean; atualizadoEm?: string; atualizadoPor?: string | null };
let _cache: { quando: number; cfg: ConfigIA } | null = null;
export async function configIA(): Promise<ConfigIA> {
  if (_cache && Date.now() - _cache.quando < 60_000) return _cache.cfg;
  let cfg: ConfigIA = { token: null, origem: null, modelo: MODELO_PADRAO, ativo: false };
  try {
    const t = await ler("gemini.token");
    const m = await ler("gemini.modelo");
    const a = await ler("gemini.ativo");
    const token = t ? decifrar(t.valor) : null;
    if (token) cfg = { token, origem: "tela", modelo: m?.valor || MODELO_PADRAO, ativo: a ? a.valor === "1" : true, atualizadoEm: t!.atualizadoEm, atualizadoPor: t!.atualizadoPor };
  } catch (e) { console.error("[ia] configuração:", (e as Error).message); }
  if (!cfg.token && process.env.GEMINI_API_KEY?.trim()) cfg = { token: process.env.GEMINI_API_KEY.trim(), origem: "ambiente", modelo: process.env.GEMINI_MODELO?.trim() || MODELO_PADRAO, ativo: true };
  _cache = { quando: Date.now(), cfg };
  return cfg;
}
const limparCache = () => { _cache = null; };

// ── Chamadas ao Gemini ──
async function chamar(url: string, token: string, init?: RequestInit, ms = 25_000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { ...init, headers: { "x-goog-api-key": token, "Content-Type": "application/json", ...(init?.headers ?? {}) }, signal: ctl.signal });
    const corpo = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = (corpo as any)?.error?.message ?? `erro ${r.status}`;
      throw new Error(r.status === 400 && /API key/i.test(msg) ? "Token inválido." : r.status === 403 ? "Token sem permissão para a API do Gemini." : r.status === 429 ? "Limite de uso do Gemini atingido. Tente mais tarde." : msg);
    }
    return corpo;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("O Gemini demorou demais para responder.");
    throw e;
  } finally { clearTimeout(t); }
}

export async function listarModelos(token: string): Promise<string[]> {
  const r = await chamar(`${API}/models?pageSize=200`, token) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  return (r.models ?? []).filter((m) => m.supportedGenerationMethods?.includes("generateContent") && /gemini/.test(m.name))
    .map((m) => m.name.replace(/^models\//, "")).sort((a, b) => b.localeCompare(a));
}

export async function perguntarGemini(pergunta: string, contexto: string, cfg?: ConfigIA): Promise<string> {
  const c = cfg ?? await configIA();
  if (!c.token) throw new Error("A IA não está configurada.");
  const r = await chamar(`${API}/models/${encodeURIComponent(c.modelo)}:generateContent`, c.token, {
    method: "POST",
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: contexto }] },
      contents: [{ role: "user", parts: [{ text: pergunta.slice(0, 1000) }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
    }),
  }) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const texto = r.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
  if (!texto) throw new Error("O Gemini não devolveu resposta.");
  return texto;
}

/** O que o Gemini sabe do sistema: páginas, regras e números gerais (sem dados pessoais). */
export async function contextoDoSistema(): Promise<string> {
  const { PAGINAS, REGRAS_TEXTO } = await import("./juliaConhecimento");
  const { hojeBahia } = await import("./juliaDia");
  const linhas: string[] = [
    "Você é a Júlia, assistente do sistema Gestão de RH (Gestão de Férias) de um grupo de empresas em Salvador/BA (Freire, Joanes, Solar e Sudoeste).",
    "Responda em português do Brasil, de forma curta, simples e sem termos técnicos, para o pessoal do RH. Escreva texto puro, sem markdown (sem asteriscos, sem #); para passos use 1., 2., 3.",
    "IMPORTANTE: você só conversa e explica; você NÃO executa nada no sistema. Nunca diga que fez, preparou, gravou ou alterou algo. Se pedirem uma alteração, diga que ainda não foi feita e mostre a frase exata para pedir à Júlia (ela mostra a prévia e grava no Confirmar) ou o caminho na tela.",
    "Use só as informações abaixo. Não invente números, nomes nem regras. Se a pergunta for sobre uma pessoa específica ou um dado que não está aqui,",
    "diga que você não tem esse dado e sugira perguntar à Júlia de forma direta (ex.: \"férias do João Silva\", \"aniversariantes de março\") ou abrir a página certa.",
    `Hoje é ${hojeBahia().split("-").reverse().join("/")}.`,
    "",
    "PÁGINAS DO SISTEMA:",
    ...PAGINAS.map((p) => `- ${p.nome} (${p.caminho}): ${p.texto}`),
    "",
    "REGRAS DO RH:",
    ...REGRAS_TEXTO.flatMap((r) => [`${r.titulo}:`, ...r.linhas.map(([a, b]) => `  - ${a}: ${b}`)]),
    "",
    "COMO PEDIR À JÚLIA (comandos que ela entende; quem pergunta \"como faço\" deve receber o passo a passo na tela e o comando pronto para pedir à Júlia):",
    ...(await import("./juliaConhecimento")).textoAjuda().linhas!.map((l) => `- ${l.rotulo}: ${l.valor}`),
    "Toda alteração pedida à Júlia mostra uma prévia e só é gravada quando a pessoa clica em Confirmar.",
  ];
  try {
    const db = (await getDb())!;
    const por = (await db.execute(sql`SELECT e."nome" AS empresa, c."status" AS status, COUNT(*)::int AS n FROM "colaboradores" c LEFT JOIN "empresas" e ON e."id" = c."empresaId" GROUP BY 1, 2`)) as unknown as { empresa: string | null; status: string; n: number }[];
    const ativos = por.filter((x) => x.status === "ativo");
    linhas.push("", "NÚMEROS GERAIS (hoje):", `- Colaboradores ativos: ${ativos.reduce((t, x) => t + x.n, 0)} (${ativos.map((x) => `${x.empresa ?? "sem empresa"}: ${x.n}`).join(", ")})`,
      `- Inativos no cadastro: ${por.filter((x) => x.status !== "ativo").reduce((t, x) => t + x.n, 0)}`);
    const setores = (await db.execute(sql`SELECT s."nome" AS setor, e."nome" AS empresa, COUNT(c."id")::int AS n FROM "setores" s LEFT JOIN "empresas" e ON e."id" = s."empresaId" LEFT JOIN "colaboradores" c ON c."setorId" = s."id" AND c."status" = 'ativo' GROUP BY 1, 2 ORDER BY 2, 1`)) as unknown as { setor: string; empresa: string | null; n: number }[];
    linhas.push(`- Setores (ativos por setor): ${setores.map((s) => `${s.setor}/${s.empresa ?? "—"}: ${s.n}`).join("; ")}`);
    const { carregarPendencias } = await import("./pendencias");
    const p = await carregarPendencias();
    linhas.push(`- Pendências agora: ${p.secoes.map((s) => `${s.titulo}: ${s.itens.length}`).join("; ")}`);
  } catch (e) { console.error("[ia] contexto:", (e as Error).message); }
  return linhas.join("\n");
}

/** O chat da Júlia mostra texto puro: tira a marcação (negrito, itálico, títulos, linhas) que a IA coloca. */
export function textoSimples(t: string): string {
  return t.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/(^|[\s(])\*([^*\n]+?)\*(?=[\s).,:;!?]|$)/g, "$1$2")
    .replace(/^#{1,6}\s*/gm, "").replace(/^\s*[-*]\s+/gm, "• ").replace(/^\s*-{3,}\s*$/gm, "").replace(/`([^`]+)`/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
}

/** Usada pela Júlia quando ela mesma não entendeu a pergunta. Devolve null se a IA não estiver ligada. */
export async function responderComGemini(pergunta: string): Promise<{ titulo: string; texto: string } | null> {
  const cfg = await configIA();
  if (!cfg.token || !cfg.ativo) return null;
  try {
    const texto = await perguntarGemini(pergunta, await contextoDoSistema(), cfg);
    return { titulo: "✨ Resposta da IA (Gemini)", texto: textoSimples(texto) };
  } catch (e) {
    console.error("[ia] Gemini:", (e as Error).message);
    return { titulo: "IA indisponível", texto: `Não entendi a pergunta e o Gemini não respondeu agora (${(e as Error).message}).` };
  }
}

const finalDo = (t: string) => `••••${t.slice(-4)}`;
export const iaRouter = router({
  status: protectedProcedure.query(async ({ ctx }) => {
    soAdmin(ctx);
    const cfg = await configIA();
    return { configurado: !!cfg.token, origem: cfg.origem, final: cfg.token ? finalDo(cfg.token) : null, modelo: cfg.modelo, ativo: cfg.ativo,
      atualizadoEm: cfg.atualizadoEm ?? null, atualizadoPor: cfg.atualizadoPor ?? null, tabela: await temTabela(), modeloPadrao: MODELO_PADRAO };
  }),
  /** Testa um token (o novo digitado ou o guardado) e devolve os modelos que ele pode usar. */
  testar: protectedProcedure.input(z.object({ token: z.string().trim().max(300).optional(), modelo: z.string().trim().max(80).optional() })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    const token = input.token || (await configIA()).token;
    if (!token) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o token." });
    try {
      const modelos = await listarModelos(token);
      const modelo = input.modelo || (await configIA()).modelo;
      const resposta = await perguntarGemini("Responda só: OK, conectado.", "Responda em português.", { token, origem: null, modelo, ativo: true });
      return { ok: true, modelos, resposta };
    } catch (e) {
      throw new TRPCError({ code: "BAD_REQUEST", message: (e as Error).message });
    }
  }),
  salvar: protectedProcedure.input(z.object({
    token: z.string().trim().min(20, "Token muito curto").max(300).optional(),
    modelo: z.string().trim().regex(/^[a-z0-9.\-]+$/, "Modelo inválido").max(80),
    ativo: z.boolean(),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    if (!(await temTabela(true))) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Falta criar a tabela \"configuracao\" no banco (migração 20261204_configuracao.sql)." });
    const quem = (ctx as Ctx).systemUser?.nome ?? null;
    if (input.token) await gravar("gemini.token", cifrar(input.token), quem);
    else if (!(await ler("gemini.token"))) throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o token." });
    await gravar("gemini.modelo", input.modelo, quem);
    await gravar("gemini.ativo", input.ativo ? "1" : "0", quem);
    limparCache();
    return { ok: true };
  }),
  remover: protectedProcedure.mutation(async ({ ctx }) => {
    soAdmin(ctx);
    if (await temTabela()) { await apagar("gemini.token"); await apagar("gemini.modelo"); await apagar("gemini.ativo"); }
    limparCache();
    return { ok: true };
  }),
});
