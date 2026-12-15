// Contas das datas de férias (mesmas regras da Relação de Férias), usadas no planejamento e pela Júlia:
//  • Fim = saída + dias − 1.
//  • Retorno = primeiro dia útil depois do fim (pula sábado, domingo e feriados nacionais, da Bahia e de Salvador).
//  • Saída só de segunda a quarta e nunca no feriado nem a menos de 48h dele.

function pascoa(y: number): string {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m2 = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m2 + 114) / 31);
  const dia = ((h + l - 7 * m2 + 114) % 31) + 1;
  return `${y}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}
export const somarDiasIso = (iso: string, n: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const FIXOS: Record<string, string> = {
  "01-01": "Confraternização Universal", "04-21": "Tiradentes", "05-01": "Dia do Trabalho", "09-07": "Independência do Brasil",
  "10-12": "Nossa Senhora Aparecida", "11-02": "Finados", "11-15": "Proclamação da República", "11-20": "Dia da Consciência Negra",
  "12-25": "Natal", "07-02": "Independência da Bahia (2 de Julho)", "06-24": "São João", "12-08": "Nossa Senhora da Conceição",
};

/** Feriados do ano (data → nome). */
export function feriadosDoAno(ano: number): Map<string, string> {
  const m = new Map<string, string>(Object.entries(FIXOS).map(([md, n]) => [`${ano}-${md}`, n]));
  const p = pascoa(ano);
  m.set(somarDiasIso(p, -48), "Carnaval (segunda-feira)");
  m.set(somarDiasIso(p, -47), "Carnaval (terça-feira)");
  m.set(somarDiasIso(p, -2), "Sexta-feira Santa");
  m.set(p, "Páscoa");
  m.set(somarDiasIso(p, 60), "Corpus Christi");
  return m;
}
const ehFeriado = (iso: string) => feriadosDoAno(Number(iso.slice(0, 4))).get(iso) ?? null;
const diaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay();

/** Último dia de férias. */
export const calcFim = (saida: string, dias: number) => (saida && dias > 0 ? somarDiasIso(saida, dias - 1) : "");

/** Primeiro dia útil depois do fim. */
export function calcRetorno(fim: string): string {
  if (!fim) return "";
  let d = somarDiasIso(fim, 1);
  for (let i = 0; i < 30; i++) {
    const w = diaSemana(d);
    if (w !== 0 && w !== 6 && !ehFeriado(d)) return d;
    d = somarDiasIso(d, 1);
  }
  return "";
}

const br = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const NOMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Regra da saída: segunda a quarta, sem feriado no dia nem nos 2 dias seguintes. null = pode. */
export function problemaSaida(saida: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(saida)) return null;
  const w = diaSemana(saida);
  if (w === 0 || w >= 4) return `${br(saida)} cai numa ${NOMES[w]}. Férias só podem começar de segunda a quarta.`;
  for (let h = 0; h <= 2; h++) {
    const d = somarDiasIso(saida, h);
    const f = ehFeriado(d);
    if (f) return h === 0 ? `${br(saida)} é feriado (${f}). Não pode começar férias em feriado.` : `${br(saida)} está a menos de 48h do feriado de ${f} (${br(d)}).`;
  }
  return null;
}

/** Texto gravado no planejamento: "dd/mm/aaaa a dd/mm/aaaa" (saída a fim). */
export const textoPlanejamento = (saida: string, dias: number) => (saida && dias > 0 ? `${br(saida)} a ${br(calcFim(saida, dias))}` : "");
