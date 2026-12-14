// Painel de indicadores (People Analytics): quadro, rotatividade, absenteísmo, horas extras por setor,
// custo de benefícios por colaborador, tempo de casa e motivos de saída — mês a mês, últimos 12 meses.
import { sql } from "drizzle-orm";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { hojeBahia, somarDias } from "./juliaDia";
import { serieMensal, tempoDeCasa, ultimosMeses, ativoEm, type ColabIndicador, type MesIndicador } from "../shared/indicadores";
import { cargaPrevista, extrasPorMes } from "../shared/vigiaJornada";
import { normalizarNome } from "../shared/zorya";

export type PainelIndicadores = {
  hoje: string;
  meses: MesIndicador[];
  tempoCasa: ReturnType<typeof tempoDeCasa>;
  porEmpresa: { empresa: string; ativos: number }[];
  horasExtras: { meses: string[]; setores: { setor: string; pessoas: number; minutos: number[] }[] };
  custo: { mes: string; total: number; porColaborador: number; ativos: number } | null;
  motivos: { motivo: string; pessoas: number }[];
  avisos: string[];
};

const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const somaObj = (o: Record<string, number> | undefined) => Object.values(o ?? {}).reduce((a, b) => a + num(b), 0);

let _cache: { quando: number; dados: PainelIndicadores } | null = null;

export async function montarPainel(forcar = false): Promise<PainelIndicadores> {
  if (!forcar && _cache && Date.now() - _cache.quando < 10 * 60_000) return _cache.dados;
  const db = (await getDb())!;
  const hoje = hojeBahia();
  const meses = ultimosMeses(hoje, 12);
  const desde = `${meses[0]}-01`;
  const avisos: string[] = [];

  const [colabs, ats, fer] = await Promise.all([
    db.execute(sql`SELECT c."id", c."status", to_char(c."admissao", 'YYYY-MM-DD') AS admissao, to_char(c."dataDemissao", 'YYYY-MM-DD') AS "dataDemissao",
      e."nome" AS empresa, s."nome" AS setor FROM "colaboradores" c LEFT JOIN "empresas" e ON e."id" = c."empresaId" LEFT JOIN "setores" s ON s."id" = c."setorId"`) as unknown as Promise<ColabIndicador[]>,
    db.execute(sql`SELECT "colaboradorId", to_char("dataInicio", 'YYYY-MM-DD') AS "dataInicio", "diasAfastamento" AS dias FROM "atestados" WHERE "dataInicio" >= ${desde}::date`) as unknown as Promise<{ colaboradorId: number; dataInicio: string; dias: number }[]>,
    db.execute(sql`SELECT to_char("data", 'YYYY-MM-DD') AS data, "recorrente" FROM "feriados" WHERE "ativo" = true AND "tipo" = 'nacional'`).catch(() => []) as unknown as Promise<{ data: string; recorrente: boolean }[]>,
  ]);
  const porId = new Map(colabs.map((c) => [Number(c.id), c]));
  const anos = Array.from(new Set(meses.map((m) => m.slice(0, 4))));
  const feriados = new Set<string>(fer.flatMap((f) => (f.recorrente ? anos.map((a) => `${a}${f.data.slice(4)}`) : [f.data])));

  // Faltas sem justificativa (folha do Zorya guardada)
  const faltasPorMes = new Map<string, number>();
  try {
    const { cadastrosGuardados, lerFolhas, semNenhumPonto } = await import("./zoryaFolha");
    const { ligarColaboradores } = await import("./zorya");
    const cads = await cadastrosGuardados();
    const ligados = await ligarColaboradores(cads.map((c) => c.nome));
    const folhas = await lerFolhas(cads.map((c) => c.id));
    for (const c of cads) {
      const id = ligados.get(normalizarNome(c.nome))?.id;
      const colab = id ? porId.get(id) : undefined;
      const f = folhas.get(c.id);
      if (!colab || !f) continue;
      for (const [dia, d] of Object.entries(f.dias ?? {})) {
        if (dia < desde || dia > hoje || !semNenhumPonto(d) || !ativoEm(colab, dia)) continue;
        faltasPorMes.set(dia.slice(0, 7), (faltasPorMes.get(dia.slice(0, 7)) ?? 0) + 1);
      }
    }
  } catch (e) { avisos.push(`Faltas do Zorya indisponíveis: ${(e as Error).message}`); }

  const serie = serieMensal({ meses, hoje, colabs, atestados: ats.map((a) => ({ ...a, dias: num(a.dias) })), faltasPorMes, feriados });

  // Ativos por empresa
  const contEmp = new Map<string, number>();
  for (const c of colabs) if (c.status === "ativo") contEmp.set(c.empresa ?? "Sem empresa", (contEmp.get(c.empresa ?? "Sem empresa") ?? 0) + 1);

  // Horas extras por setor (últimos 4 meses, pelas batidas guardadas)
  const mesesHE = meses.slice(-4);
  const setoresHE = new Map<string, { pessoas: Set<number>; minutos: number[] }>();
  try {
    const { batidasGuardadas, jornadasDosAtivos } = await import("./jornada");
    const [{ mapa, info }, batidas] = await Promise.all([jornadasDosAtivos(), batidasGuardadas(`${mesesHE[0]}-01`, somarDias(hoje, -1))]);
    for (const [id, dias] of Array.from(batidas.entries())) {
      const a = info.get(id);
      if (!a) continue;
      const ex = extrasPorMes(dias, cargaPrevista(mapa.get(id)), mapa.get(id)?.intervalo ?? null);
      const setor = a.setor ?? "Sem setor";
      const s = setoresHE.get(setor) ?? { pessoas: new Set<number>(), minutos: mesesHE.map(() => 0) };
      s.pessoas.add(id);
      mesesHE.forEach((m, i) => { s.minutos[i] += ex.get(m) ?? 0; });
      setoresHE.set(setor, s);
    }
  } catch (e) { avisos.push(`Horas extras indisponíveis: ${(e as Error).message}`); }

  // Custo de benefícios do mês ÷ ativos (mesma conta da tela Custos do Mês)
  let custo: PainelIndicadores["custo"] = null;
  try {
    const { fixos, vrvt, bonusPagos } = await import("./custos");
    const [y, m] = hoje.split("-").map(Number);
    const [f, v, b] = await Promise.all([fixos(), vrvt(y, m), bonusPagos(y, m)]);
    const total = Math.round((Object.values(f).reduce((t, o) => t + somaObj(o as Record<string, number>), 0) + somaObj(v.vr) + somaObj(v.vt) + somaObj(v.auxVeiculoCaju) + somaObj(b)) * 100) / 100;
    const ativos = colabs.filter((c) => c.status === "ativo").length;
    custo = { mes: hoje.slice(0, 7), total, ativos, porColaborador: ativos ? Math.round((total / ativos) * 100) / 100 : 0 };
  } catch (e) { avisos.push(`Custos indisponíveis: ${(e as Error).message}`); }

  // Motivos de saída (últimos 12 meses)
  let motivos: PainelIndicadores["motivos"] = [];
  try {
    const { lerTodosDesligamentos } = await import("./desligamento");
    const { rotuloMotivo } = await import("../shared/desligamento");
    const todos = await lerTodosDesligamentos();
    const cont = new Map<string, number>();
    for (const c of colabs) {
      if (c.status === "ativo" || !c.dataDemissao || c.dataDemissao < desde) continue;
      const r = rotuloMotivo(todos.get(Number(c.id))?.motivo);
      cont.set(r, (cont.get(r) ?? 0) + 1);
    }
    motivos = Array.from(cont.entries()).map(([motivo, pessoas]) => ({ motivo, pessoas })).sort((a, b) => b.pessoas - a.pessoas);
  } catch (e) { avisos.push(`Motivos indisponíveis: ${(e as Error).message}`); }

  const dados: PainelIndicadores = {
    hoje, meses: serie, tempoCasa: tempoDeCasa(colabs, hoje),
    porEmpresa: Array.from(contEmp.entries()).map(([empresa, ativos]) => ({ empresa, ativos })).sort((a, b) => b.ativos - a.ativos),
    horasExtras: { meses: mesesHE, setores: Array.from(setoresHE.entries()).map(([setor, s]) => ({ setor, pessoas: s.pessoas.size, minutos: s.minutos })).filter((s) => s.minutos.some((x) => x > 0)).sort((a, b) => b.minutos.at(-2)! - a.minutos.at(-2)!) },
    custo, motivos, avisos,
  };
  _cache = { quando: Date.now(), dados };
  return dados;
}

export const indicadoresRouter = router({
  painel: protectedProcedure.input(z.object({ atualizar: z.boolean().optional() }).optional()).query(({ input }) => montarPainel(!!input?.atualizar)),
});
