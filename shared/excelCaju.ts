// Excel da Relação Financeira (modelo "RELAÇÃO CAJU - EMPRESA" do RH): blocos "VALORES =" com VR | VT | TOTAL e fórmulas.
import type { EmpresaCaju, QuinzenaCaju } from "./relacaoCaju";

const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];

/** Excel no modelo "RELAÇÃO CAJU - EMPRESA": blocos VALORES = VR | VT | TOTAL, com fórmulas. */
export async function gerarExcelCaju(e: EmpresaCaju, mes: number, ano: number): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Gestão de RH";
  const ws = wb.addWorksheet("CAJU");
  const fino = { style: "thin" as const };
  const borda = { top: fino, left: fino, bottom: fino, right: fino };
  const MOEDA = '"R$"\\ #,##0.00';
  const cel = (ref: string, valor: unknown, o: { negrito?: boolean; moeda?: boolean; esq?: boolean; tam?: number } = {}) => {
    const c = ws.getCell(ref);
    c.value = valor as never;
    c.font = { name: "Calibri", size: o.tam ?? 10, bold: !!o.negrito };
    c.alignment = { horizontal: o.esq ? "left" : "center", vertical: "middle" };
    c.border = borda;
    if (o.moeda) c.numFmt = MOEDA;
  };
  const titulo = (q: 1 | 2) => `${q}ª QUINZENA MÊS DE ${MESES[mes - 1]} ${ano}`;

  /** Escreve um bloco de quinzena a partir da linha `linha`, nas colunas [A..D] ou [F..I]. Devolve a linha da fórmula do total. */
  const bloco = (q: QuinzenaCaju, num: 1 | 2, col: string[], linha: number, comTitulo: boolean) => {
    const [cA, cB, cC, cD] = col;
    let l = linha;
    if (comTitulo) {
      ws.mergeCells(`${cA}${l}:${cD}${l}`);
      cel(`${cA}${l}`, titulo(num), { negrito: true, tam: 15 });
      ws.getRow(l).height = 19.5;
      l++;
    }
    const totais: string[] = [];
    for (const n of q.nucleos) {
      cel(`${cA}${l}`, n.rotulo, { negrito: true, esq: true }); cel(`${cB}${l}`, "R$ - VR", { negrito: true }); cel(`${cC}${l}`, "R$ - VT", { negrito: true }); cel(`${cD}${l}`, "TOTAL ", { negrito: true });
      l++;
      cel(`${cA}${l}`, "VALORES =", { esq: true }); cel(`${cB}${l}`, n.vr, { moeda: true }); cel(`${cC}${l}`, n.vt, { moeda: true });
      cel(`${cD}${l}`, { formula: `${cB}${l}+${cC}${l}`, result: n.vr + n.vt }, { moeda: true });
      totais.push(`${cD}${l}`);
      l += 2;
    }
    if (q.aux > 0) {
      cel(`${cA}${l}`, e.rotuloAux, { negrito: true, esq: true }); cel(`${cB}${l}`, "R$ - VR", { negrito: true }); cel(`${cC}${l}`, "R$ - VT", { negrito: true }); cel(`${cD}${l}`, "TOTAL ", { negrito: true });
      l++;
      cel(`${cA}${l}`, "VALORES =", { esq: true }); cel(`${cB}${l}`, 0, { moeda: true }); cel(`${cC}${l}`, 0, { moeda: true }); cel(`${cD}${l}`, q.aux, { moeda: true });
      totais.push(`${cD}${l}`);
      l += 2;
    }
    return { totais, proxima: l };
  };

  if (e.ladoALado) {
    // Sudoeste: 1ª quinzena em A–D e 2ª em F–I, lado a lado
    ws.columns = [{ width: 35.86 }, { width: 13.43 }, { width: 12.14 }, { width: 13.29 }, { width: 4 }, { width: 35.86 }, { width: 13.14 }, { width: 11 }, { width: 12 }];
    const b1 = bloco(e.q1, 1, ["A", "B", "C", "D"], 1, true);
    const b2 = bloco(e.q2, 2, ["F", "G", "H", "I"], 1, true);
    const l = Math.max(b1.proxima, b2.proxima);
    cel(`D${l}`, "TOTAL", { negrito: true }); cel(`D${l + 1}`, { formula: b1.totais.join("+"), result: e.q1.total }, { moeda: true });
    cel(`I${l}`, "TOTAL", { negrito: true }); cel(`I${l + 1}`, { formula: b2.totais.join("+"), result: e.q2.total }, { moeda: true });
    cel(`H${l + 3}`, "GERAL", { negrito: true }); cel(`I${l + 3}`, { formula: `D${l + 1}+I${l + 1}`, result: e.geral }, { moeda: true, negrito: true });
  } else {
    // Freire, Joanes, Solar: 1ª quinzena em cima, 2ª embaixo
    ws.columns = [{ width: 35.86 }, { width: 13.43 }, { width: 12.14 }, { width: 13.29 }];
    const b1 = bloco(e.q1, 1, ["A", "B", "C", "D"], 1, true);
    let l = b1.proxima;
    cel(`D${l}`, "TOTAL", { negrito: true }); const t1 = `D${l + 1}`; cel(t1, { formula: b1.totais.join("+"), result: e.q1.total }, { moeda: true });
    l += 3;
    const b2 = bloco(e.q2, 2, ["A", "B", "C", "D"], l, true);
    l = b2.proxima;
    cel(`D${l}`, "TOTAL", { negrito: true }); const t2 = `D${l + 1}`; cel(t2, { formula: b2.totais.join("+"), result: e.q2.total }, { moeda: true });
    l += 3;
    cel(`D${l}`, "GERAL ", { negrito: true }); cel(`D${l + 1}`, { formula: `${t1}+${t2}`, result: e.geral }, { moeda: true, negrito: true });
  }
  // Relação Veículo: quem recebe auxílio veículo, numa aba à parte
  if (e.veiculo.length) {
    const wv = wb.addWorksheet("VEICULO");
    wv.columns = [{ width: 38 }, { width: 30 }, { width: 14 }, { width: 14 }, { width: 14 }];
    const c2 = (ref: string, valor: unknown, o: { negrito?: boolean; moeda?: boolean; esq?: boolean; tam?: number } = {}) => {
      const c = wv.getCell(ref);
      c.value = valor as never;
      c.font = { name: "Calibri", size: o.tam ?? 10, bold: !!o.negrito };
      c.alignment = { horizontal: o.esq ? "left" : "center", vertical: "middle" };
      c.border = borda;
      if (o.moeda) c.numFmt = MOEDA;
    };
    wv.mergeCells("A1:E1");
    c2("A1", `RELAÇÃO VEÍCULO — ${e.empresa} — ${MESES[mes - 1]} ${ano}`, { negrito: true, tam: 15 });
    wv.getRow(1).height = 19.5;
    ["COLABORADOR", "NÚCLEO", "1ª QUINZENA", "2ª QUINZENA", "TOTAL"].forEach((t, i) => c2(`${"ABCDE"[i]}2`, t, { negrito: true }));
    e.veiculo.forEach((v, i) => {
      const l = i + 3;
      c2(`A${l}`, v.nome, { esq: true }); c2(`B${l}`, v.nucleo, { esq: true });
      c2(`C${l}`, v.q1, { moeda: true }); c2(`D${l}`, v.q2, { moeda: true });
      c2(`E${l}`, { formula: `C${l}+D${l}`, result: v.total }, { moeda: true });
    });
    const lt = e.veiculo.length + 3;
    c2(`D${lt}`, "TOTAL", { negrito: true });
    c2(`E${lt}`, { formula: `SUM(E3:E${lt - 1})`, result: e.auxTotal }, { moeda: true, negrito: true });
  }
  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

