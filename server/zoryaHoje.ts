// Zorya › Ponto de hoje: quem bateu, quem está em intervalo, quem já saiu e quem ainda não bateu.
// Busca direto no Zorya (cai na cópia guardada se ele não responder), liga ao cadastro do RH SEMPRE PELO NOME
// e cruza com férias, atestados, folgas e abonos do dia para não cobrar quem está ausente com motivo.
import { and, eq, gt, gte, lte, or, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { abonos, atestados, colaboradores, empresas, folgas, historicoFerias, setores } from "../drizzle/schema";
import { protectedProcedure, router } from "./_core/trpc";
import { getDb } from "./db";
import { buscarRegistros, configZorya, ligarColaboradores, type ZoryaColaborador } from "./zorya";
import { hojeBahia, somarDias } from "./juliaDia";
import { normalizarNome, separarDataHora, batidasDoDia } from "../shared/zorya";
import { avaliarDia, corteNoturno, ehNoturna, paraMin, TOLERANCIA_MIN, type Avaliacao, type Jornada } from "../shared/jornada";
import { jornadasDosAtivos } from "./jornada";

export type Situacao = "trabalhando" | "intervalo" | "saiu" | "nao_bateu" | "ausente" | "nao_bate_ponto" | "entra_depois";
export type Batida = { hora: string; tipo: string; origem: number; dentrodoraio: boolean | null; status: boolean; latitude: string | null; longitude: string | null; protocolo: string; datahora: string;
  /** Conta no dia? (considerada no Zorya, não repetida no mesmo minuto e do cadastro que vale no dia) */ conta: boolean; cadastro: string };

/** Nomeia as batidas válidas do dia e diz a situação da pessoa agora. */
export function classificarDia(horas: string[]): { tipos: string[]; situacao: Exclude<Situacao, "nao_bateu" | "ausente"> | "nao_bateu" } {
  const n = horas.length;
  if (!n) return { tipos: [], situacao: "nao_bateu" };
  const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  // Duas batidas com 5h ou mais entre elas: jornada sem intervalo (entrada e saída)
  const semIntervalo = n === 2 && min(horas[1]) - min(horas[0]) >= 300;
  const tipos = horas.map((_, i) => semIntervalo ? (i === 0 ? "Entrada" : "Saída")
    : ["Entrada", "Saída p/ intervalo", "Volta do intervalo", "Saída"][i] ?? (i % 2 === 0 ? "Entrada extra" : "Saída extra"));
  const situacao = n % 2 === 1 ? "trabalhando" : semIntervalo || n >= 4 ? "saiu" : "intervalo";
  return { tipos, situacao };
}

/** Quantos dias para trás contam para dizer que a pessoa "bate ponto". */
export const JANELA_BATE_PONTO = 45;
let _batem: { dia: string; quando: number; ids: Set<number> | null } | null = null;
/**
 * Quem bate ponto: quem tem ao menos uma batida no Zorya nos últimos 45 dias (pela cópia guardada).
 * A API do Zorya não informa funcionário ativo/inativo, então o histórico é o critério.
 * Retorna null se não houver cópia suficiente (aí ninguém é tirado da conta).
 */
async function quemBatePonto(dia: string): Promise<Set<number> | null> {
  if (_batem && _batem.dia === dia && Date.now() - _batem.quando < 10 * 60_000) return _batem.ids;
  let ids: Set<number> | null = null;
  try {
    const { temTabelaMarcacoes } = await import("./zoryaSync");
    if (await temTabelaMarcacoes()) {
      const db = (await getDb())!;
      const desde = somarDias(dia, -JANELA_BATE_PONTO);
      const [cob] = (await db.execute(sql`SELECT to_char(MIN("data"), 'YYYY-MM-DD') AS min FROM "zoryaMarcacao"`)) as unknown as { min: string | null }[];
      // só usa o critério se a cópia cobrir pelo menos 3 semanas
      if (cob?.min && cob.min <= somarDias(dia, -21)) {
        const r = (await db.execute(sql`SELECT DISTINCT "colaboradorId" AS id FROM "zoryaMarcacao"
          WHERE "colaboradorId" IS NOT NULL AND "status" = true AND "data" >= ${desde}::date AND "data" <= ${dia}::date`)) as unknown as { id: number }[];
        ids = new Set(r.map((x) => Number(x.id)));
      }
    }
  } catch (e) { console.error("[zorya] quem bate ponto:", (e as Error).message); }
  _batem = { dia, quando: Date.now(), ids };
  return ids;
}

const isoDe = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? "").slice(0, 10));

async function ausenciasDoDia(dia: string): Promise<Map<number, string>> {
  const db = (await getDb())!;
  const mapa = new Map<number, string>();
  const [fer, ate, fol, abo] = await Promise.all([
    db.select({ id: historicoFerias.colaboradorId, s: historicoFerias.dataSaida, r: historicoFerias.dataRetorno }).from(historicoFerias)
      .where(and(lte(historicoFerias.dataSaida, dia as any), gte(historicoFerias.dataRetorno, dia as any), gt(historicoFerias.diasGozados, 0))),
    db.select({ id: atestados.colaboradorId }).from(atestados).where(and(lte(atestados.dataInicio, dia as any), gte(atestados.dataFim, dia as any))),
    db.select({ id: folgas.colaboradorId, tipo: folgas.tipo }).from(folgas).where(and(lte(folgas.dataInicio, dia), gte(folgas.dataFim, dia))),
    db.select({ id: abonos.colaboradorId }).from(abonos).where(or(eq(abonos.dataAbono, dia as any), eq(abonos.dataAbono2, dia as any))),
  ]);
  for (const f of fer) if (isoDe(f.r) > dia) mapa.set(f.id, "Férias"); // no dia do retorno já trabalha
  for (const a of ate) mapa.set(a.id, "Atestado");
  for (const f of fol) if (!mapa.has(f.id)) mapa.set(f.id, f.tipo === "compensatoria" ? "Folga compensatória" : "Folga");
  for (const a of abo) if (!mapa.has(a.id)) mapa.set(a.id, "Abono");
  return mapa;
}

export const zoryaHojeRouter = router({
  hoje: protectedProcedure.input(z.object({ dia: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).optional()).query(async ({ input }) => {
    const dia = input?.dia ?? hojeBahia();
    const cfg = await configZorya();
    if (!cfg.token || !cfg.empregadores.length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A integração com o Zorya não está configurada." });
    const nomeEmpregador = new Map(cfg.empregadores.map((e) => [e.id, e.nome]));

    // 1) Marcações do dia (ao vivo; se o Zorya falhar, a cópia guardada)
    let fonte: "zorya" | "copia" = "zorya";
    let aviso: string | null = null;
    let dados: (ZoryaColaborador & { empregador?: string })[] = [];
    try {
      for (const e of cfg.empregadores) {
        const r = await buscarRegistros(cfg.token, [e.id], dia, dia, 25_000);
        dados.push(...r.map((p) => ({ ...p, empregador: e.id })));
      }
    } catch (e) {
      const { lerCopia } = await import("./zoryaSync");
      const copia = await lerCopia(dia, dia, null).catch(() => null);
      if (!copia) throw new TRPCError({ code: "BAD_REQUEST", message: (e as Error).message });
      dados = copia.dados;
      fonte = "copia";
      aviso = `O Zorya não respondeu agora. Mostrando a cópia guardada${copia.ultima ? ` às ${new Date(copia.ultima).toLocaleTimeString("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit" })}` : ""}.`;
    }

    // 2) Cadastro do RH (ativos) e ausências do dia
    const db = (await getDb())!;
    const [rh, ausencias, mapa, batem, jornadas] = await Promise.all([
      db.select({ id: colaboradores.id, nome: colaboradores.nome, empresa: empresas.nome, setor: setores.nome })
        .from(colaboradores).leftJoin(empresas, eq(colaboradores.empresaId, empresas.id)).leftJoin(setores, eq(colaboradores.setorId, setores.id))
        .where(eq(colaboradores.status, "ativo")),
      ausenciasDoDia(dia),
      ligarColaboradores(dados.map((d) => d.nome ?? "")),
      quemBatePonto(dia),
      jornadasDosAtivos().catch(() => null),
    ]);

    // 3) Uma linha por pessoa (a mesma pessoa pode vir em mais de um empregador)
    type Pessoa = { chave: string; colaboradorId: number | null; nome: string; empresa: string | null; setor: string | null; noRH: boolean;
      empregador: string | null; batidas: Batida[]; situacao: Situacao; ausencia: string | null; ultima: string | null; alertas: number;
      jornada?: Jornada | null; avaliacao?: Avaliacao | null };
    const pessoas = new Map<string, Pessoa>();
    for (const d of dados) {
      const k = normalizarNome(d.nome);
      if (!k) continue;
      const lig = mapa.get(k);
      const chave = lig?.ativo ? `rh:${lig.id}` : `z:${k}`;
      const p = pessoas.get(chave) ?? {
        chave, colaboradorId: lig?.ativo ? lig.id : null, nome: lig?.ativo ? lig.nome : (d.nome ?? "").trim(), empresa: lig?.ativo ? lig.empresa : null,
        setor: lig?.ativo ? lig.setor : null, noRH: !!lig?.ativo, empregador: d.empregador ? nomeEmpregador.get(d.empregador) ?? null : null,
        batidas: [], situacao: "nao_bateu" as Situacao, ausencia: null, ultima: null, alertas: 0,
      };
      for (const r of d.registros ?? []) {
        const { data, hora } = separarDataHora(r.datahora);
        if (data !== dia) continue;
        p.batidas.push({ hora, tipo: "", origem: Number(r.origem), dentrodoraio: typeof r.dentrodoraio === "boolean" ? r.dentrodoraio : null, status: r.status !== false,
          latitude: r.latitude || null, longitude: r.longitude || null, protocolo: r.protocolo ?? "", datahora: r.datahora, conta: false, cadastro: String(d.idfuncionario ?? "") });
      }
      pessoas.set(chave, p);
    }
    const vistos = new Set<string>();
    for (const p of Array.from(pessoas.values())) {
      p.batidas = p.batidas.filter((b) => { const k = `${b.datahora}|${b.protocolo}`; return vistos.has(k) ? false : (vistos.add(k), true); })
        .sort((a, b) => a.hora.localeCompare(b.hora));
      // Regra única: repetida no mesmo minuto conta 1 vez; com dois cadastros no Zorya, vale um só
      const porCad = new Map<string, string[]>();
      for (const b of p.batidas) if (b.status) porCad.set(b.cadastro, [...(porCad.get(b.cadastro) ?? []), b.hora]);
      const escolha = batidasDoDia(Array.from(porCad.entries()).map(([cadastro, horas]) => ({ cadastro, horas })));
      const usados = new Set<string>();
      for (const b of p.batidas) {
        const h = b.hora.slice(0, 5);
        if (!b.status) { b.tipo = "Desconsiderada"; continue; }
        if (escolha.cadastro && b.cadastro !== escolha.cadastro && !escolha.juntou) { b.tipo = "Outro cadastro no Zorya (não conta)"; continue; }
        if (!escolha.horas.includes(h) || usados.has(h)) { b.tipo = "Repetida (não conta)"; continue; }
        usados.add(h); b.conta = true;
      }
      const validas = p.batidas.filter((b) => b.conta);
      const { tipos, situacao } = classificarDia(validas.map((b) => b.hora));
      validas.forEach((b, i) => { b.tipo = tipos[i]; });
      p.situacao = situacao;
      p.ultima = validas.length ? validas[validas.length - 1].hora : null;
      p.alertas = p.batidas.filter((b) => b.conta && (b.dentrodoraio === false || b.origem === 4)).length;
      if (p.colaboradorId) p.ausencia = ausencias.get(p.colaboradorId) ?? null;
      if (!p.batidas.length) pessoas.delete(p.chave); // no Zorya mas sem batida hoje: entra pelo cadastro abaixo
    }
    // 4) Ativos do RH sem batida hoje: ausentes (com motivo) ou ainda não bateram
    for (const c of rh) {
      const chave = `rh:${c.id}`;
      if (pessoas.has(chave)) continue;
      const aus = ausencias.get(c.id) ?? null;
      const naoBate = !aus && batem != null && !batem.has(c.id);
      pessoas.set(chave, { chave, colaboradorId: c.id, nome: c.nome, empresa: c.empresa, setor: c.setor, noRH: true, empregador: null,
        batidas: [], situacao: aus ? "ausente" : naoBate ? "nao_bate_ponto" : "nao_bateu", ausencia: aus, ultima: null, alertas: 0 });
    }

    // Jornada e pontualidade (só quem está ligado ao cadastro): entende cada batida pela jornada
    const ehHoje = dia === hojeBahia();
    const agoraMin = paraMin(new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit", hour12: false })) ?? 0;
    for (const p of Array.from(pessoas.values())) {
      const j = p.colaboradorId ? jornadas?.mapa.get(p.colaboradorId) ?? null : null;
      p.jornada = j;
      let validas = p.batidas.filter((b) => b.conta);
      // Turno da noite: as batidas da manhã fecham o turno que começou ontem; o turno de hoje começa à noite
      if (j && ehNoturna(j)) {
        const corte = corteNoturno(j);
        const manha = validas.filter((b) => (paraMin(b.hora) ?? 0) < corte);
        manha.forEach((b, i) => { b.tipo = i === manha.length - 1 ? "Saída do turno da noite anterior" : "Turno da noite anterior"; });
        validas = validas.filter((b) => (paraMin(b.hora) ?? 0) >= corte);
        if (!validas.length && manha.length) p.situacao = "saiu";
        else if (validas.length) p.situacao = "trabalhando";
      }
      p.avaliacao = j && validas.length ? avaliarDia(j, validas.map((b) => b.hora), { passado: !ehHoje, agoraMin }) : null;
      if (p.avaliacao && p.avaliacao.entrada?.status !== "fora_jornada") {
        validas.forEach((b, i) => { b.tipo = p.avaliacao!.rotulos[i] ?? b.tipo; });
        if (["trabalhando", "intervalo", "saiu"].includes(p.situacao)) p.situacao = p.avaliacao.situacao;
      }
      // Ainda não chegou a hora de entrar (ex.: estagiário da tarde): não conta como "não bateu"
      if (p.situacao === "nao_bateu" && j && dia === hojeBahia()) {
        const agora = paraMin(new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit", hour12: false })) ?? 0;
        if (agora <= (paraMin(j.entrada) ?? 0) + TOLERANCIA_MIN) p.situacao = "entra_depois";
      }
    }
    const lista = Array.from(pessoas.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
    return { dia, fonte, aviso, atualizadoEm: new Date().toISOString(), pessoas: lista, criterioBatePonto: batem ? JANELA_BATE_PONTO : null };
  }),
});
