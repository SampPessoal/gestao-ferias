// Jornadas de trabalho e pontualidade (a partir das batidas do Zorya guardadas em "zoryaMarcacao").
// A jornada vem do cadastro (Registro de Empregado: jornadaEntrada/jornadaSaida/jornadaIntervalo);
// quando estiver em branco, usa uma jornada estimada pelo histórico de batidas (marcada como "estimada").
import { sql } from "drizzle-orm";
import { batidasDoDia, repetidas } from "../shared/zorya";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { hojeBahia, somarDias } from "./juliaDia";
import { avaliarDia, estimarJornada, jornadaDoCadastro, juntarTurnoNoturno, paraHora, paraMin, TOLERANCIA_MIN, type Avaliacao, type Jornada } from "../shared/jornada";

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { role?: string } | null };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}

type Ativo = { id: number; nome: string; empresa: string | null; setor: string | null; jornadaEntrada: string | null; jornadaSaida: string | null; jornadaIntervalo: string | null; vinculo: string | null };

async function ativos(): Promise<Ativo[]> {
  const db = (await getDb())!;
  return (await db.execute(sql`SELECT c."id", c."nome", e."nome" AS empresa, s."nome" AS setor, c."jornadaEntrada", c."jornadaSaida", c."jornadaIntervalo", c."vinculo"
    FROM "colaboradores" c LEFT JOIN "empresas" e ON e."id" = c."empresaId" LEFT JOIN "setores" s ON s."id" = c."setorId"
    WHERE c."status" = 'ativo' ORDER BY c."nome"`)) as unknown as Ativo[];
}

/** Batidas válidas guardadas, por colaborador e dia: Map<id, Map<data, horas[]>>. */
/** Batidas lançadas manualmente (solicitação de ajuste aprovada no Zorya): "id|data|hora". */
const _manuais = new Set<string>();
/** Batidas que o Zorya conta mas vieram repetidas no mesmo minuto: "id|data" → horários repetidos. */
const _repetidas = new Map<string, { hora: string; vezes: number }[]>();
export async function batidasGuardadas(inicio: string, fim: string, ids?: number[]): Promise<Map<number, Map<string, string[]>>> {
  const mapa = new Map<number, Map<string, string[]>>();
  const db = (await getDb())!;
  const [t] = (await db.execute(sql`SELECT to_regclass('public."zoryaMarcacao"') IS NOT NULL AS existe`)) as unknown as { existe: boolean }[];
  if (!t?.existe) return mapa;
  const filtro = ids?.length ? sql` AND "colaboradorId" IN (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})` : sql``;
  const linhas = (await db.execute(sql`SELECT "colaboradorId" AS id, "idfuncionario" AS cad, to_char("data", 'YYYY-MM-DD') AS data, "hora", "origem"
    FROM "zoryaMarcacao" WHERE "colaboradorId" IS NOT NULL AND "status" = true AND "data" BETWEEN ${inicio}::date AND ${fim}::date${filtro}
    ORDER BY "hora"`)) as unknown as { id: number; cad: string; data: string; hora: string; origem: number | null }[];
  // Junta por pessoa › dia › cadastro do Zorya; depois aplica a regra única (repetidas contam 1 vez; recadastro vale um só)
  const brutos = new Map<string, { id: number; data: string; porCad: Map<string, string[]> }>();
  for (const l of linhas) {
    const h = String(l.hora).slice(0, 5);
    if (Number(l.origem) === 4) _manuais.add(`${l.id}|${l.data}|${h}`);
    const k = `${l.id}|${l.data}`;
    const b = brutos.get(k) ?? { id: Number(l.id), data: l.data, porCad: new Map<string, string[]>() };
    b.porCad.set(String(l.cad), [...(b.porCad.get(String(l.cad)) ?? []), h]);
    brutos.set(k, b);
  }
  for (const b of Array.from(brutos.values())) {
    const escolha = batidasDoDia(Array.from(b.porCad.entries()).map(([cadastro, hs]) => ({ cadastro, horas: hs })));
    const { horas } = escolha;
    const rep = repetidas(escolha.cadastro ? b.porCad.get(escolha.cadastro) ?? [] : Array.from(b.porCad.values()).flat());
    if (rep.length) _repetidas.set(`${b.id}|${b.data}`, rep); else _repetidas.delete(`${b.id}|${b.data}`);
    const p = mapa.get(b.id) ?? new Map<string, string[]>();
    p.set(b.data, horas);
    mapa.set(b.id, p);
  }
  return mapa;
}

/**
 * Dias da pessoa no período, já com o turno da noite juntado (batidas da manhã vão para o turno da véspera).
 * Quem chama carrega um dia a mais no fim (a saída do último turno da noite cai no dia seguinte).
 */
function diasNoPeriodo(dias: Map<string, string[]> | undefined, j: Jornada | null, inicio: string, fim: string): Map<string, string[]> | undefined {
  if (!dias) return dias;
  const juntos = juntarTurnoNoturno(dias, j, (d) => somarDias(d, -1));
  return new Map(Array.from(juntos.entries()).filter(([d]) => d >= inicio && d <= fim));
}
/** "25:00" (01:00 do dia seguinte, no turno da noite) → chave da batida original, para achar ajuste manual. */
const chaveBatida = (id: number, data: string, h: string) => {
  const m = paraMin(h) ?? 0;
  return m >= 24 * 60 ? `${id}|${somarDias(data, 1)}|${paraHora(m)}` : `${id}|${data}|${h}`;
};
/** Para mostrar: "25:00" → "01:00 (+1)". */
const mostrarHora = (h: string) => ((paraMin(h) ?? 0) >= 24 * 60 ? `${paraHora(paraMin(h)!)} (+1)` : h);

let _cacheJornadas: { quando: number; mapa: Map<number, Jornada | null>; info: Map<number, Ativo> } | null = null;
/** Jornada de cada ativo (cadastro; senão estimada pelos últimos 45 dias). Cache de 10 min. */
export async function jornadasDosAtivos(forcar = false): Promise<{ mapa: Map<number, Jornada | null>; info: Map<number, Ativo> }> {
  if (!forcar && _cacheJornadas && Date.now() - _cacheJornadas.quando < 10 * 60_000) return _cacheJornadas;
  const hoje = hojeBahia();
  const [lista, hist] = await Promise.all([ativos(), batidasGuardadas(somarDias(hoje, -45), somarDias(hoje, -1))]);
  const mapa = new Map<number, Jornada | null>();
  const info = new Map<number, Ativo>();
  for (const a of lista) {
    info.set(a.id, a);
    const cad = jornadaDoCadastro(a.jornadaEntrada, a.jornadaSaida, a.jornadaIntervalo);
    mapa.set(a.id, cad ?? estimarJornada(Array.from(hist.get(a.id)?.values() ?? []).map((horas) => ({ horas }))));
  }
  _cacheJornadas = { quando: Date.now(), mapa, info };
  return _cacheJornadas;
}
export const limparCacheJornadas = () => { _cacheJornadas = null; };

const periodo = z.object({ inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), fim: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

export const jornadaRouter = router({
  /** Resumo de pontualidade por colaborador no período (dias passados, pela cópia guardada; hoje fica na aba "Hoje"). */
  listar: protectedProcedure.input(periodo).query(async ({ input }) => {
    if (input.fim < input.inicio) throw new TRPCError({ code: "BAD_REQUEST", message: "A data final é anterior à inicial." });
    const hoje = hojeBahia();
    const fim = input.fim >= hoje ? somarDias(hoje, -1) : input.fim;
    const [{ mapa, info }, hist] = await Promise.all([jornadasDosAtivos(true), fim >= input.inicio ? batidasGuardadas(input.inicio, somarDias(fim, 1)) : Promise.resolve(new Map())]);
    const linhas = Array.from(info.values()).map((a) => {
      const j = mapa.get(a.id) ?? null;
      const dias = diasNoPeriodo(hist.get(a.id) as Map<string, string[]> | undefined, j, input.inicio, fim);
      const r = { dias: 0, foraJornada: 0, atrasos: 0, minAtraso: 0, adiantados: 0, saidasAntes: 0, minSaidaAntes: 0, saidasDepois: 0, minSaidaDepois: 0, incompletos: 0, ajustesManuais: 0, repetidas: 0, semEntrada: 0, semIntervalo: 0, semSaida: 0, intervaloLongo: 0, minTrabalhado: 0, minPrevisto: 0 };
      // Batidas repetidas contam para todos (com ou sem jornada definida)
      if (dias) for (const data of Array.from(dias.keys())) r.repetidas += (_repetidas.get(`${a.id}|${data}`) ?? []).length;
      if (dias && j) {
        for (const [data, horas] of Array.from(dias.entries())) {
          r.dias++;
          r.ajustesManuais += horas.filter((h) => _manuais.has(chaveBatida(a.id, data, h))).length;
          const av = avaliarDia(j, horas, { passado: true });
          if (av.faltas.length) r.incompletos++;
          if (av.faltas.includes("entrada")) r.semEntrada++;
          if (av.faltas.includes("intervalo") || av.faltas.includes("intervalo1")) r.semIntervalo++;
          if (av.faltas.includes("saida") || av.faltas.includes("saida_ou_extra")) r.semSaida++;
          if (av.entrada?.status === "atrasado") { r.atrasos++; r.minAtraso += av.entrada.min; }
          if (av.entrada?.status === "adiantado") r.adiantados++;
          if (av.entrada?.status === "fora_jornada") r.foraJornada++;
          if (av.saida?.status === "antes") { r.saidasAntes++; r.minSaidaAntes += av.saida.min; }
          if (av.saida?.status === "depois") { r.saidasDepois++; r.minSaidaDepois += av.saida.min; }
          if (av.intervalo && av.intervalo.excedeu > 0) r.intervaloLongo++;
          if (av.trabalhado != null) { r.minTrabalhado += av.trabalhado; r.minPrevisto += av.previsto; }
        }
      } else if (dias) r.dias = dias.size;
      return { id: a.id, nome: a.nome, empresa: a.empresa, setor: a.setor, vinculo: a.vinculo, jornada: j,
        cadastro: { entrada: a.jornadaEntrada, saida: a.jornadaSaida, intervalo: a.jornadaIntervalo }, ...r };
    });
    return { inicio: input.inicio, fim, tolerancia: TOLERANCIA_MIN, linhas };
  }),

  /** Dia a dia de um colaborador no período. */
  dias: protectedProcedure.input(periodo.extend({ colaboradorId: z.number().int().positive() })).query(async ({ input }) => {
    const { mapa } = await jornadasDosAtivos();
    const j = mapa.get(input.colaboradorId) ?? null;
    const hist = diasNoPeriodo((await batidasGuardadas(input.inicio, somarDias(input.fim, 1), [input.colaboradorId])).get(input.colaboradorId), j, input.inicio, input.fim) ?? new Map<string, string[]>();
    const hoje = hojeBahia();
    const dias = Array.from(hist.entries()).sort((a, b) => b[0].localeCompare(a[0])).map(([data, horas]) => {
      const agoraMin = paraMin(new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit", hour12: false })) ?? 0;
      const ordem = [...horas].sort((x, y) => (paraMin(x) ?? 0) - (paraMin(y) ?? 0));
      return { data, horas: ordem.map(mostrarHora), manuais: ordem.filter((h) => _manuais.has(chaveBatida(input.colaboradorId, data, h))).map(mostrarHora), repetidas: _repetidas.get(`${input.colaboradorId}|${data}`) ?? [], avaliacao: j ? avaliarDia(j, horas, { passado: data < hoje, agoraMin }) : (null as Avaliacao | null) };
    });
    return { jornada: j, tolerancia: TOLERANCIA_MIN, dias };
  }),

  /** Define a jornada no cadastro de um ou vários colaboradores (fica no Histórico, com desfazer). */
  salvar: protectedProcedure.input(z.object({
    ids: z.array(z.number().int().positive()).min(1).max(500),
    entrada: z.string().regex(/^\d{2}:\d{2}$/, "Hora de entrada inválida"),
    saida: z.string().regex(/^\d{2}:\d{2}$/, "Hora de saída inválida"),
    intervalo: z.string().max(10).nullable(),
  })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    // Saída antes da entrada = turno da noite (sai no dia seguinte, ex.: 19:00 às 07:00); igual não pode
    if ((paraMin(input.saida) ?? 0) === (paraMin(input.entrada) ?? 0)) throw new TRPCError({ code: "BAD_REQUEST", message: "A saída não pode ser no mesmo horário da entrada." });
    const H = await import("./juliaHistorico");
    const fotos = await H.fotografar([{ nome: "colaboradores", col: "id", ids: input.ids, colunas: ["id", "jornadaEntrada", "jornadaSaida", "jornadaIntervalo"] }]).catch(() => null);
    const db = (await getDb())!;
    const r = (await db.execute(sql`UPDATE "colaboradores" SET "jornadaEntrada" = ${input.entrada}, "jornadaSaida" = ${input.saida}, "jornadaIntervalo" = ${input.intervalo || null}
      WHERE "id" IN (${sql.join(input.ids.map((i) => sql`${i}`), sql`, `)}) RETURNING "id", "nome"`)) as unknown as { id: number; nome: string }[];
    if (r.length && fotos) await H.registrar("jornada", r, fotos, (ctx as Ctx).systemUser?.nome ?? null, `${input.entrada}–${input.saida}${input.intervalo ? `, intervalo ${input.intervalo}` : ""}`);
    limparCacheJornadas();
    return { atualizados: r.length };
  }),
});
