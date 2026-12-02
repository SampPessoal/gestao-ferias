// Abonos por mês do calendário (pela data em que a pessoa tirou o abono, não pelo ano de referência).
// Um abono de 2 dias pode cair em meses diferentes (30/09 e 01/10): conta em cada mês o dia que caiu nele.

export type AbonoDatas = { colaboradorId: number; dataAbono: unknown; dataAbono2?: unknown; diasAbonados?: number | null };

const iso = (d: unknown): string | null => {
  if (!d) return null;
  if (d instanceof Date) return d.toISOString().slice(0, 10);
  const s = String(d);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
};

/** Datas (YYYY-MM-DD) dos dias de abono do registro. */
export function diasDoAbono(a: AbonoDatas): string[] {
  const d1 = iso(a.dataAbono), d2 = iso(a.dataAbono2);
  const ds = d1 ? [d1] : [];
  if (d2 && d2 !== d1 && Number(a.diasAbonados ?? 2) >= 2) ds.push(d2);
  return ds;
}

/** Quantos dias deste abono caem no mês (1–12) do ano. */
export function diasNoMes(a: AbonoDatas, ano: number, mes: number): number {
  const p = `${ano}-${String(mes).padStart(2, "0")}`;
  return diasDoAbono(a).filter((d) => d.startsWith(p)).length;
}

export type ResumoMes = { mes: number; pessoas: number; dias: number };

/** Resumo dos 12 meses do ano: pessoas diferentes que tiraram abono e total de dias. */
export function resumoAbonosPorMes(lista: AbonoDatas[], ano: number): ResumoMes[] {
  return Array.from({ length: 12 }, (_, i) => {
    const mes = i + 1;
    const doMes = lista.filter((a) => diasNoMes(a, ano, mes) > 0);
    return { mes, pessoas: new Set(doMes.map((a) => a.colaboradorId)).size, dias: doMes.reduce((s, a) => s + diasNoMes(a, ano, mes), 0) };
  });
}
