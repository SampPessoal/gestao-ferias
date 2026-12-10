// Sincronização automática das marcações de ponto do Zorya.
// A cada 30 minutos busca os últimos 3 dias; uma vez por dia (a partir das 5h de Salvador) refaz os últimos 40 dias,
// para pegar marcações offline e solicitações de ajuste aprovadas depois no Zorya (entram como lançamento manual). Guarda tudo em "zoryaMarcacao"
// (migração 20261205_zorya_marcacao.sql). Sem a tabela ou sem configuração, a rotina só espera.
// Desligar: variável ZORYA_SYNC=off.
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { gravar, ler, temTabela } from "./configIA";
import { buscarRegistros, configZorya, ligarColaboradores, type ZoryaColaborador } from "./zorya";
import { normalizarNome, separarDataHora, batidasDoDia, repetidas } from "../shared/zorya";
import { hojeBahia, somarDias } from "./juliaDia";
import { corteNoturno, ehNoturna, paraMin } from "../shared/jornada";
import type { ItemPendencia, SecaoPendencia } from "./pendencias";

type Ctx = { systemUser?: { nome?: string; role?: string } | null; user?: { role?: string } | null };
function soAdmin(ctx: unknown) {
  const c = ctx as Ctx;
  const role = c.systemUser?.role ?? (c.user?.role === "admin" ? "admin" : "usuario");
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Só administradores." });
}

// ── Tabela ──
let _tabela = false;
export async function temTabelaMarcacoes(): Promise<boolean> {
  if (_tabela) return true;
  const db = await getDb();
  if (!db) return false;
  const [r] = (await db.execute(sql`SELECT to_regclass('public."zoryaMarcacao"') IS NOT NULL AS existe`)) as unknown as { existe: boolean }[];
  return (_tabela = !!r?.existe);
}

// ── Linhas a gravar ──
export type LinhaMarcacao = {
  idfuncionario: string; datahora: string; protocolo: string; empregador: string; data: string; hora: string;
  matricula: string | null; nome: string | null; colaboradorId: number | null;
  dentrodoraio: boolean | null; latitude: string | null; longitude: string | null; origem: number | null; status: boolean;
};

/** Converte a resposta do Zorya em linhas da tabela (só datas dentro do período; sem repetidas). */
export function paraLinhas(dados: ZoryaColaborador[], empregador: string, inicio: string, fim: string, colabPorNome: Map<string, number>): LinhaMarcacao[] {
  const vistas = new Set<string>();
  const linhas: LinhaMarcacao[] = [];
  for (const p of dados) {
    const idf = String(p.idfuncionario ?? "").trim();
    if (!idf) continue;
    const matricula = (p.matricula ?? "").trim() || null;
    for (const r of p.registros ?? []) {
      const datahora = String(r.datahora ?? "").trim();
      const { data, hora } = separarDataHora(datahora);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !/^\d{2}:\d{2}$/.test(hora) || data < inicio || data > fim) continue;
      const protocolo = String(r.protocolo ?? "").slice(0, 150);
      const chave = `${idf}|${datahora}|${protocolo}`;
      if (vistas.has(chave)) continue;
      vistas.add(chave);
      linhas.push({
        idfuncionario: idf.slice(0, 100), datahora: datahora.slice(0, 40), protocolo, empregador: empregador.slice(0, 100), data, hora,
        matricula: matricula?.slice(0, 50) ?? null, nome: (p.nome ?? "").slice(0, 200) || null,
        colaboradorId: colabPorNome.get(normalizarNome(p.nome)) ?? null, // sempre pelo nome
        dentrodoraio: typeof r.dentrodoraio === "boolean" ? r.dentrodoraio : null,
        latitude: r.latitude ? String(r.latitude).slice(0, 40) : null, longitude: r.longitude ? String(r.longitude).slice(0, 40) : null,
        origem: Number.isFinite(Number(r.origem)) ? Number(r.origem) : null, status: r.status !== false,
      });
    }
  }
  return linhas;
}

// ── Sincronização ──
export type ResultadoSync = {
  ok: boolean; quando: string; inicio: string; fim: string; origem: "automatica" | "manual";
  empregadores: number; colaboradores: number; marcacoes: number; erro?: string; por?: string | null;
};
let _ultima: ResultadoSync | null = null;
let _rodando = false;

async function guardarResultado(r: ResultadoSync) {
  _ultima = r;
  try { if (await temTabela()) await gravar("zorya.sincronizacao", JSON.stringify(r), r.por ?? "rotina automática"); } catch { /* só informativo */ }
}

export async function ultimaSincronizacao(): Promise<ResultadoSync | null> {
  if (_ultima) return _ultima;
  try {
    const g = await ler("zorya.sincronizacao");
    if (g) _ultima = JSON.parse(g.valor) as ResultadoSync;
  } catch { /* ignora */ }
  return _ultima;
}

/**
 * Busca as marcações do período no Zorya (um empregador por vez) e substitui a cópia guardada desse período.
 * Se qualquer empregador falhar, nada é apagado nem gravado.
 */
export async function sincronizarZorya(inicio: string, fim: string, origem: "automatica" | "manual", por: string | null = null): Promise<ResultadoSync> {
  if (_rodando) throw new Error("Já existe uma sincronização em andamento.");
  _rodando = true;
  const base = { quando: new Date().toISOString(), inicio, fim, origem, por, empregadores: 0, colaboradores: 0, marcacoes: 0 };
  try {
    if (!(await temTabelaMarcacoes())) throw new Error("Falta criar a tabela \"zoryaMarcacao\" no banco (migração 20261205_zorya_marcacao.sql).");
    const cfg = await configZorya();
    if (!cfg.token) throw new Error("A integração com o Zorya não está configurada (falta o token).");
    if (!cfg.empregadores.length) throw new Error("Nenhum empregador do Zorya cadastrado.");

    const porEmpregador: { id: string; dados: ZoryaColaborador[] }[] = [];
    for (const e of cfg.empregadores) porEmpregador.push({ id: e.id, dados: await buscarRegistros(cfg.token, [e.id], inicio, fim, 60_000) });

    const mapa = await ligarColaboradores(porEmpregador.flatMap((e) => e.dados.map((d) => d.nome ?? "")));
    const colabPorNome = new Map(Array.from(mapa.entries()).map(([k, v]) => [k, v.id]));
    const vistas = new Set<string>();
    const linhas = porEmpregador.flatMap((e) => paraLinhas(e.dados, e.id, inicio, fim, colabPorNome))
      .filter((l) => { const k = `${l.idfuncionario}|${l.datahora}|${l.protocolo}`; return vistas.has(k) ? false : (vistas.add(k), true); });

    const db = (await getDb())!;
    await db.transaction(async (tx) => {
      await tx.execute(sql`DELETE FROM "zoryaMarcacao" WHERE "data" BETWEEN ${inicio}::date AND ${fim}::date`);
      for (let i = 0; i < linhas.length; i += 500) {
        const lote = linhas.slice(i, i + 500);
        await tx.execute(sql`INSERT INTO "zoryaMarcacao" ("idfuncionario", "datahora", "protocolo", "empregador", "data", "hora", "matricula", "nome", "colaboradorId", "dentrodoraio", "latitude", "longitude", "origem", "status", "sincronizadoEm")
          VALUES ${sql.join(lote.map((l) => sql`(${l.idfuncionario}, ${l.datahora}, ${l.protocolo}, ${l.empregador}, ${l.data}::date, ${l.hora}, ${l.matricula}, ${l.nome}, ${l.colaboradorId}, ${l.dentrodoraio}, ${l.latitude}, ${l.longitude}, ${l.origem}, ${l.status}, now())`), sql`, `)}
          ON CONFLICT ("idfuncionario", "datahora", "protocolo") DO NOTHING`);
      }
    });

    const r: ResultadoSync = { ...base, ok: true, empregadores: porEmpregador.length, colaboradores: new Set(linhas.map((l) => l.idfuncionario)).size, marcacoes: linhas.length };
    await guardarResultado(r);
    return r;
  } catch (e) {
    const r: ResultadoSync = { ...base, ok: false, erro: (e as Error).message };
    await guardarResultado(r);
    throw e;
  } finally {
    _rodando = false;
  }
}

// ── Leitura da cópia guardada (usada quando o Zorya não responde) ──
export async function lerCopia(inicio: string, fim: string, empregadores: string[] | null): Promise<{ dados: ZoryaColaborador[]; ultima: string | null; desde: string | null } | null> {
  if (!(await temTabelaMarcacoes())) return null;
  const db = (await getDb())!;
  const filtro = empregadores?.length ? sql` AND "empregador" IN (${sql.join(empregadores.map((e) => sql`${e}`), sql`, `)})` : sql``;
  const linhas = (await db.execute(sql`SELECT "idfuncionario", "matricula", "nome", "datahora", "dentrodoraio", "latitude", "longitude", "origem", "protocolo", "status"
    FROM "zoryaMarcacao" WHERE "data" BETWEEN ${inicio}::date AND ${fim}::date${filtro} ORDER BY "nome", "data", "hora"`)) as unknown as
    { idfuncionario: string; matricula: string | null; nome: string | null; datahora: string; dentrodoraio: boolean | null; latitude: string | null; longitude: string | null; origem: number | null; protocolo: string; status: boolean }[];
  const pessoas = new Map<string, ZoryaColaborador>();
  for (const l of linhas) {
    const p = pessoas.get(l.idfuncionario) ?? { idfuncionario: l.idfuncionario, matricula: l.matricula ?? "", nome: l.nome ?? "", registros: [] };
    p.registros.push({ datahora: l.datahora, dentrodoraio: l.dentrodoraio, latitude: l.latitude, longitude: l.longitude, origem: Number(l.origem ?? 0), protocolo: l.protocolo, status: l.status });
    pessoas.set(l.idfuncionario, p);
  }
  const ultima = await ultimaSincronizacao();
  const [cob] = (await (await getDb())!.execute(sql`SELECT to_char(MIN("data"), 'YYYY-MM-DD') AS min FROM "zoryaMarcacao"`).catch(() => [])) as unknown as { min: string | null }[];
  return { dados: Array.from(pessoas.values()), ultima: ultima?.ok ? ultima.quando : null, desde: cob?.min ?? null };
}

// ── Pendências: marcações ímpares e fora do raio nos últimos 7 dias (sem contar hoje) ──
export type MarcacaoPendencia = { colaboradorId: number | null; nome: string | null; data: string; hora: string; status: boolean; dentrodoraio: boolean | null; idfuncionario?: string | null };

export function secaoPontoZorya(hoje: string, marcacoes: MarcacaoPendencia[], noturnos?: Map<number, number>): SecaoPendencia {
  const desde = somarDias(hoje, -7);
  const dias = new Map<string, MarcacaoPendencia[]>();
  for (const bruto of marcacoes) {
    // Turno da noite (colaboradorId → corte em min): batida da manhã fecha o turno da véspera
    const corte = bruto.colaboradorId != null ? noturnos?.get(Number(bruto.colaboradorId)) : undefined;
    const min = paraMin(bruto.hora) ?? 0;
    const m = corte != null && min < corte ? { ...bruto, data: somarDias(bruto.data, -1), hora: `${String(Math.floor(min / 60) + 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}` } : bruto;
    if (!m.status || m.data >= hoje || m.data < desde) continue;
    const k = `${m.colaboradorId ?? m.nome}|${m.data}`;
    dias.set(k, [...(dias.get(k) ?? []), m]);
  }
  const bonito = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (x) => x.toLowerCase());
  const itens: ItemPendencia[] = [];
  for (const lista of Array.from(dias.values())) {
    const { data, nome, colaboradorId } = lista[0];
    const problemas: string[] = [];
    // Regra única: repetida no mesmo minuto conta 1 vez; com dois cadastros no Zorya, vale um só
    const porCad = new Map<string, string[]>();
    for (const m of lista) porCad.set(String(m.idfuncionario ?? ""), [...(porCad.get(String(m.idfuncionario ?? "")) ?? []), m.hora]);
    const escolha = batidasDoDia(Array.from(porCad.entries()).map(([cadastro, horas]) => ({ cadastro, horas })));
    const n = escolha.horas.length;
    if (n % 2 === 1) problemas.push(`${n} marcação(ões) — falta entrada ou saída`);
    const rep = repetidas(escolha.cadastro ? porCad.get(escolha.cadastro) ?? [] : Array.from(porCad.values()).flat());
    if (rep.length) problemas.push(`batida repetida às ${rep.map((r) => r.hora).join(", ")} (desconsiderar a cópia no Zorya)`);
    const fora = lista.filter((m) => m.dentrodoraio === false).map((m) => m.hora).sort();
    if (fora.length) problemas.push(`fora do raio às ${fora.join(", ")}`);
    if (!problemas.length) continue;
    itens.push({ ...(colaboradorId ? { id: colaboradorId } : {}), nome: bonito(nome ?? "Sem nome"), detalhe: `${data.slice(8, 10)}/${data.slice(5, 7)}: ${problemas.join("; ")}`, urgente: n % 2 === 1, quando: data });
  }
  itens.sort((a, b) => b.quando!.localeCompare(a.quando!) || a.nome.localeCompare(b.nome, "pt-BR"));
  return { chave: "ponto", titulo: "Ponto para conferir (Zorya)", descricao: "Marcações ímpares, repetidas ou fora do raio nos últimos 7 dias", link: "/zorya/registros-ponto", itens };
}

export async function carregarSecaoPonto(hoje: string): Promise<SecaoPendencia | null> {
  if (!(await temTabelaMarcacoes())) return null;
  const db = (await getDb())!;
  // Inclui hoje: no turno da noite, a saída de ontem é batida hoje de manhã
  const linhas = (await db.execute(sql`SELECT "colaboradorId", "nome", "idfuncionario", to_char("data", 'YYYY-MM-DD') AS data, "hora", "status", "dentrodoraio"
    FROM "zoryaMarcacao" WHERE "data" >= ${somarDias(hoje, -7)}::date AND "data" <= ${hoje}::date`)) as unknown as MarcacaoPendencia[];
  if (!linhas.length) return null;
  const jornadas = (await db.execute(sql`SELECT "id", "jornadaEntrada" AS e, "jornadaSaida" AS s FROM "colaboradores" WHERE "status" = 'ativo' AND "jornadaEntrada" IS NOT NULL AND "jornadaSaida" IS NOT NULL`)) as unknown as { id: number; e: string; s: string }[];
  const noturnos = new Map<number, number>();
  for (const j of jornadas) if (ehNoturna({ entrada: j.e, saida: j.s })) noturnos.set(Number(j.id), corteNoturno({ entrada: j.e, saida: j.s }));
  return secaoPontoZorya(hoje, linhas, noturnos);
}

// ── Agendamento (dentro do próprio servidor, como o resumo semanal) ──
let _agendado: ReturnType<typeof setInterval> | null = null;
let _semanaFeitaEm = "";
let _avisado = "";
/** Quantos dias para trás a revisão diária refaz (pega ajustes manuais aprovados depois). */
export const REVISAO_DIARIA_DIAS = 40;

export function agendarSincronizacaoZorya() {
  if (_agendado || (process.env.ZORYA_SYNC ?? "").trim().toLowerCase() === "off") return;
  const rodar = async () => {
    if (_rodando) return;
    try {
      const cfg = await configZorya();
      const pronto = !!cfg.token && cfg.empregadores.length > 0 && (await temTabelaMarcacoes());
      if (!pronto) {
        if (_avisado !== "espera") { console.log("[zorya] sincronização aguardando configuração (token, empregadores e tabela zoryaMarcacao)."); _avisado = "espera"; }
        return;
      }
      _avisado = "";
      const agora = new Date();
      const hoje = hojeBahia(agora);
      const hora = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Bahia", hour: "2-digit", hour12: false }).format(agora));
      const semanal = _semanaFeitaEm !== hoje && hora >= 5;
      // 40 dias cobre o fechamento do mês anterior; solicitações aprovadas com atraso também entram
      const inicio = somarDias(hoje, semanal ? -REVISAO_DIARIA_DIAS : -2);
      const r = await sincronizarZorya(inicio, hoje, "automatica");
      if (semanal) _semanaFeitaEm = hoje;
      console.log(`[zorya] sincronizado ${inicio} a ${hoje}: ${r.marcacoes} marcações de ${r.colaboradores} colaboradores.`);
      // Uma vez por dia: folha do Zorya (abonos, observações, feriados, atestados) dos últimos 40 dias
      if (semanal) {
        try {
          const { sincronizarFolha } = await import("./zoryaFolha");
          const f = await sincronizarFolha(somarDias(hoje, -REVISAO_DIARIA_DIAS), hoje, "automatica");
          console.log(f.erro ? `[zorya] folha falhou: ${f.erro}` : `[zorya] folha atualizada: ${f.pessoas} registros, ${f.dias} dias com anotação.`);
        } catch (e) { console.error("[zorya] folha falhou:", (e as Error).message); }
      }
    } catch (e) {
      console.error("[zorya] sincronização falhou:", (e as Error).message);
    }
  };
  _agendado = setInterval(() => { void rodar(); }, 30 * 60 * 1000);
  _agendado.unref?.();
  setTimeout(() => { void rodar(); }, 3 * 60_000).unref?.();
}

// ── Rotas ──
const dataISO = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida");
export const zoryaSyncRouter = router({
  status: protectedProcedure.query(async () => {
    const tabela = await temTabelaMarcacoes().catch(() => false);
    let guardadas = 0;
    let desde: string | null = null;
    if (tabela) {
      try {
        const db = (await getDb())!;
        const [r] = (await db.execute(sql`SELECT COUNT(*)::int AS n, to_char(MIN("data"), 'YYYY-MM-DD') AS desde FROM "zoryaMarcacao"`)) as unknown as { n: number; desde: string | null }[];
        guardadas = r?.n ?? 0; desde = r?.desde ?? null;
      } catch { /* ignora */ }
    }
    return { tabela, automatica: !!_agendado, rodando: _rodando, ultima: await ultimaSincronizacao(), guardadas, desde };
  }),

  /** Sincroniza agora um período (até 62 dias), só administradores. */
  sincronizar: protectedProcedure.input(z.object({ inicio: dataISO, fim: dataISO })).mutation(async ({ input, ctx }) => {
    soAdmin(ctx);
    if (input.fim < input.inicio) throw new TRPCError({ code: "BAD_REQUEST", message: "A data final é anterior à inicial." });
    if (somarDias(input.inicio, 62) < input.fim) throw new TRPCError({ code: "BAD_REQUEST", message: "Sincronize no máximo 62 dias por vez." });
    try {
      return await sincronizarZorya(input.inicio, input.fim, "manual", (ctx as Ctx).systemUser?.nome ?? null);
    } catch (e) {
      throw new TRPCError({ code: "BAD_REQUEST", message: (e as Error).message });
    }
  }),
});
