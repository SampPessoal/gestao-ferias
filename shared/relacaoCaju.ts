// Relação Financeira (Relação Caju) da Planilha VR/VT: quanto foi de VR e de VT por núcleo (setor),
// por quinzena, em cada empresa — no modelo de Excel que o RH manda para o financeiro.
// Usa os mesmos totais da Relação da Contabilidade; o auxílio veículo vem numa linha à parte.

export type SetorCaju = {
  setorNome: string;
  empresaNome: string;
  totalVrQ1: number; totalVtQ1: number; totalVrQ2: number; totalVtQ2: number;
  totalGeral: number;
  totalAuxilioVeiculo?: number;
  colaboradores: { nome?: string; tipoRecebimentoCaju?: string | null; vtFixoQ1?: number | null; vtFixoQ2?: number | null }[];
};
export type NucleoCaju = { rotulo: string; vr: number; vt: number };
export type QuinzenaCaju = { nucleos: NucleoCaju[]; aux: number; total: number };
/** Quem recebe auxílio veículo na Caju (fica à parte do VR/VT: "Relação Veículo") */
export type VeiculoCaju = { nome: string; nucleo: string; q1: number; q2: number; total: number };
export type EmpresaCaju = {
  empresa: string;
  veiculo: VeiculoCaju[];
  q1: QuinzenaCaju; q2: QuinzenaCaju;
  /** VR + VT das duas quinzenas — é o total da Relação da Contabilidade */
  totalContabilidade: number;
  auxTotal: number;
  geral: number;
  rotuloAux: string;
  /** Sudoeste tem muitos núcleos: as quinzenas ficam lado a lado, como na planilha do RH */
  ladoALado: boolean;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const maiusc = (s: string) => s.toLocaleUpperCase("pt-BR").trim();

const APELIDO_FABRICA: Record<string, string> = { "PA": "PAULO AFONSO", "SMED ALAGOAS": "SMED/AL", "SMED SALVADOR": "SMED/SSA" };
/** Nome do núcleo como aparece na planilha do RH ("SUDOESTE - FÁB SEFAZ 2", "FREIRE LIVE", "FÁBRICA FREIRE"). */
export function rotuloNucleo(empresa: string, setor: string): string {
  const emp = maiusc(empresa), s = maiusc(setor);
  if (emp !== "SUDOESTE") return s;
  if (s === "SUDOESTE LIVE") return s;
  const live = /^(.*)\s+LIVE$/.exec(s);
  if (live) return `SUDOESTE - LIVE ${live[1]}`;
  const fab = /^FÁBRICA\s+(.*)$/.exec(s);
  if (fab) return `SUDOESTE - FÁB ${APELIDO_FABRICA[fab[1]] ?? fab[1]}`;
  return `SUDOESTE - ${s}`;
}

// Ordem dos núcleos da Sudoeste igual à planilha do RH; os outros vão por último, em ordem alfabética
const ORDEM_SUDOESTE = ["SUDOESTE LIVE", "SMED/AL", "SMED/SSA", "SEFAZ 2", "SAÚDE", "LIVE CAMAÇARI", "SEFAZ 1", "SSA", "PAULO AFONSO", "TRANSALVADOR", "SEDUR", "FSA", "SEMIT"];
const posicao = (empresa: string, rotulo: string) => {
  if (maiusc(empresa) === "SUDOESTE") {
    const i = ORDEM_SUDOESTE.findIndex((k) => rotulo === k || rotulo.endsWith(` ${k}`));
    return i < 0 ? 100 : i;
  }
  return /LIVE/.test(rotulo) ? 0 : 1; // Live primeiro, depois Fábrica
};

/** Como dividir cada empresa: pelos núcleos (setores) ou só em Live e Fábrica. */
export type DivisaoCaju = "nucleo" | "liveFabrica";
/** Mesma regra do Custos do Mês: setor com a palavra "Live" é Live; o resto é Fábrica. */
export const ehLive = (setor: string) => /\blive\b/i.test(setor);
const rotuloLiveFabrica = (empresa: string, setor: string) => (ehLive(setor) ? `${empresa} LIVE` : `FÁBRICA ${empresa}`);

/** Junta os núcleos com o mesmo rótulo (somando VR e VT), mantendo a ordem em que aparecem. */
function agrupar(nucleos: NucleoCaju[]): NucleoCaju[] {
  const m = new Map<string, NucleoCaju>();
  for (const n of nucleos) {
    const a = m.get(n.rotulo);
    if (a) { a.vr = r2(a.vr + n.vr); a.vt = r2(a.vt + n.vt); } else m.set(n.rotulo, { ...n });
  }
  return Array.from(m.values());
}

export function montarRelacaoCaju(setores: SetorCaju[], divisao: DivisaoCaju = "nucleo"): EmpresaCaju[] {
  const porEmpresa = new Map<string, SetorCaju[]>();
  for (const s of setores) {
    const k = maiusc(s.empresaNome || "SEM EMPRESA");
    porEmpresa.set(k, [...(porEmpresa.get(k) ?? []), s]);
  }
  const ordemEmp = ["FREIRE", "JOANES", "SOLAR", "SUDOESTE"];
  return Array.from(porEmpresa.entries())
    .sort(([a], [b]) => (ordemEmp.indexOf(a) + 1 || 99) - (ordemEmp.indexOf(b) + 1 || 99) || a.localeCompare(b))
    .map(([empresa, lista]) => {
      const ordenados = [...lista].sort((a, b) => {
        const ra = rotuloNucleo(empresa, a.setorNome), rb = rotuloNucleo(empresa, b.setorNome);
        return posicao(empresa, ra) - posicao(empresa, rb) || ra.localeCompare(rb);
      });
      let aux1 = 0, aux2 = 0;
      const veiculo: VeiculoCaju[] = [];
      for (const s of ordenados) for (const c of s.colaboradores) {
        if (c.tipoRecebimentoCaju !== "auxilio_veiculo") continue;
        const q1 = r2(c.vtFixoQ1 ?? 0), q2 = r2(c.vtFixoQ2 ?? 0);
        if (q1 + q2 > 0) veiculo.push({ nome: c.nome ?? "", nucleo: rotuloNucleo(empresa, s.setorNome), q1, q2, total: r2(q1 + q2) });
      }
      veiculo.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      for (const s of lista) {
        const total = s.totalAuxilioVeiculo ?? 0;
        if (!total) continue;
        const doAux = s.colaboradores.filter((c) => c.tipoRecebimentoCaju === "auxilio_veiculo");
        const q2 = doAux.reduce((t, c) => t + (c.vtFixoQ2 ?? 0), 0);
        aux2 += Math.min(q2, total);
        aux1 += total - Math.min(q2, total); // o que não é da 2ª quinzena vai na 1ª
      }
      const quinzena = (q: 1 | 2, aux: number): QuinzenaCaju => {
        const porSetor = ordenados.map((s) => ({
          rotulo: divisao === "liveFabrica" ? rotuloLiveFabrica(empresa, s.setorNome) : rotuloNucleo(empresa, s.setorNome),
          vr: r2(q === 1 ? s.totalVrQ1 : s.totalVrQ2), vt: r2(q === 1 ? s.totalVtQ1 : s.totalVtQ2),
        }));
        const nucleos = divisao === "liveFabrica"
          ? agrupar(porSetor).sort((a, b) => (/LIVE$/.test(a.rotulo) ? 0 : 1) - (/LIVE$/.test(b.rotulo) ? 0 : 1))
          : porSetor;
        return { nucleos, aux: r2(aux), total: r2(nucleos.reduce((t, n) => t + n.vr + n.vt, 0) + aux) };
      };
      const q1 = quinzena(1, aux1), q2 = quinzena(2, aux2);
      const totalContabilidade = r2(lista.reduce((t, s) => t + s.totalGeral, 0));
      const auxTotal = r2(aux1 + aux2);
      return {
        empresa, veiculo, q1, q2, totalContabilidade, auxTotal, geral: r2(q1.total + q2.total),
        rotuloAux: empresa === "SUDOESTE" ? "SALDO CAJU - AUX VEICULO" : "AUX - VEICULO COMERCIAL",
        ladoALado: divisao === "nucleo" && (empresa === "SUDOESTE" || ordenados.length > 3),
      };
    });
}
