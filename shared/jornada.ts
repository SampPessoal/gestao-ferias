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
  if (e == null || s == null || s === e) return null; // saída antes da entrada = turno da noite (sai no dia seguinte)
  return { entrada: paraHora(e), saida: paraHora(s), intervalo: intervaloEmMin(intervalo), fonte: "cadastro" };
}

// ── Turno da noite (ex.: 12x36 das 19:00 às 07:00) ──
/** A jornada termina no dia seguinte (saída antes da entrada no relógio). */
export function ehNoturna(j: Pick<Jornada, "entrada" | "saida"> | null | undefined): boolean {
  if (!j) return false;
  const e = paraMin(j.entrada), s = paraMin(j.saida);
  return e != null && s != null && s < e;
}
/** Saída em minutos contados desde o início do dia da entrada (07:00 do dia seguinte = 31*60). */
export const saidaEmMin = (j: Pick<Jornada, "entrada" | "saida">) => (paraMin(j.saida) ?? 0) + (ehNoturna(j) ? 24 * 60 : 0);
/** Horário que separa os turnos: batida antes dele é do turno que começou no dia anterior. */
export const corteNoturno = (j: Pick<Jornada, "entrada" | "saida">) => Math.round(((paraMin(j.saida) ?? 0) + (paraMin(j.entrada) ?? 0)) / 2);
/**
 * No turno da noite, as batidas da manhã (antes do corte) pertencem ao turno que começou na véspera:
 * vão para o dia anterior como "25:00" (= 01:00 do dia seguinte). Fora do turno da noite, devolve igual.
 */
export function juntarTurnoNoturno(porDia: Map<string, string[]>, j: Jornada | null, diaAnterior: (d: string) => string): Map<string, string[]> {
  if (!j || !ehNoturna(j)) return porDia;
  const corte = corteNoturno(j);
  const out = new Map<string, string[]>();
  const por = (d: string, h: string) => out.set(d, [...(out.get(d) ?? []), h]);
  for (const [d, hs] of Array.from(porDia.entries())) for (const h of hs) {
    const m = paraMin(h);
    if (m != null && m < 24 * 60 && m < corte) por(diaAnterior(d), `${String(Math.floor(m / 60) + 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
    else por(d, h);
  }
  for (const [d, hs] of Array.from(out.entries())) out.set(d, hs.sort((a, b) => (paraMin(a) ?? 0) - (paraMin(b) ?? 0)));
  return out;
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
  const E = paraMin(j.entrada)!, S = saidaEmMin(j);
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

// ── Pontos a corrigir (relatório para o colaborador ajustar no Zorya) ──
// Regra: primeiro conta as batidas. 4 batidas (ou 2 num dia curto, até 6 h) = dia completo, mesmo com atraso.
// Faltando alguma, compara com os horários de costume da pessoa naquele mês para dizer qual ficou faltando.
export type ItemCorrecao = { tipo: "entrada" | "almoco" | "almoco1" | "saida" | "impar" | "repetida" | "semPonto"; texto: string; previsto: string | null };
/** Horários de costume: entrada, saída p/ almoço, volta, saída (em minutos). */
export type Costume = { E: number; L1: number; L2: number; S: number; fonte: "batidas" | "jornada" };

const medianaB = (xs: number[]) => { const o = [...xs].sort((a, b) => a - b); return o[Math.floor((o.length - 1) / 2)]; };
const minutosDoDia = (horas: string[]) => Array.from(new Set(horas.map(paraMin).filter((x): x is number => x != null))).sort((a, b) => a - b);

/** Costume do período: pelos dias com exatamente 4 batidas (pelo menos 3); senão, pela jornada (almoço no meio do expediente). */
export function costumeDoPeriodo(dias: string[][], j: Jornada | null): Costume | null {
  const completos = dias.map(minutosDoDia).filter((h) => h.length === 4);
  if (completos.length >= 3) return { E: medianaB(completos.map((h) => h[0])), L1: medianaB(completos.map((h) => h[1])), L2: medianaB(completos.map((h) => h[2])), S: medianaB(completos.map((h) => h[3])), fonte: "batidas" };
  if (!j) return null;
  const E = paraMin(j.entrada)!, S = saidaEmMin(j), iv = j.intervalo ?? 60;
  const L1 = E + Math.round((S - E - iv) / 2 / 30) * 30;
  return { E, L1, L2: L1 + iv, S, fonte: "jornada" };
}

/** Escolhe a qual horário de costume cada batida corresponde (na ordem), com a menor diferença total. */
function encaixar(hs: number[], alvo: number[]): { usados: number[]; custo: number }[] {
  const out: { usados: number[]; custo: number }[] = [];
  const rec = (i: number, ini: number, usados: number[], custo: number) => {
    if (i === hs.length) { out.push({ usados, custo }); return; }
    for (let k = ini; k <= alvo.length - (hs.length - i); k++) rec(i + 1, k + 1, [...usados, k], custo + Math.abs(hs[i] - alvo[k]));
  };
  rec(0, 0, [], 0);
  return out.sort((a, b) => a.custo - b.custo);
}

/** O que falta bater num dia já encerrado (vazio = dia completo). */
export function faltandoNoDia(c: Costume | null, horas: string[], opts: { fimDeSemana?: boolean } = {}): ItemCorrecao[] {
  const hs = minutosDoDia(horas);
  const n = hs.length;
  if (n === 0 || n === 4) return [];
  if (n > 4 && n % 2 === 0) return [];
  if (n === 5 && c) {
    // 4 batidas normais + 1 sem par: acha qual sobra (a que, tirada, deixa as outras 4 mais perto do costume)
    const alvo4 = [c.E, c.L1, c.L2, c.S];
    let sobra = 0, menor = Infinity;
    for (let k = 0; k < 5; k++) { const r = hs.filter((_, i) => i !== k); const custo = r.reduce((t, h, i) => t + Math.abs(h - alvo4[i]), 0); if (custo < menor) { menor = custo; sobra = k; } }
    return [{ tipo: "impar", texto: `Par da batida das ${paraHora(hs[sobra])} (saiu e não voltou, ou voltou sem bater a saída)`, previsto: null }];
  }
  if (n > 4 || !c) return n % 2 ? [{ tipo: "impar", texto: `${n} batida(s), número ímpar: falta uma`, previsto: null }] : [];
  const alvo = [c.E, c.L1, c.L2, c.S];
  const ops = encaixar(hs, alvo);
  const melhor = ops[0];
  // 2 batidas começando no horário de entrada, num dia curto (até 6 h): meio expediente, não precisa de almoço.
  // Em dia de semana só vale se a 2ª batida for a saída (não a saída para o almoço: aí esqueceu a volta e a saída).
  if (n === 2 && melhor.usados[0] === 0 && hs[1] - hs[0] <= 360 && (melhor.usados[1] === 3 || opts.fimDeSemana)) return [];
  // Duas batidas seguidas com ~1 h entre elas (30 min a 2h30), longe da entrada = o almoço (mesmo fora do horário de costume)
  const iv = c.L2 - c.L1;
  const pares = [0, 1].filter((k) => k + 1 < n && hs[k + 1] - hs[k] >= 30 && hs[k + 1] - hs[k] <= 150 && hs[k] >= c.E + 120)
    .sort((a, b) => Math.abs(hs[a + 1] - hs[a] - iv) - Math.abs(hs[b + 1] - hs[b] - iv));
  let falta: number[];
  let pelaDupla = false;
  if (pares.length && (n === 2 || n === 3)) {
    pelaDupla = true;
    falta = n === 2 ? [0, 3] : pares[0] === 0 ? [0] : [3];
  } else falta = [0, 1, 2, 3].filter((k) => !melhor.usados.includes(k));
  const itens: ItemCorrecao[] = [];
  if (falta.includes(0)) itens.push({ tipo: "entrada", texto: "Entrada", previsto: paraHora(c.E) });
  const f1 = falta.includes(1), f2 = falta.includes(2);
  if (f1 && f2) itens.push({ tipo: "almoco", texto: "Saída para o almoço e volta do almoço", previsto: `${paraHora(c.L1)} e ${paraHora(c.L2)}` });
  else if (f1 || f2) {
    // Dúvida real entre saída e volta: a outra opção fica quase tão boa (menos de 30 min de diferença)
    const outra = pelaDupla ? undefined : ops.find((o) => { const fa = [0, 1, 2, 3].filter((k) => !o.usados.includes(k)); return fa.length === falta.length && fa.includes(f1 ? 2 : 1) && !fa.includes(f1 ? 1 : 2) && fa.every((k) => k === 1 || k === 2 || falta.includes(k)); });
    if (outra && outra.custo - melhor.custo < 30) itens.push({ tipo: "almoco1", texto: "Saída ou volta do almoço (só uma foi batida)", previsto: `${paraHora(c.L1)} ou ${paraHora(c.L2)}` });
    else itens.push(f1 ? { tipo: "almoco1", texto: "Saída para o almoço", previsto: paraHora(c.L1) } : { tipo: "almoco1", texto: "Volta do almoço", previsto: paraHora(c.L2) });
  }
  if (falta.includes(3)) itens.push({ tipo: "saida", texto: "Saída da empresa", previsto: paraHora(c.S) });
  return itens;
}

/**
 * Batidas da madrugada (antes das 5h) de um dia em que a pessoa não bateu mais nada até o costume de entrada
 * são a saída do dia anterior, quando o anterior ficou com número ímpar. Devolve as horas já juntadas
 * ("25:19" = 01:19 do dia seguinte, para a conta) por data.
 */
export function juntarMadrugada(porDia: Map<string, string[]>, diaAnterior: (d: string) => string): Map<string, string[]> {
  const out = new Map(Array.from(porDia.entries()).map(([d, h]) => [d, [...h].sort()]));
  for (const d of Array.from(out.keys()).sort()) {
    const h = out.get(d)!;
    const ant = out.get(diaAnterior(d));
    if (!ant) continue;
    // Noite extra (ex.: implantação): o dia anterior só tem batidas do fim da tarde/noite e a pessoa saiu de manhã.
    // Aí tudo o que ela bateu de manhã cedo (até 12h) é o fim daquele turno, como o Zorya conta.
    const noite = ant.every((x) => (paraMin(x) ?? 0) >= 16 * 60) && (ant.length % 2 === 1 || (paraMin(ant[ant.length - 1]) ?? 0) >= 23 * 60);
    const cedo = h.filter((x) => (paraMin(x) ?? 9999) < (noite ? 12 : 5) * 60);
    if (!cedo.length || (!noite && ant.length % 2 === 0)) continue;
    out.set(diaAnterior(d), [...ant, ...cedo.map((x) => paraHora(paraMin(x)!).replace(/^(\d{2})/, (m) => String(Number(m) + 24)))]);
    const resto = h.filter((x) => !cedo.includes(x));
    if (resto.length) out.set(d, resto); else out.delete(d);
  }
  return out;
}
