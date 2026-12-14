// Vigia da jornada (risco trabalhista), a partir do ponto do Zorya:
//  • batidas guardadas dos últimos 30 dias → hora extra acima de 2h, descanso menor que 11h, sem 1h de almoço;
//  • banco de horas do Zorya (/timesheet) → saldo muito negativo ou muito positivo.
// Aparece em Pendências e na Júlia.
import { z } from "zod/v4";
import { protectedProcedure, router } from "./_core/trpc";
import { hojeBahia, somarDias } from "./juliaDia";
import { batidasGuardadas, jornadasDosAtivos } from "./jornada";
import { cargaPrevista, hhmm, resumoRiscos, riscosDaJornada, type RiscoJornada } from "../shared/vigiaJornada";
import { normalizarNome } from "../shared/zorya";

export const DIAS_VIGIA = 30;
/** Saldo de banco de horas que já pede atenção (para mais ou para menos). */
export const LIMITE_BANCO_MIN = 40 * 60;

export type PessoaVigia = { id: number; nome: string; riscos: RiscoJornada[]; banco: number | null };

const nomeBonito = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (m) => m.toLowerCase());
const minDeTexto = (h: string | null | undefined) => { const m = /^(-)?(\d+):(\d{2})/.exec(String(h ?? "").trim()); if (!m) return null; const v = Number(m[2]) * 60 + Number(m[3]); return m[1] ? -v : v; };

let _cacheBanco: { dia: string; mapa: Map<number, number> } | null = null;
/** Saldo atual do banco de horas de quem usa banco, por colaborador (minutos). Uma consulta ao Zorya por dia. */
export async function bancoDeHoras(): Promise<Map<number, number>> {
  const hoje = hojeBahia();
  if (_cacheBanco?.dia === hoje) return _cacheBanco.mapa;
  const mapa = new Map<number, number>();
  const { configZorya, ligarColaboradores, paraYYYYMMDD } = await import("./zorya");
  const { chamar } = await import("./zoryaEspelho");
  const { cadastrosGuardados } = await import("./zoryaFolha");
  const cfg = await configZorya();
  if (!cfg.token) return mapa;
  const ontem = somarDias(hoje, -1);
  const inicio = `${ontem.slice(0, 8)}01`;
  // O Zorya pede um empregador por consulta
  const totais: Record<string, unknown>[] = [];
  for (const e of cfg.empregadores) {
    const q = new URLSearchParams({ startDate: paraYYYYMMDD(inicio), endDate: paraYYYYMMDD(ontem), employerId: String(e.id) });
    const r = await chamar<Record<string, unknown>[]>(cfg.token, "/timesheet", q, 120_000);
    if (Array.isArray(r)) totais.push(...r);
  }
  const guardados = await cadastrosGuardados();
  const nomePorCad = new Map(guardados.map((g) => [String(g.id), g.nome]));
  const ligados = await ligarColaboradores(guardados.map((g) => g.nome));
  for (const t of totais) {
    const usa = t["usa-banco-de-horas"] === true || t["usa-banco-de-horas"] === "true" || t["usa-banco-de-horas"] === 1;
    const saldo = minDeTexto(t["saldo-atual"] as string);
    const nome = nomePorCad.get(String(t.colaborador ?? ""));
    const id = nome ? ligados.get(normalizarNome(nome))?.id : undefined;
    if (!usa || saldo == null || !id) continue;
    mapa.set(id, saldo);
  }
  _cacheBanco = { dia: hoje, mapa };
  return mapa;
}

/** Riscos de todos os ativos nos últimos 30 dias (até ontem). */
export async function vigiarJornadas(opts: { comBanco?: boolean } = {}): Promise<{ inicio: string; fim: string; pessoas: PessoaVigia[]; bancoErro: string | null }> {
  const hoje = hojeBahia();
  const fim = somarDias(hoje, -1), inicio = somarDias(hoje, -DIAS_VIGIA);
  // um dia a mais antes, para medir o descanso da primeira jornada
  const [{ mapa, info }, batidas] = await Promise.all([jornadasDosAtivos(), batidasGuardadas(somarDias(inicio, -1), fim)]);
  let banco = new Map<number, number>();
  let bancoErro: string | null = null;
  if (opts.comBanco !== false) {
    try { banco = await bancoDeHoras(); } catch (e) { bancoErro = (e as Error).message; }
  }
  const pessoas: PessoaVigia[] = [];
  for (const [id, a] of Array.from(info.entries())) {
    const dias = batidas.get(id);
    const riscos = dias ? riscosDaJornada(dias, cargaPrevista(mapa.get(id)), mapa.get(id)?.intervalo ?? null).filter((r) => r.data >= inicio) : [];
    const b = banco.get(id) ?? null;
    const bancoAlto = b != null && Math.abs(b) >= LIMITE_BANCO_MIN ? b : null;
    if (riscos.length || bancoAlto != null) pessoas.push({ id, nome: nomeBonito(a.nome), riscos, banco: bancoAlto });
  }
  pessoas.sort((x, y) => y.riscos.length - x.riscos.length || x.nome.localeCompare(y.nome, "pt-BR"));
  return { inicio, fim, pessoas, bancoErro };
}

export const textoBanco = (m: number) => `banco de horas ${m < 0 ? "negativo" : "positivo"} em ${m < 0 ? "-" : "+"}${hhmm(Math.abs(m))}`;

/** Detalhe de uma pessoa numa linha (Pendências). */
export function detalheVigia(p: PessoaVigia): string {
  return [resumoRiscos(p.riscos), p.banco != null ? textoBanco(p.banco) : ""].filter(Boolean).join(" · ");
}

export const vigiaJornadaRouter = router({
  listar: protectedProcedure.input(z.object({}).optional()).query(() => vigiarJornadas()),
});
