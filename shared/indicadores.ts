// Painel de indicadores (People Analytics): contas puras, testáveis.
//  • Quadro (ativos no fim do mês), admissões, desligamentos e rotatividade (turnover).
//  • Absenteísmo: dias de atestado + faltas sem justificativa do Zorya ÷ (quadro × dias úteis).
//  • Tempo de casa dos ativos.

export type ColabIndicador = { id: number; status: string; admissao: string | null; dataDemissao: string | null; empresa: string | null; setor: string | null };
export type MesIndicador = {
  mes: string;            // "AAAA-MM"
  quadro: number;         // ativos no último dia do mês
  admissoes: number;
  desligamentos: number;
  rotatividade: number;   // % = ((admissões + desligamentos) / 2) / quadro médio
  diasAtestado: number;
  faltas: number;         // dias de trabalho sem batida e sem justificativa (Zorya)
  diasUteis: number;
  absenteismo: number;    // % = (atestado + faltas) / (quadro médio × dias úteis)
};

const r1 = (n: number) => Math.round(n * 10) / 10;
export const fimDoMes = (mes: string) => { const [y, m] = mes.split("-").map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const mesAnterior = (mes: string) => { const [y, m] = mes.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; };

/** Os últimos n meses até o mês de "hoje" (inclusive), do mais antigo para o mais novo. */
export function ultimosMeses(hoje: string, n: number): string[] {
  const out: string[] = [];
  let m = hoje.slice(0, 7);
  for (let i = 0; i < n; i++) { out.unshift(m); m = mesAnterior(m); }
  return out;
}

/** Dias de segunda a sexta no mês, tirando os feriados informados (até "ate", quando o mês ainda não acabou). */
export function diasUteis(mes: string, feriados: Set<string> = new Set(), ate?: string): number {
  const fim = ate && ate < fimDoMes(mes) ? ate : fimDoMes(mes);
  let n = 0;
  for (let d = `${mes}-01`; d <= fim; d = new Date(Date.parse(`${d}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) {
    const w = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (w !== 0 && w !== 6 && !feriados.has(d)) n++;
  }
  return n;
}

/** Ativo no dia: já admitido e (sem demissão ou demitido depois). Inativo sem data de demissão não entra no histórico. */
export function ativoEm(c: ColabIndicador, dia: string): boolean {
  if (!c.admissao || c.admissao > dia) return false;
  if (c.status === "ativo") return true;
  return !!c.dataDemissao && c.dataDemissao > dia;
}

/** Atestados: dias de afastamento caem no mês do início. */
export function serieMensal(d: {
  meses: string[];
  hoje: string;
  colabs: ColabIndicador[];
  atestados: { colaboradorId: number; dataInicio: string; dias: number }[];
  faltasPorMes: Map<string, number>;
  feriados?: Set<string>;
}): MesIndicador[] {
  return d.meses.map((mes) => {
    const fim = fimDoMes(mes) > d.hoje ? d.hoje : fimDoMes(mes);
    const inicioDia = `${mes}-01`;
    const vespera = new Date(Date.parse(`${inicioDia}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const quadro = d.colabs.filter((c) => ativoEm(c, fim)).length;
    const quadroIni = d.colabs.filter((c) => ativoEm(c, vespera)).length;
    const admissoes = d.colabs.filter((c) => c.admissao && c.admissao.slice(0, 7) === mes).length;
    const desligamentos = d.colabs.filter((c) => c.status !== "ativo" && c.dataDemissao && c.dataDemissao.slice(0, 7) === mes).length;
    const medio = (quadro + quadroIni) / 2 || quadro || 1;
    const diasAtestado = d.atestados.filter((a) => a.dataInicio.slice(0, 7) === mes).reduce((t, a) => t + (a.dias || 0), 0);
    const faltas = d.faltasPorMes.get(mes) ?? 0;
    const uteis = diasUteis(mes, d.feriados, d.hoje);
    return {
      mes, quadro, admissoes, desligamentos,
      rotatividade: r1((((admissoes + desligamentos) / 2) / medio) * 100),
      diasAtestado, faltas, diasUteis: uteis,
      absenteismo: uteis ? r1(((diasAtestado + faltas) / (medio * uteis)) * 100) : 0,
    };
  });
}

export const FAIXAS_TEMPO_CASA = [
  { rotulo: "Até 3 meses", ate: 3 },
  { rotulo: "3 a 12 meses", ate: 12 },
  { rotulo: "1 a 2 anos", ate: 24 },
  { rotulo: "2 a 5 anos", ate: 60 },
  { rotulo: "Mais de 5 anos", ate: Infinity },
] as const;

export const mesesEntre = (de: string, ate: string) => {
  const [y1, m1, d1] = de.split("-").map(Number), [y2, m2, d2] = ate.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
};

/** Ativos por faixa de tempo de casa e a média em meses. */
export function tempoDeCasa(colabs: ColabIndicador[], hoje: string) {
  const ativos = colabs.filter((c) => c.status === "ativo" && c.admissao && c.admissao <= hoje);
  const meses = ativos.map((c) => mesesEntre(c.admissao!, hoje));
  const faixas = FAIXAS_TEMPO_CASA.map((f, i) => ({
    faixa: f.rotulo,
    pessoas: meses.filter((m) => m < f.ate && (i === 0 || m >= FAIXAS_TEMPO_CASA[i - 1].ate)).length,
  }));
  return { faixas, mediaMeses: meses.length ? r1(meses.reduce((a, b) => a + b, 0) / meses.length) : 0, total: ativos.length };
}

export const textoMeses = (m: number) => (m < 12 ? `${Math.round(m)} meses` : `${r1(m / 12).toString().replace(".", ",")} anos`);
