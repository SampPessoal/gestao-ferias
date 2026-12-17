// Excel da Planilha VR/VT no modelo do RH (planilha "VT VR - <MÊS> - <ANO>"):
// uma aba por setor (Relação da Contabilidade) ou por empresa + Live/Fábrica (Relação de Pedido),
//   BENEFÍCIO: CAJU <EMPRESA> - ( <SETOR> )
//   MÊS DE COMPETÊNCIA : <MÊS> / <ANO> - <N> DIAS ÚTEIS
//   1ª QUINZENA <n> DIAS | 2ª QUINZENA <n> DIAS
//   COLABORADOR | EMPRESA / SETOR | QTD DIAS | VALOR VR | TOTAL VR 1ª | QTD VT | VALOR VT | VALOR VT 1ª | TOTAL VR E VT 1ª | ... 2ª ... | GERAL VR | DESCONTOS VR
// e a linha "OBSERVAÇÕES" com os totais (fórmulas, para continuar certo se alguém mexer). No fim, uma aba RESUMO.
import type { Worksheet } from "exceljs";

export type LinhaVRVT = {
  nome: string;
  setorOrigem?: string;
  diasVrQ1: number; diasVrQ2: number; diasVtQ1: number; diasVtQ2: number;
  valorVR: number; valorVT: number;
  totalVrQ1: number; totalVrQ2: number; totalVtQ1: number; totalVtQ2: number;
  vtFixoQ1?: number | null; vtFixoQ2?: number | null;
  descontoVR: number;
  tipoRecebimentoCaju?: string | null;
};
export type BlocoVRVT = { setorNome: string; empresaNome: string; colaboradores: LinhaVRVT[] };

const FONTE = "Arial";
const AZUL = "FFDDEBF7", AZUL_ESCURO = "FF1F4E79";
const LILAS = "FFEDE7F6", LILAS_ESCURO = "FF5B3A8E";
const VERDE = "FFE2EFDA", CINZA = "FFF2F2F2", LARANJA = "FFFCE4D6";
const MOEDA = '"R$" #,##0.00;[Red]-"R$" #,##0.00;"-"';
const fmtBR = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function nomeAba(base: string, usados: Set<string>) {
  let n = base.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().toUpperCase().slice(0, 31) || "ABA";
  let i = 2;
  while (usados.has(n)) { const suf = ` (${i++})`; n = n.slice(0, 31 - suf.length) + suf; }
  usados.add(n);
  return n;
}

function borda(ws: Worksheet, r1: number, c1: number, r2: number, c2: number) {
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
    ws.getCell(r, c).border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } };
  }
}

function abaDoBloco(ws: Worksheet, b: BlocoVRVT, o: { mesAno: string; diasUteis: number; diasQ1: number; diasQ2: number; mostrarSetor: boolean }) {
  // Colunas: A colaborador | B empresa/setor | C–I 1ª quinzena | J–P 2ª quinzena | Q geral VR | R descontos
  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 4, showGridLines: false }];
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
  ws.columns = [
    { width: 40 }, { width: 30 }, { width: 8 }, { width: 13 }, { width: 15 }, { width: 8 }, { width: 13 }, { width: 15 }, { width: 17 },
    { width: 8 }, { width: 13 }, { width: 15 }, { width: 8 }, { width: 13 }, { width: 15 }, { width: 17 }, { width: 15 }, { width: 15 },
  ];
  const FIM_Q1 = 9, INI_Q2 = 10, ULT = 18;
  const valorVR = b.colaboradores.find((c) => c.valorVR > 0)?.valorVR ?? 0;
  const titulo = `BENEFÍCIO: CAJU ${b.empresaNome.toUpperCase()} - ( ${b.setorNome.toUpperCase()} )`;
  const comp = `MÊS DE COMPETÊNCIA : ${o.mesAno} - ${o.diasUteis} DIAS ÚTEIS`;
  const cab = (r: number, txt: string, size: number) => {
    ws.mergeCells(r, 1, r, FIM_Q1); ws.mergeCells(r, INI_Q2, r, ULT);
    for (const [c, fill] of [[1, AZUL], [INI_Q2, LILAS]] as const) {
      const cell = ws.getCell(r, c);
      cell.value = txt;
      cell.font = { name: FONTE, size, bold: true, color: { argb: "FF000000" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    }
  };
  cab(1, titulo, 11);
  cab(2, comp, 10);
  ws.mergeCells(3, 1, 3, FIM_Q1); ws.mergeCells(3, INI_Q2, 3, ULT);
  const q = [[1, `1ª QUINZENA - ${o.diasQ1} DIAS`, AZUL_ESCURO], [INI_Q2, `2ª QUINZENA - ${o.diasQ2} DIAS`, LILAS_ESCURO]] as const;
  for (const [c, t, cor] of q) {
    const cell = ws.getCell(3, c);
    cell.value = t;
    cell.font = { name: FONTE, size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: cor } };
  }
  ws.getRow(1).height = 20; ws.getRow(2).height = 18; ws.getRow(3).height = 18;

  const vr = `VALOR VR\nR$ ${fmtBR(valorVR)}`;
  const heads = [
    "COLABORADOR", "EMPRESA / SETOR", "QTD DIAS", vr, "TOTAL VR\n1ª QUINZENA", "QTD VT", "VALOR VT", "VALOR VT\n1ª QUINZENA", "TOTAL VR E VT\n1ª QUINZENA",
    "QTD DIAS", vr, "TOTAL VR\n2ª QUINZENA", "QTD VT", "VALOR VT", "VALOR VT\n2ª QUINZENA", "TOTAL VR E VT\n2ª QUINZENA", "GERAL VR", "DESCONTOS VR\n(10%)",
  ];
  const corCol = (col: number) => (col <= 2 ? CINZA : col <= FIM_Q1 ? AZUL : col <= 16 ? LILAS : col === 17 ? VERDE : LARANJA);
  const hr = ws.getRow(4);
  hr.height = 32;
  heads.forEach((h, i) => {
    const cell = hr.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONTE, size: 9, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: corCol(i + 1) } };
  });

  // "SUDOESTE - Fábrica Smed Alagoas" (sem repetir o nome da empresa no setor)
  const empresaSetor = (setor: string) => {
    const s = setor.replace(new RegExp(`\\b${b.empresaNome}\\b`, "i"), "").replace(/\s+/g, " ").trim();
    return `${b.empresaNome.toUpperCase()} - ${s || setor}`;
  };
  let r = 5;
  const primeira = r;
  for (const c of b.colaboradores) {
    // Auxílio veículo vai na folha, não no Caju: aparece o valor, mas sem somar no VT
    const veiculo = c.tipoRecebimentoCaju === "auxilio_veiculo";
    const vtQ1 = veiculo ? 0 : c.totalVtQ1;
    const vtQ2 = veiculo ? 0 : c.totalVtQ2;
    const fixoQ1 = (c.vtFixoQ1 ?? 0) > 0, fixoQ2 = (c.vtFixoQ2 ?? 0) > 0;
    const row = ws.getRow(r);
    row.values = [
      c.nome, empresaSetor(o.mostrarSetor && c.setorOrigem ? c.setorOrigem : b.setorNome),
      c.diasVrQ1, c.valorVR, null, veiculo || fixoQ1 ? 0 : c.diasVtQ1, fixoQ1 ? c.vtFixoQ1 : c.valorVT, vtQ1, null,
      c.diasVrQ2, c.valorVR, null, veiculo || fixoQ2 ? 0 : c.diasVtQ2, fixoQ2 ? c.vtFixoQ2 : c.valorVT, vtQ2, null,
      null, c.descontoVR,
    ];
    // Totais em fórmula (com o valor já calculado, para abrir certo em qualquer programa)
    row.getCell(5).value = { formula: `C${r}*D${r}`, result: c.totalVrQ1 };
    row.getCell(9).value = { formula: `E${r}+H${r}`, result: c.totalVrQ1 + vtQ1 };
    row.getCell(12).value = { formula: `J${r}*K${r}`, result: c.totalVrQ2 };
    row.getCell(16).value = { formula: `L${r}+O${r}`, result: c.totalVrQ2 + vtQ2 };
    row.getCell(17).value = { formula: `E${r}+L${r}`, result: c.totalVrQ1 + c.totalVrQ2 };
    row.font = { name: FONTE, size: 9 };
    row.getCell(1).alignment = { vertical: "middle" };
    for (const col of [3, 6, 10, 13]) row.getCell(col).alignment = { horizontal: "center" };
    for (const col of [4, 5, 7, 8, 9, 11, 12, 14, 15, 16, 17, 18]) row.getCell(col).numFmt = MOEDA;
    for (const col of [9, 16]) row.getCell(col).font = { name: FONTE, size: 9, bold: true };
    if (veiculo || fixoQ1 || fixoQ2) {
      const nota = veiculo ? "Auxílio veículo: pago na folha, fora do Caju" : "VT com valor fixo na quinzena";
      row.getCell(1).note = nota;
    }
    if ((r - primeira) % 2 === 1) for (let col = 1; col <= ULT; col++) row.getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF7F9FC" } };
    r++;
  }
  const ultima = r - 1;
  borda(ws, 4, 1, Math.max(ultima, 4), ULT);

  // OBSERVAÇÕES / totais
  const tr = ws.getRow(r);
  tr.getCell(1).value = "OBSERVAÇÕES:";
  const soma = (col: string) => (ultima >= primeira ? { formula: `SUM(${col}${primeira}:${col}${ultima})` } : 0);
  const somaRes = (f: (c: LinhaVRVT) => number) => b.colaboradores.reduce((t, c) => t + f(c), 0);
  const vt1 = (c: LinhaVRVT) => (c.tipoRecebimentoCaju === "auxilio_veiculo" ? 0 : c.totalVtQ1);
  const vt2 = (c: LinhaVRVT) => (c.tipoRecebimentoCaju === "auxilio_veiculo" ? 0 : c.totalVtQ2);
  const totais: [number, string, number][] = [
    [5, "E", somaRes((c) => c.totalVrQ1)], [8, "H", somaRes(vt1)], [9, "I", somaRes((c) => c.totalVrQ1 + vt1(c))],
    [12, "L", somaRes((c) => c.totalVrQ2)], [15, "O", somaRes(vt2)], [16, "P", somaRes((c) => c.totalVrQ2 + vt2(c))],
    [17, "Q", somaRes((c) => c.totalVrQ1 + c.totalVrQ2)], [18, "R", somaRes((c) => c.descontoVR)],
  ];
  for (const [col, letra, res] of totais) {
    const f = soma(letra);
    tr.getCell(col).value = typeof f === "number" ? 0 : { ...f, result: Math.round(res * 100) / 100 };
    tr.getCell(col).numFmt = MOEDA;
  }
  tr.getCell(7).value = "TOTAL"; tr.getCell(14).value = "TOTAL";
  tr.height = 18;
  for (let col = 1; col <= ULT; col++) {
    const cell = tr.getCell(col);
    cell.font = { name: FONTE, size: 9, bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: col <= 2 ? AZUL : corCol(col) } };
    if (col === 7 || col === 14) cell.alignment = { horizontal: "right" };
  }
  borda(ws, r, 1, r, ULT);
  // Total do Caju do setor (VR + VT das duas quinzenas)
  const caju = ws.getRow(r + 2);
  caju.getCell(15).value = "TOTAL CAJU (VR + VT):";
  caju.getCell(15).alignment = { horizontal: "right" };
  caju.getCell(15).font = { name: FONTE, size: 10, bold: true };
  caju.getCell(16).value = { formula: `I${r}+P${r}`, result: Math.round((totais[2][2] + totais[5][2]) * 100) / 100 };
  caju.getCell(16).numFmt = MOEDA;
  caju.getCell(16).font = { name: FONTE, size: 10, bold: true };
  caju.getCell(16).fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDE } };
  borda(ws, r + 2, 16, r + 2, 16);
  return { aba: ws.name, linhaTotal: r, vrQ1: totais[0][2], vtQ1: totais[1][2], q1: totais[2][2], vrQ2: totais[3][2], vtQ2: totais[4][2], q2: totais[5][2], vr: totais[6][2], pessoas: b.colaboradores.length };
}

/** Gera e baixa o Excel da Planilha VR/VT no modelo do RH. */
export async function baixarExcelVRVT(blocos: BlocoVRVT[], o: { mes: string; ano: number; diasUteis: number; diasQ1: number; diasQ2: number; tipo: "pedido" | "contabilidade" }) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Gestão de RH";
  wb.calcProperties.fullCalcOnLoad = true;
  const mesAno = `${o.mes.toUpperCase()} / ${o.ano}`;
  const usados = new Set<string>();
  const resumo: (ReturnType<typeof abaDoBloco> & { empresa: string; setor: string })[] = [];
  for (const b of blocos) {
    const ws = wb.addWorksheet(nomeAba(`${b.empresaNome} ${b.setorNome.replace(new RegExp(`\\b${b.empresaNome}\\b`, "i"), "").trim() || b.setorNome}`, usados));
    resumo.push({ ...abaDoBloco(ws, b, { mesAno, diasUteis: o.diasUteis, diasQ1: o.diasQ1, diasQ2: o.diasQ2, mostrarSetor: o.tipo === "pedido" }), empresa: b.empresaNome, setor: b.setorNome });
  }

  // RESUMO (última aba): por setor, cada quinzena com total, VR e VT; depois total Caju, geral VR e geral VT
  const ws = wb.addWorksheet("RESUMO", { views: [{ state: "frozen", xSplit: 1, ySplit: 3, showGridLines: false }] });
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  ws.columns = [{ width: 30 }, { width: 13 }, { width: 10 }, { width: 16 }, { width: 15 }, { width: 15 }, { width: 16 }, { width: 15 }, { width: 15 }, { width: 17 }, { width: 15 }, { width: 15 }];
  const NC = 12;
  ws.mergeCells(1, 1, 1, NC);
  const t = ws.getCell(1, 1);
  t.value = `RESUMO VR/VT CAJU - ${o.tipo === "pedido" ? "RELAÇÃO DE PEDIDO" : "RELAÇÃO DA CONTABILIDADE"} - ${mesAno} - ${o.diasUteis} DIAS ÚTEIS`;
  t.font = { name: FONTE, size: 11, bold: true, color: { argb: "FFFFFFFF" } };
  t.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL_ESCURO } };
  t.alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 22;
  // Linha 2: faixas das quinzenas
  const faixa = (c1: number, c2: number, txt: string, cor: string) => {
    ws.mergeCells(2, c1, 2, c2);
    const c = ws.getCell(2, c1);
    c.value = txt; c.font = { name: FONTE, size: 9, bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: cor } };
    c.alignment = { horizontal: "center", vertical: "middle" };
  };
  faixa(4, 6, "1ª QUINZENA", AZUL_ESCURO);
  faixa(7, 9, "2ª QUINZENA", LILAS_ESCURO);
  faixa(10, 12, "MÊS", "FF375623");
  const hs = [o.tipo === "pedido" ? "GRUPO" : "SETOR", "EMPRESA", "PESSOAS",
    "TOTAL 1ª QUINZENA", "GERAL VR 1ª QUINZENA", "GERAL VT 1ª QUINZENA",
    "TOTAL 2ª QUINZENA", "GERAL VR 2ª QUINZENA", "GERAL VT 2ª QUINZENA",
    "TOTAL CAJU", "GERAL VR", "GERAL VT"];
  const corR = (col: number) => (col <= 3 ? CINZA : col <= 6 ? AZUL : col <= 9 ? LILAS : VERDE);
  const hr = ws.getRow(3);
  hs.forEach((h, i) => {
    const c = hr.getCell(i + 1);
    c.value = h; c.font = { name: FONTE, size: 9, bold: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: corR(i + 1) } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  hr.height = 30;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  let r = 4;
  for (const s of resumo) {
    const ref = (col: string) => `'${s.aba.replace(/'/g, "''")}'!${col}${s.linhaTotal}`;
    const row = ws.getRow(r);
    row.values = [s.setor, s.empresa, s.pessoas];
    row.getCell(4).value = { formula: ref("I"), result: r2(s.q1) };
    row.getCell(5).value = { formula: ref("E"), result: r2(s.vrQ1) };
    row.getCell(6).value = { formula: ref("H"), result: r2(s.vtQ1) };
    row.getCell(7).value = { formula: ref("P"), result: r2(s.q2) };
    row.getCell(8).value = { formula: ref("L"), result: r2(s.vrQ2) };
    row.getCell(9).value = { formula: ref("O"), result: r2(s.vtQ2) };
    row.getCell(10).value = { formula: `D${r}+G${r}`, result: r2(s.q1 + s.q2) };
    row.getCell(11).value = { formula: `E${r}+H${r}`, result: r2(s.vrQ1 + s.vrQ2) };
    row.getCell(12).value = { formula: `F${r}+I${r}`, result: r2(s.vtQ1 + s.vtQ2) };
    row.font = { name: FONTE, size: 9 };
    row.getCell(3).alignment = { horizontal: "center" };
    for (let col = 4; col <= NC; col++) row.getCell(col).numFmt = MOEDA;
    for (const col of [4, 7, 10]) row.getCell(col).font = { name: FONTE, size: 9, bold: true };
    r++;
  }
  const tr = ws.getRow(r);
  tr.getCell(1).value = "TOTAL GERAL";
  const somaR = (col: string, f: (s: (typeof resumo)[number]) => number) => ({ formula: `SUM(${col}4:${col}${r - 1})`, result: r2(resumo.reduce((a, s) => a + f(s), 0)) });
  const camposR: [string, (s: (typeof resumo)[number]) => number][] = [
    ["C", (s) => s.pessoas], ["D", (s) => s.q1], ["E", (s) => s.vrQ1], ["F", (s) => s.vtQ1],
    ["G", (s) => s.q2], ["H", (s) => s.vrQ2], ["I", (s) => s.vtQ2],
    ["J", (s) => s.q1 + s.q2], ["K", (s) => s.vrQ1 + s.vrQ2], ["L", (s) => s.vtQ1 + s.vtQ2],
  ];
  camposR.forEach(([col, f], i) => { tr.getCell(i + 3).value = somaR(col, f); });
  for (let col = 1; col <= NC; col++) {
    const c = tr.getCell(col);
    c.font = { name: FONTE, size: 10, bold: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: VERDE } };
    if (col >= 4) c.numFmt = MOEDA;
    if (col === 3) c.alignment = { horizontal: "center" };
  }
  tr.height = 18;
  borda(ws, 2, 4, 2, NC);
  borda(ws, 3, 1, r, NC);
  ws.getCell(r + 2, 1).value = "Auxílio veículo não entra no Caju (é pago na folha). Os totais são fórmulas: se mudar um valor numa aba, o resumo acompanha.";
  ws.getCell(r + 2, 1).font = { name: FONTE, size: 8, italic: true, color: { argb: "FF666666" } };

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `VT VR - ${o.tipo === "pedido" ? "PEDIDO" : "CONTABILIDADE"} - ${o.mes.toUpperCase()} - ${o.ano}.xlsx`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
