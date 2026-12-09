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
/** Batidas que faltaram no dia (deduzidas pela jornada). */
export type Falta = "entrada" | "intervalo" | "intervalo1" | "saida" | "saida_ou_extra";
export const ROTULO_FALTA: Record<Falta, string> = {
  entrada: "Sem batida de entrada",
  intervalo: "Não bateu o intervalo",
  intervalo1: "Faltou 1 batida do intervalo",
  saida: "Sem batida de saída",
  saida_ou_extra: "Sem saída: esqueceu ou hora extra",
};
export type Avaliacao = {
  entrada: { status: StatusEntrada; min: number; hora: string } | null;
  saida: { status: StatusSaida; min: number; hora: string } | null;
  intervalo: { min: number; previsto: number | null; excedeu: number } | null;
  trabalhado: number | null; previsto: number;
  /** Nome de cada batida, na ordem: Entrada, Saída p/ intervalo, Volta do intervalo, Saída, Extra… */
  rotulos: string[];
  faltas: Falta[];
  /** Situação agora (só faz sentido no dia de hoje). */
  situacao: "trabalhando" | "intervalo" | "saiu";
};

/** Contexto do dia: dia já encerrado (passado) ou hoje, com a hora atual em minutos. */
export type ContextoDia = { passado: boolean; agoraMin?: number };

// Janelas usadas para entender cada batida (o intervalo pode ser a qualquer hora entre entrada e saída)
const JANELA_ENTRADA_MIN = 120;  // 1ª batida até 2 h depois da entrada prevista ainda é a entrada (atrasada)
const JANELA_SAIDA_MIN = 90;     // última batida a partir de 1h30 antes da saída prevista é a saída

/**
 * Entende as batidas válidas do dia (HH:MM) pela jornada:
 * - 1ª batida perto da entrada prevista = Entrada; se a 1ª já é bem mais tarde (ex.: 13h numa jornada das 8h30), esqueceu a entrada.
 * - Última batida perto/depois da saída prevista = Saída; senão, esqueceu a saída (ou está em hora extra).
 * - As do meio são o intervalo (ida e volta), em qualquer horário. Nenhuma = não bateu o intervalo; uma só = faltou ida ou volta.
 */
export function avaliarDia(j: Jornada, horas: string[], ctx: ContextoDia | boolean): Avaliacao {
  const c: ContextoDia = typeof ctx === "boolean" ? { passado: ctx } : ctx;
  const hs = Array.from(new Set(horas.map(paraMin).filter((x): x is number => x != null))).sort((a, b) => a - b);
  const E = paraMin(j.entrada)!, S = paraMin(j.saida)!;
  const comIntervalo = (j.intervalo ?? 0) > 0 || S - E > 6 * 60;
  const previsto = S - E - (j.intervalo ?? (comIntervalo ? 60 : 0));
  const vazio: Avaliacao = { entrada: null, saida: null, intervalo: null, trabalhado: null, previsto, rotulos: [], faltas: [], situacao: "trabalhando" };
  if (!hs.length) return vazio;

  // Outro turno (madrugada / noite): não dá para comparar com esta jornada
  if (hs[0] < E - LIMITE_FORA_JORNADA_MIN || hs[0] > S + 60) {
    return { ...vazio, entrada: { status: "fora_jornada", min: Math.abs(hs[0] - E), hora: paraHora(hs[0]) }, rotulos: hs.map(() => "Fora da jornada") };
  }

  const n = hs.length;
  const idxEntrada = hs[0] <= E + JANELA_ENTRADA_MIN ? 0 : null;
  const idxSaida = n - 1 !== idxEntrada && hs[n - 1] >= S - JANELA_SAIDA_MIN ? n - 1 : null;
  const meio = hs.map((_, i) => i).filter((i) => i !== idxEntrada && i !== idxSaida);
  const agora = c.agoraMin ?? 24 * 60;
  const encerrado = c.passado || agora > S + 30;   // o expediente já deveria ter acabado
  const meioPassou = c.passado || agora > S - JANELA_SAIDA_MIN;

  const rotulos: string[] = new Array(n).fill("Extra");
  const faltas: Falta[] = [];
  if (idxEntrada != null) rotulos[idxEntrada] = "Entrada"; else faltas.push("entrada");
  if (idxSaida != null) rotulos[idxSaida] = "Saída";

  let ida: number | null = null, volta: number | null = null;
  if (comIntervalo) {
    if (meio.length >= 2) {
      ida = hs[meio[0]]; volta = hs[meio[1]];
      rotulos[meio[0]] = "Saída p/ intervalo"; rotulos[meio[1]] = "Volta do intervalo";
      for (let k = 2; k < meio.length; k++) rotulos[meio[k]] = k % 2 === 0 ? "Saída extra" : "Volta extra";
    } else if (meio.length === 1) {
      // sem entrada, a batida do meio é a volta; com entrada e sem saída (hoje), é a ida
      rotulos[meio[0]] = idxEntrada == null ? "Volta do intervalo" : idxSaida == null && !encerrado ? "Saída p/ intervalo" : "Intervalo (só 1 batida)";
      if (idxSaida != null || encerrado) faltas.push("intervalo1");
    } else if (idxSaida != null || (meioPassou && idxEntrada != null && encerrado)) {
      faltas.push("intervalo");
    }
  }
  if (idxSaida == null && encerrado) faltas.push(c.passado ? "saida" : "saida_ou_extra");

  // Situação agora (hoje)
  let situacao: Avaliacao["situacao"] = "trabalhando";
  if (idxSaida != null) situacao = "saiu";
  else if (comIntervalo && idxEntrada != null && meio.length % 2 === 1) situacao = "intervalo";

  let entrada: Avaliacao["entrada"] = null, saida: Avaliacao["saida"] = null, intervalo: Avaliacao["intervalo"] = null, trabalhado: number | null = null;
  if (idxEntrada != null) {
    const d = hs[0] - E;
    entrada = { min: Math.abs(d), hora: paraHora(hs[0]), status: d > TOLERANCIA_MIN ? "atrasado" : d < -TOLERANCIA_MIN ? "adiantado" : "no_horario" };
  }
  if (idxSaida != null) {
    const d = hs[idxSaida] - S;
    saida = { min: Math.abs(d), hora: paraHora(hs[idxSaida]), status: d < -TOLERANCIA_MIN ? "antes" : d > TOLERANCIA_MIN ? "depois" : "no_horario" };
  }
  if (ida != null && volta != null) {
    const m = volta - ida;
    intervalo = { min: m, previsto: j.intervalo, excedeu: j.intervalo != null ? Math.max(0, m - j.intervalo - TOLERANCIA_MIN) : 0 };
  }
  if (!faltas.length && idxEntrada != null && idxSaida != null && n % 2 === 0) {
    trabalhado = 0;
    for (let i = 0; i < n; i += 2) trabalhado += hs[i + 1] - hs[i];
  }
  return { entrada, saida, intervalo, trabalhado, previsto, rotulos, faltas, situacao };
}

export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}` : `${m} min`);
