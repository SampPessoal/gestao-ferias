// Zorya › Pontos a corrigir: para UM colaborador, busca no Zorya (desde 2017, quando começou o uso) os dias em que
// ele bateu só parte do ponto (esqueceu entrada, almoço ou saída), e os dias de trabalho em que não bateu nenhum
// ponto (pela folha do Zorya: escala do dia sem batida, sem abono/atestado). Folga, férias e feriado não entram.
// O cliente chama um mês por vez (o Zorya não aguenta períodos longos) e vai mostrando o progresso.
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { hojeBahia, somarDias } from "./juliaDia";
import { buscarRegistros, configZorya, ligarColaboradores } from "./zorya";
import { jornadasDosAtivos } from "./jornada";
import { cadastrosGuardados, justificativa, lerFolhas, semNenhumPonto, type DiaFolha } from "./zoryaFolha";
import { costumeDoPeriodo, ehNoturna, faltandoNoDia, jornadaDoCadastro, juntarMadrugada, juntarTurnoNoturno, paraHora, type ItemCorrecao, type Jornada } from "../shared/jornada";
import { batidasDoDia, normalizarNome, repetidas, separarDataHora, textoRepetida } from "../shared/zorya";

/** Primeiro dia com batidas no Zorya (FREIRE começou em out/2017; as outras em nov/2017). */
export const INICIO_ZORYA = "2017-10-01";
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

type Colab = { id: number; nome: string; empresa: string | null; setor: string | null; admissao: string | null; jornadaEntrada: string | null; jornadaSaida: string | null; jornadaIntervalo: string | null };
async function colaborador(id: number): Promise<Colab> {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível." });
  const [c] = (await db.execute(sql`SELECT c."id", c."nome", e."nome" AS empresa, s."nome" AS setor, to_char(c."admissao", 'YYYY-MM-DD') AS admissao,
      c."jornadaEntrada", c."jornadaSaida", c."jornadaIntervalo"
    FROM "colaboradores" c LEFT JOIN "empresas" e ON e."id" = c."empresaId" LEFT JOIN "setores" s ON s."id" = c."setorId" WHERE c."id" = ${id}`)) as unknown as Colab[];
  if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Colaborador não encontrado." });
  return c;
}

export const pontosCorrigirRouter = router({
  /** Dados do colaborador para montar a busca: jornada usada, empresa no Zorya e período sugerido. */
  preparar: protectedProcedure.input(z.object({ colaboradorId: z.number().int().positive() })).query(async ({ input }) => {
    const c = await colaborador(input.colaboradorId);
    const cfg = await configZorya();
    const emp = cfg.empregadores.find((e) => normalizarNome(e.nome) === normalizarNome(c.empresa ?? ""));
    const { mapa } = await jornadasDosAtivos();
    const j = jornadaDoCadastro(c.jornadaEntrada, c.jornadaSaida, c.jornadaIntervalo) ?? mapa.get(c.id) ?? null;
    const desde = c.admissao && c.admissao > INICIO_ZORYA ? c.admissao : INICIO_ZORYA;
    return {
      id: c.id, nome: c.nome, empresa: c.empresa, setor: c.setor, admissao: c.admissao, jornada: j,
      empregador: emp ? { id: emp.id, nome: emp.nome } : null,
      empregadores: cfg.empregadores.map((e) => ({ id: e.id, nome: e.nome })),
      desde, ate: somarDias(hojeBahia(), -1), inicioZorya: INICIO_ZORYA,
    };
  }),

  /** Um pedaço do período (até 62 dias): os dias em que o colaborador bateu parte do ponto. */
  trecho: protectedProcedure.input(z.object({
    colaboradorId: z.number().int().positive(), inicio: data, fim: data,
    empregadores: z.array(z.string().min(10)).min(1).max(10),
    /** Jornada do cadastro/estimada: só usada nos meses sem dias completos para tirar o costume. */
    jornada: z.object({ entrada: z.string(), saida: z.string(), intervalo: z.number().nullable() }).nullable(),
  })).query(async ({ input }) => {
    if (somarDias(input.inicio, 62) < input.fim) throw new TRPCError({ code: "BAD_REQUEST", message: "Trecho maior que 62 dias." });
    const cfg = await configZorya();
    if (!cfg.token) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A integração com o Zorya não está configurada." });
    const hoje = hojeBahia();
    const fim = input.fim >= hoje ? somarDias(hoje, -1) : input.fim;
    // Turno da noite: a saída do último turno cai no dia seguinte, então busca um dia a mais
    const noturna = ehNoturna(input.jornada);
    const fimBusca = noturna ? somarDias(fim, 1) : fim;
    if (fim < input.inicio) return { dias: [], justificados: [] as { data: string; horas: string[]; motivo: string; itens: ItemCorrecao[] }[], folha: null as { atualizadoEm: string; desde: string; ate: string } | null, diasComPonto: 0, costume: null as string | null, costumeFonte: null as "batidas" | "jornada" | null, nomeZorya: null as string | null };

    // Um empregador por chamada (o Zorya recusa vários juntos)
    const dados = [];
    for (const e of input.empregadores) {
      try { dados.push(...(await buscarRegistros(cfg.token, [e], input.inicio, fimBusca, 60_000))); }
      catch (err) { throw new TRPCError({ code: "BAD_GATEWAY", message: `O Zorya não respondeu para ${input.inicio.slice(5, 7)}/${input.inicio.slice(0, 4)}: ${(err as Error).message}` }); }
    }
    // Liga pelo nome (regra do sistema) e fica só com as batidas deste colaborador
    const mapa = await ligarColaboradores(dados.map((d) => d.nome ?? ""));
    const meus = dados.filter((d) => mapa.get(normalizarNome(d.nome ?? ""))?.id === input.colaboradorId);
    // Por dia e por cadastro do Zorya (a mesma pessoa pode ter sido recadastrada): só as consideradas
    const brutos = new Map<string, Map<string, string[]>>();
    const manuaisDia = new Map<string, Set<string>>();
    for (const p of meus) for (const r of p.registros) {
      if (!r.status) continue; // desconsiderada no Zorya
      const { data: d, hora } = separarDataHora(r.datahora);
      if (d < input.inicio || d > fimBusca) continue;
      const porCad = brutos.get(d) ?? new Map<string, string[]>();
      porCad.set(p.idfuncionario, [...(porCad.get(p.idfuncionario) ?? []), hora]);
      brutos.set(d, porCad);
      if (r.origem === 4) manuaisDia.set(d, (manuaisDia.get(d) ?? new Set<string>()).add(hora.slice(0, 5)));
    }
    // Repetidas no mesmo minuto contam uma vez; com dois cadastros no dia, vale um só (regra única em shared/zorya)
    const porDia = new Map<string, { horas: Set<string>; manuais: Set<string>; repetidas: { hora: string; vezes: number }[] }>();
    for (const [d, porCad] of Array.from(brutos.entries())) {
      const r = batidasDoDia(Array.from(porCad.entries()).map(([cadastro, horas]) => ({ cadastro, horas })));
      // Repetidas que o Zorya conta (no cadastro que vale no dia): o RH precisa desconsiderar a cópia lá
      const rep = repetidas(r.cadastro ? porCad.get(r.cadastro) ?? [] : Array.from(porCad.values()).flat());
      porDia.set(d, { horas: new Set(r.horas), manuais: new Set(Array.from(manuaisDia.get(d) ?? []).filter((h) => r.horas.includes(h))), repetidas: rep });
    }
    const j: Jornada | null = input.jornada ? { ...input.jornada, fonte: "cadastro" } : null;
    // Horários de costume deste mês (pelos dias completos dele); sem dias completos, usa a jornada
    // Saída depois da meia-noite conta no dia anterior
    // Turno da noite: as batidas da manhã são do turno da véspera. Nos outros: saída depois da meia-noite conta no dia anterior.
    const brutoPorDia = new Map(Array.from(porDia.entries()).map(([d, x]) => [d, Array.from(x.horas)]));
    const juntos = new Map(Array.from((noturna ? juntarTurnoNoturno(brutoPorDia, j, (d) => somarDias(d, -1)) : juntarMadrugada(brutoPorDia, (d) => somarDias(d, -1))).entries())
      .filter(([d]) => d >= input.inicio && d <= fim));
    const costume = costumeDoPeriodo(Array.from(juntos.values()), j);
    const mostrar = (h: string) => (Number(h.slice(0, 2)) >= 24 ? `${String(Number(h.slice(0, 2)) - 24).padStart(2, "0")}${h.slice(2)} (+1 dia)` : h);
    // O que o RH já registrou no Zorya (abono, feriado, folga, observação): o dia não é erro, vai para "justificados"
    // Cadastros do Zorya desta pessoa: os que bateram no período e os da folha guardada com o mesmo nome
    // (num mês sem nenhuma batida só a folha diz quem é ela)
    const guardados = await cadastrosGuardados().catch(() => []);
    const mapaFolha = await ligarColaboradores(guardados.map((g) => g.nome)).catch(() => new Map());
    const cadastros = Array.from(new Set([...meus.map((p) => p.idfuncionario),
      ...guardados.filter((g) => mapaFolha.get(normalizarNome(g.nome))?.id === input.colaboradorId).map((g) => g.id)]));
    const folhas = await lerFolhas(cadastros).catch(() => new Map());
    const doDia = (d: string): DiaFolha[] => cadastros.map((c) => folhas.get(c)?.dias?.[d] as DiaFolha | undefined).filter((x): x is DiaFolha => !!x);
    const noZorya = (d: string) => doDia(d).find((x) => justificativa(x)) ?? doDia(d)[0];
    // Atestados lançados aqui no sistema (inclusive comparecimento com horário) também justificam o dia
    const { atestadosPorDia } = await import("./atestadoHoras");
    const nossos = await atestadosPorDia(input.colaboradorId, input.inicio, fim).catch(() => new Map<string, string>());
    const dias: { data: string; horas: string[]; manuais: string[]; itens: ItemCorrecao[] }[] = [];
    const justificados: { data: string; horas: string[]; motivo: string; itens: ItemCorrecao[] }[] = [];
    for (const [d, horas] of Array.from(juntos.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
      const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
      const itens = faltandoNoDia(costume, horas, { fimDeSemana: dow === 0 || dow === 6 });
      const motivo = itens.length ? (justificativa(noZorya(d)) ?? nossos.get(d) ?? null) : null;
      if (motivo) justificados.push({ data: d, horas: horas.map(mostrar), motivo, itens: [...itens] });
      const restam = motivo ? [] : itens;
      for (const rp of porDia.get(d)?.repetidas ?? []) restam.push({ tipo: "repetida", texto: textoRepetida(rp), previsto: null });
      if (restam.length) dias.push({ data: d, horas: horas.map(mostrar), manuais: Array.from(porDia.get(d)?.manuais ?? []), itens: restam });
    }
    // Dias de trabalho sem nenhuma batida: o Zorya tem a escala do dia e nenhum ponto (em nenhum cadastro)
    for (let d = input.inicio; d <= fim; d = somarDias(d, 1)) {
      if (juntos.has(d)) continue;
      const nz = doDia(d);
      if (nossos.has(d) && !nz.some((x) => (x.n ?? 0) > 0)) { justificados.push({ data: d, horas: [], motivo: nossos.get(d)!, itens: [] }); continue; }
      if (!nz.length || nz.some((x) => (x.n ?? 0) > 0)) continue;
      const motivo = nz.map((x) => justificativa(x)).find(Boolean);
      if (motivo) { justificados.push({ data: d, horas: [], motivo, itens: [] }); continue; }
      if (!nz.every(semNenhumPonto)) continue;
      const escala = nz[0].j ? ` (escala ${nz[0].j.trim()})` : "";
      dias.push({ data: d, horas: [], manuais: [], itens: [{ tipo: "semPonto", texto: `Nenhuma batida no dia${escala}`, previsto: costume ? `${paraHora(costume.E)} às ${paraHora(costume.S)}` : null }] });
    }
    dias.sort((a, b) => a.data.localeCompare(b.data));
    const folhaInfo = cadastros.map((c) => folhas.get(c)).filter(Boolean).sort((a, b) => String(b!.atualizadoEm).localeCompare(String(a!.atualizadoEm)))[0] ?? null;
    const costumeTxt = costume ? `${paraHora(costume.E)} · ${paraHora(costume.L1)} · ${paraHora(costume.L2)} · ${paraHora(costume.S)}` : null;
    return { dias, justificados, folha: folhaInfo ? { atualizadoEm: folhaInfo.atualizadoEm, desde: folhaInfo.desde, ate: folhaInfo.ate } : null,
      diasComPonto: porDia.size, costume: costumeTxt, costumeFonte: costume?.fonte ?? null, nomeZorya: meus[0]?.nome ?? null };
  }),
});
