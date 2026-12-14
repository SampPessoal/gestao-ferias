// Vigia da jornada: riscos trabalhistas a partir das batidas do Zorya.
//  • Hora extra acima de 2h no dia (CLT art. 59).
//  • Intervalo entre jornadas menor que 11h (CLT art. 66).
//  • Jornada acima de 6h sem 1h de almoço (CLT art. 71).
// As batidas da pessoa viram uma linha do tempo; uma pausa de 5h ou mais separa uma jornada da outra
// (assim o turno da noite, que passa da meia-noite, fica numa jornada só). Uma entrada ainda aberta
// se fecha com a batida seguinte (até 14h depois), mesmo num turno direto.
// Quem bate só entrada e saída tem o almoço pré-assinalado no Zorya: desconta o intervalo e não acusa almoço.
// Tolerância de 10 min por dia (CLT art. 58 §1º) na hora extra, na jornada de 6h e no almoço (alerta abaixo de 50 min).
import { paraMin } from "./jornada";

export const LIMITE_HE_MIN = 120;
export const INTERJORNADA_MIN = 11 * 60;
export const ALMOCO_MIN = 60;
const TOLERANCIA_DIA_MIN = 10;
const TOLERANCIA_ALMOCO_MIN = 10;
const QUEBRA_JORNADA_MIN = 5 * 60;
const FECHA_ENTRADA_MIN = 14 * 60;
/** Jornada maior que isso é batida faltando (fica em "Pontos a corrigir"), não hora extra. */
const JORNADA_MAX_MIN = 18 * 60;

export type RiscoJornada = { tipo: "horaExtra" | "interjornada" | "almoco"; data: string; texto: string; minutos: number };

const DIA = 24 * 60;
const diaMin = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 60_000);
const dataDe = (m: number) => new Date(m * 60_000).toISOString().slice(0, 10);
const br = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
export const hhmm = (m: number) => `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
const hora = (m: number) => `${String(Math.floor((((m % DIA) + DIA) % DIA) / 60)).padStart(2, "0")}:${String(((m % 60) + 60) % 60).padStart(2, "0")}`;

/**
 * @param dias data → horários batidos ("HH:MM"), dias passados completos
 * @param esperadoMin carga prevista por jornada (minutos trabalhados, sem o intervalo); null = 8h
 * @param intervaloPre intervalo pré-assinalado (min) de quem bate só entrada e saída; null = 1h quando passa de 6h
 */
export type JornadaMedida = { ini: number; fim: number; data: string; trabalhado: number; maiorPausa: number; soEntradaESaida: boolean; valida: boolean };

/** Junta as batidas em jornadas e mede cada uma (minutos trabalhados, maior pausa). */
export function medirJornadas(dias: Map<string, string[]>, intervaloPre: number | null = null): JornadaMedida[] {
  const marcas = Array.from(dias.entries())
    .flatMap(([d, hs]) => hs.map((h) => paraMin(h)).filter((m): m is number => m != null).map((m) => diaMin(d) + m))
    .sort((a, b) => a - b);
  const grupos: number[][] = [];
  for (const m of marcas) {
    const atual = grupos.at(-1);
    const gap = atual ? m - atual[atual.length - 1] : Infinity;
    if (atual && (atual.length % 2 === 1 ? gap <= FECHA_ENTRADA_MIN : gap < QUEBRA_JORNADA_MIN)) atual.push(m);
    else grupos.push([m]);
  }
  return grupos.map((j) => {
    const ini = j[0], fim = j[j.length - 1];
    // batida faltando ou jornada impossível: vai para "Pontos a corrigir"
    const valida = j.length >= 2 && j.length % 2 === 0 && fim - ini <= JORNADA_MAX_MIN;
    let trabalhado = 0, maiorPausa = 0;
    if (valida) {
      for (let i = 0; i + 1 < j.length; i += 2) trabalhado += j[i + 1] - j[i];
      for (let i = 1; i + 1 < j.length; i += 2) maiorPausa = Math.max(maiorPausa, j[i + 1] - j[i]);
      if (j.length === 2 && trabalhado > 6 * 60) trabalhado -= intervaloPre ?? ALMOCO_MIN;
    }
    return { ini, fim, data: dataDe(ini), trabalhado, maiorPausa, soEntradaESaida: j.length === 2, valida };
  });
}

/**
 * @param dias data → horários batidos ("HH:MM"), dias passados completos
 * @param esperadoMin carga prevista por jornada (minutos trabalhados, sem o intervalo); null = 8h
 * @param intervaloPre intervalo pré-assinalado (min) de quem bate só entrada e saída; null = 1h quando passa de 6h
 */
export function riscosDaJornada(dias: Map<string, string[]>, esperadoMin: number | null, intervaloPre: number | null = null): RiscoJornada[] {
  const esperado = esperadoMin ?? 8 * 60;
  const riscos: RiscoJornada[] = [];
  let fimAnterior: number | null = null;
  for (const j of medirJornadas(dias, intervaloPre)) {
    const { ini, fim, data, trabalhado, maiorPausa } = j;
    if (!j.valida) { fimAnterior = null; continue; }
    if (fimAnterior != null) {
      const descanso = ini - fimAnterior;
      if (descanso < INTERJORNADA_MIN) riscos.push({ tipo: "interjornada", data, minutos: descanso, texto: `${br(data)}: só ${hhmm(descanso)} de descanso desde a saída anterior (${hora(fimAnterior)})` });
    }
    fimAnterior = fim;
    const extra = trabalhado - esperado;
    if (extra > LIMITE_HE_MIN + TOLERANCIA_DIA_MIN) riscos.push({ tipo: "horaExtra", data, minutos: extra, texto: `${br(data)}: ${hhmm(extra)} de hora extra (trabalhou ${hhmm(trabalhado)}, ${hora(ini)}–${hora(fim)})` });
    if (!j.soEntradaESaida && trabalhado > 6 * 60 + TOLERANCIA_DIA_MIN && maiorPausa < ALMOCO_MIN - TOLERANCIA_ALMOCO_MIN) riscos.push({ tipo: "almoco", data, minutos: maiorPausa, texto: `${br(data)}: trabalhou ${hhmm(trabalhado)} com só ${maiorPausa} min de intervalo` });
  }
  return riscos;
}

/** Minutos de hora extra por mês ("AAAA-MM"), acima da carga prevista mais a tolerância de 10 min. */
export function extrasPorMes(dias: Map<string, string[]>, esperadoMin: number | null, intervaloPre: number | null = null): Map<string, number> {
  const esperado = esperadoMin ?? 8 * 60;
  const out = new Map<string, number>();
  for (const j of medirJornadas(dias, intervaloPre)) {
    if (!j.valida) continue;
    const extra = j.trabalhado - esperado;
    if (extra > TOLERANCIA_DIA_MIN) out.set(j.data.slice(0, 7), (out.get(j.data.slice(0, 7)) ?? 0) + extra);
  }
  return out;
}

/** Carga prevista por jornada a partir da jornada cadastrada (saída − entrada − intervalo). */
export function cargaPrevista(j: { entrada: string; saida: string; intervalo: number | null } | null | undefined): number | null {
  if (!j) return null;
  const e = paraMin(j.entrada), s = paraMin(j.saida);
  if (e == null || s == null) return null;
  const bruto = s > e ? s - e : s + DIA - e;
  const liquido = bruto - (j.intervalo ?? (bruto > 6 * 60 ? 60 : 0));
  return liquido > 0 ? liquido : null;
}

export const ROTULO_RISCO: Record<RiscoJornada["tipo"], string> = {
  horaExtra: "hora extra acima de 2h",
  interjornada: "descanso menor que 11h entre jornadas",
  almoco: "almoço menor que 50 min",
};

/** "3 dia(s) com hora extra acima de 2h · 1 descanso menor que 11h entre jornadas" */
export function resumoRiscos(r: RiscoJornada[]): string {
  const n = (t: RiscoJornada["tipo"]) => r.filter((x) => x.tipo === t).length;
  return (["horaExtra", "interjornada", "almoco"] as const).filter((t) => n(t)).map((t) => `${n(t)}× ${ROTULO_RISCO[t]}`).join(" · ");
}
