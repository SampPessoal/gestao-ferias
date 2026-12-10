// Zorya › Folha (espelho de ponto): o que o RH registrou no Zorya em cada dia — abono do dia ou de horas,
// observação, feriado, folga, ausência. A API oficial do Zorya não traz isso; vem da tela "Ajustes da folha"
// (lida no navegador do RH, com a sessão dele) e é importada pela página /zorya/importar-folha.
// Fica guardado por cadastro do Zorya (idfuncionario) na tabela "configuracao", só os dias que importam:
// dias COM batida que têm algo registrado (abono, observação, feriado, folga, ausência).
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { temTabela } from "./configIA";

/** Um dia da folha do Zorya. j = jornada do dia (ex.: "FERIADO NATAL", "(DIA ABONADO PARCIALMENTE)"); o = observação;
 *  a = abono ("dia" ou "horas", com h = horas abonadas); au = ausência; n = batidas que o Zorya mostra. */
export type DiaFolha = { j?: string; o?: string; a?: "dia" | "horas"; h?: string; au?: string; n?: number };
type Folha = { atualizadoEm: string; desde: string; ate: string; nome?: string; dias: Record<string, DiaFolha> };

const PREFIXO = "zoryaFolha:";
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const diaSchema = z.object({
  j: z.string().max(120).optional(), o: z.string().max(500).optional(), a: z.enum(["dia", "horas"]).optional(),
  h: z.string().max(10).optional(), au: z.string().max(200).optional(), n: z.number().int().min(0).max(50).optional(),
});

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { role?: string } | null };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores podem importar a folha do Zorya." });
}

/** Folhas guardadas dos cadastros do Zorya pedidos. */
export async function lerFolhas(cadastros: string[]): Promise<Map<string, Folha>> {
  const out = new Map<string, Folha>();
  const ids = Array.from(new Set(cadastros.filter(Boolean)));
  if (!ids.length || !(await temTabela())) return out;
  const db = (await getDb())!;
  const linhas = (await db.execute(sql`SELECT "chave", "valor" FROM "configuracao" WHERE "chave" IN (${sql.join(ids.map((i) => sql`${PREFIXO + i}`), sql`, `)})`)) as unknown as { chave: string; valor: string }[];
  for (const l of linhas) { try { out.set(l.chave.slice(PREFIXO.length), JSON.parse(l.valor) as Folha); } catch { /* ignora valor quebrado */ } }
  return out;
}

/**
 * O que o Zorya diz do dia: se o dia já está resolvido lá (abonado, feriado, folga, ausência ou com observação),
 * devolve o motivo para mostrar no lugar de "falta bater".
 */
export function justificativa(d: DiaFolha | undefined): string | null {
  if (!d) return null;
  const obs = d.o?.trim() ? ` — ${d.o.trim()}` : "";
  const j = (d.j ?? "").trim();
  if (d.a === "dia") return `Dia abonado no Zorya${obs}`;
  if (d.a === "horas") return `Abonado parcialmente no Zorya (${d.h ?? "horas"})${obs}`;
  if (d.au?.trim()) return `${d.au.trim()}${obs}`;
  if (/FERIADO/i.test(j)) return `${j.replace(/\s+/g, " ")}${obs}`;
  if (/FOLGA/i.test(j)) return `${j.replace(/\s+/g, " ")} (trabalhou na folga)${obs}`;
  if (/ATEST|F[ÉE]RIAS|AFAST|LICEN/i.test(j)) return `${j.replace(/\s+/g, " ")}${obs}`;
  if (obs) return `Observação no Zorya${obs}`;
  return null;
}

export const zoryaFolhaRouter = router({
  /** Recebe a folha lida do Zorya (lotes de pessoas) e guarda. Substitui o período enviado de cada pessoa. */
  importar: protectedProcedure.input(z.object({
    pessoas: z.array(z.object({
      idfuncionario: z.string().regex(/^\d{1,12}$/), nome: z.string().max(200).optional(),
      desde: dataISO, ate: dataISO, dias: z.record(dataISO, diaSchema),
    })).min(1).max(60),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    if (!(await temTabela(true))) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Tabela de configuração indisponível." });
    const atuais = await lerFolhas(input.pessoas.map((p) => p.idfuncionario));
    const db = (await getDb())!;
    const quem = (ctx as Ctx).systemUser?.nome ?? null;
    let dias = 0;
    for (const p of input.pessoas) {
      const velho = atuais.get(p.idfuncionario);
      // mantém o que está fora do período enviado; o período enviado vem inteiro do Zorya
      const manter = Object.fromEntries(Object.entries(velho?.dias ?? {}).filter(([d]) => d < p.desde || d > p.ate));
      const folha: Folha = {
        atualizadoEm: new Date().toISOString(), nome: p.nome ?? velho?.nome,
        desde: velho?.desde && velho.desde < p.desde ? velho.desde : p.desde, ate: velho?.ate && velho.ate > p.ate ? velho.ate : p.ate,
        dias: { ...manter, ...p.dias },
      };
      dias += Object.keys(p.dias).length;
      await db.execute(sql`INSERT INTO "configuracao" ("chave", "valor", "atualizadoEm", "atualizadoPor") VALUES (${PREFIXO + p.idfuncionario}, ${JSON.stringify(folha)}, now(), ${quem})
        ON CONFLICT ("chave") DO UPDATE SET "valor" = EXCLUDED."valor", "atualizadoEm" = now(), "atualizadoPor" = EXCLUDED."atualizadoPor"`);
    }
    return { pessoas: input.pessoas.length, dias };
  }),

  /** Resumo do que está guardado. */
  status: protectedProcedure.query(async () => {
    if (!(await temTabela())) return { pessoas: 0, dias: 0, atualizadoEm: null as string | null };
    const db = (await getDb())!;
    const [r] = (await db.execute(sql`SELECT count(*)::int AS n, max("atualizadoEm") AS quando FROM "configuracao" WHERE "chave" LIKE ${PREFIXO + "%"}`)) as unknown as { n: number; quando: unknown }[];
    return { pessoas: Number(r?.n ?? 0), dias: 0, atualizadoEm: r?.quando ? (r.quando instanceof Date ? r.quando.toISOString() : String(r.quando)) : null };
  }),
});
