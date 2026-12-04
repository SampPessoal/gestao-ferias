// Perguntas que a Júlia não entendeu: guardadas para o RH ver e para ensinar a Júlia depois.
// Grava na tabela "juliaPergunta" quando ela existir (migração 20261204_julia_pergunta.sql);
// até lá, guarda as últimas 300 na memória do servidor (somem se o servidor reiniciar).
import { sql } from "drizzle-orm";
import { getDb } from "./db";

export type PerguntaNaoEntendida = { pergunta: string; resposta: string; usuario: string | null; quando: string };
const MEMORIA: PerguntaNaoEntendida[] = [];
let tabela: boolean | null = null;

/** A resposta mostra que ela não entendeu? */
export function naoEntendeu(texto: string | undefined | null): boolean {
  return /^(Não entendi|Não encontrei ninguém com)/.test(texto ?? "");
}

async function temTabela(): Promise<boolean> {
  if (tabela !== null) return tabela;
  const db = await getDb();
  if (!db) return false;
  try {
    const [r] = (await db.execute(sql`SELECT to_regclass('public."juliaPergunta"') IS NOT NULL AS existe`)) as unknown as { existe: boolean }[];
    tabela = !!r?.existe;
  } catch { tabela = false; }
  return tabela;
}

export async function guardarNaoEntendida(pergunta: string, resposta: string, usuario: string | null) {
  const item = { pergunta: pergunta.slice(0, 500), resposta: resposta.slice(0, 300), usuario, quando: new Date().toISOString() };
  MEMORIA.unshift(item);
  if (MEMORIA.length > 300) MEMORIA.length = 300;
  try {
    if (await temTabela()) {
      const db = (await getDb())!;
      await db.execute(sql`INSERT INTO "juliaPergunta" ("pergunta", "resposta", "usuario") VALUES (${item.pergunta}, ${item.resposta}, ${usuario})`);
    }
  } catch (e) { console.error("[julia] pergunta não gravada", e); }
}

export async function listarNaoEntendidas(limite = 200): Promise<{ salvasNoBanco: boolean; itens: PerguntaNaoEntendida[] }> {
  if (await temTabela()) {
    const db = (await getDb())!;
    const r = (await db.execute(sql`SELECT "pergunta", "resposta", "usuario", "criadoEm" AS quando FROM "juliaPergunta" ORDER BY "id" DESC LIMIT ${limite}`)) as unknown as { pergunta: string; resposta: string; usuario: string | null; quando: unknown }[];
    return { salvasNoBanco: true, itens: r.map((x) => ({ ...x, quando: x.quando instanceof Date ? x.quando.toISOString() : String(x.quando) })) };
  }
  return { salvasNoBanco: false, itens: MEMORIA.slice(0, limite) };
}
