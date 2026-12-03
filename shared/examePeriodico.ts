// Exame periódico na Relação de Férias.
// Regra do RH: um exame periódico por ano. Se o colaborador já fez o exame no ano das férias
// (antes ou depois delas), não precisa fazer outro na volta: aparece "Sim".

export type ExameAno = { colaboradorId: number; ano: number; realizou: boolean; dataExame: string | null };
export type SituacaoExame = { situacao: "sim" | "nao" | "isento"; data: string | null };

const anoDe = (d: unknown): number | null => {
  const s = d instanceof Date ? d.toISOString() : String(d ?? "");
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? Number(s.slice(0, 4)) : null;
};

/** Situação do exame periódico do colaborador no ano da data de saída das férias. */
export function situacaoExame(exames: ExameAno[], isentos: ReadonlySet<number>, colaboradorId: number, dataSaida: unknown): SituacaoExame {
  if (isentos.has(colaboradorId)) return { situacao: "isento", data: null };
  const ano = anoDe(dataSaida);
  if (ano == null) return { situacao: "nao", data: null };
  const feito = exames.find((e) => e.colaboradorId === colaboradorId && e.realizou && (e.ano === ano || anoDe(e.dataExame) === ano));
  return feito ? { situacao: "sim", data: feito.dataExame } : { situacao: "nao", data: null };
}

/** Texto para tabela/Excel/PDF: "Sim (10/04/2026)", "Sim", "Não" ou "Isento". */
export function textoExame(s: SituacaoExame): string {
  if (s.situacao === "isento") return "Isento";
  if (s.situacao === "nao") return "Não";
  const d = s.data && /^\d{4}-\d{2}-\d{2}/.test(s.data) ? `${s.data.slice(8, 10)}/${s.data.slice(5, 7)}/${s.data.slice(0, 4)}` : null;
  return d ? `Sim (${d})` : "Sim";
}
