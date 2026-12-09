// Jornada de trabalho e pontualidade — usado pelo servidor e pelas telas.
// Tolerância: art. 58, §1º da CLT — variações de até 5 minutos por marcação não contam como atraso nem como extra.

export const TOLERANCIA_MIN = 5;
/** Diferença acima disso (3 h) não é atraso: a pessoa trabalhou noutro turno — a jornada do cadastro deve estar errada. */
export const LIMITE_FORA_JORNADA_MIN = 180;

export type Jornada = { entrada: string; saida: string; intervalo: number | null; fonte: "cadastro" | "estimada" };

export const paraMin = (h: string | null | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(h ?? "").trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const paraHora = (min: number) => `${String(Math.floor(((min % 1440) + 1440) % 1440 / 60)).padStart(2, "0")}:${String(((min % 60) + 60) % 60).padStart(2, "0")}`;

/** "1", "1h", "01:00", "1:30", "60" (min) → minutos de intervalo. */
export function intervaloEmMin(v: string | null | undefined): number | null {
  const s = String(v ?? "").trim().toLowerCase().replace(",", ".");
  if (!s) return null;
  const hm = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  const n = Number(s.replace(/h(oras?)?$/, "").trim());
  if (!Number.isFinite(n) || n < 0) return null;
  return n <= 4 ? Math.round(n * 60) : Math.round(n); // até 4 = horas; acima = minutos
}

/** Jornada do cadastro (entrada e saída preenchidas), ou null. */
export function jornadaDoCadastro(entrada?: string | null, saida?: string | null, intervalo?: string | null): Jornada | null {
  const e = paraMin(entrada), s = paraMin(saida);
  if (e == null || s == null || s <= e) return null;
  return { entrada: paraHora(e), saida: paraHora(s), intervalo: intervaloEmMin(intervalo), fonte: "cadastro" };
}

const mediana = (v: number[]) => { const o = [...v].sort((a, b) => a - b); const m = Math.floor(o.length / 2); return o.length % 2 ? o[m] : Math.round((o[m - 1] + o[m]) / 2); };
const arred = (min: number, passo = 30) => Math.round(min / passo) * passo;

/**
 * Jornada estimada pelo histórico de batidas: mediana da 1ª e da última batida dos dias completos,
 * arredondadas para a meia hora mais próxima. Precisa de pelo menos 5 dias completos.
 */
export function estimarJornada(dias: { horas: string[] }[]): Jornada | null {
  const completos = dias.map((d) => d.horas.map(paraMin).filter((x): x is number => x != null).sort((a, b) => a - b)).filter((h) => h.length >= 2 && h.length % 2 === 0);
  if (completos.length < 5) return null;
  const e = arred(mediana(completos.map((h) => h[0]))), s = arred(mediana(completos.map((h) => h[h.length - 1])));
  if (s <= e) return null;
  const comIntervalo = completos.filter((h) => h.length >= 4).map((h) => h[2] - h[1]);
  return { entrada: paraHora(e), saida: paraHora(s), intervalo: comIntervalo.length >= 3 ? arred(mediana(comIntervalo), 15) : null, fonte: "estimada" };
}

export type StatusEntrada = "adiantado" | "no_horario" | "atrasado" | "fora_jornada";
export type StatusSaida = "antes" | "no_horario" | "depois";
export type Avaliacao = {
  entrada: { status: StatusEntrada; min: number; hora: string } | null;
  saida: { status: StatusSaida; min: number; hora: string } | null; // só quando o dia está fechado (nº par de batidas)
  intervalo: { min: number; previsto: number | null; excedeu: number } | null;
  trabalhado: number | null; previsto: number;
};

/** Compara as batidas válidas do dia (HH:MM, em ordem) com a jornada. */
export function avaliarDia(j: Jornada, horas: string[], fechado: boolean): Avaliacao {
  const hs = horas.map(paraMin).filter((x): x is number => x != null).sort((a, b) => a - b);
  const je = paraMin(j.entrada)!, js = paraMin(j.saida)!;
  const previsto = js - je - (j.intervalo ?? 0);
  let entrada: Avaliacao["entrada"] = null, saida: Avaliacao["saida"] = null, intervalo: Avaliacao["intervalo"] = null, trabalhado: number | null = null;
  if (hs.length) {
    const d = hs[0] - je;
    entrada = { min: Math.abs(d), hora: paraHora(hs[0]),
      status: Math.abs(d) > LIMITE_FORA_JORNADA_MIN ? "fora_jornada" : d > TOLERANCIA_MIN ? "atrasado" : d < -TOLERANCIA_MIN ? "adiantado" : "no_horario" };
  }
  const outroTurno = entrada?.status === "fora_jornada";
  if (fechado && !outroTurno && hs.length >= 2 && hs.length % 2 === 0) {
    const ult = hs[hs.length - 1];
    const d = ult - js;
    saida = { min: Math.abs(d), hora: paraHora(ult), status: d < -TOLERANCIA_MIN ? "antes" : d > TOLERANCIA_MIN ? "depois" : "no_horario" };
    trabalhado = 0;
    for (let i = 0; i < hs.length; i += 2) trabalhado += hs[i + 1] - hs[i];
  }
  if (!outroTurno && hs.length >= 3) {
    const m = hs[2] - hs[1];
    intervalo = { min: m, previsto: j.intervalo, excedeu: j.intervalo != null ? Math.max(0, m - j.intervalo - TOLERANCIA_MIN) : 0 };
  }
  return { entrada, saida, intervalo, trabalhado, previsto };
}

export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m} min`);
