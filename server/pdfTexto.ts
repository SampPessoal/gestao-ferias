// Extrai o texto de PDFs simples (faturas AMIL, OdontoPrev, Zurich) sem biblioteca externa:
// descomprime os streams (FlateDecode) e monta as linhas pelas posições dos comandos de texto.
import { inflateSync } from "zlib";

function strPdf(s: string): string {
  return s.replace(/\\([nrtbf()\\]|[0-7]{1,3})/g, (_m, c: string) =>
    (({ n: "\n", r: "", t: " ", b: "", f: "", "(": "(", ")": ")", "\\": "\\" } as Record<string, string>)[c] ?? String.fromCharCode(parseInt(c, 8))));
}

function linhasDoConteudo(s: string): string[] {
  const itens: { x: number; y: number; s: string }[] = [];
  let x = 0, y = 0, lx = 0, ly = 0;
  const re = /(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+Tm|(-?[\d.]+)\s+(-?[\d.]+)\s+T[dD]|\bT\*|\((?:\\.|[^\\)])*\)\s*Tj|\[(?:\\.|[^\]])*\]\s*TJ|\bBT\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const t = m[0];
    if (t === "BT") { x = lx = 0; y = ly = 0; }
    else if (/Tm$/.test(t)) { x = lx = +m[5]; y = ly = +m[6]; }
    else if (/T[dD]$/.test(t)) { lx += +m[7]; ly += +m[8]; x = lx; y = ly; }
    else if (t === "T*") { ly -= 10; y = ly; x = lx; }
    else if (/Tj$/.test(t)) { itens.push({ x, y, s: strPdf(t.slice(1, t.lastIndexOf(")"))) }); x += 1; }
    else if (/TJ$/.test(t)) {
      let txt = "";
      for (const p of Array.from(t.matchAll(/\((?:\\.|[^\\)])*\)|-?[\d.]+/g)).map((q) => q[0])) txt += p[0] === "(" ? strPdf(p.slice(1, -1)) : +p < -200 ? " " : "";
      itens.push({ x, y, s: txt }); x += 1;
    }
  }
  const porY = new Map<number, { x: number; s: string }[]>();
  for (const it of itens) { const k = Math.round(it.y); const l = porY.get(k) ?? []; l.push(it); porY.set(k, l); }
  return Array.from(porY.entries()).sort((a, b) => b[0] - a[0])
    .map(([, l]) => l.sort((a, b) => a.x - b.x).map((i) => i.s).join(" ").replace(/\s+/g, " ").trim()).filter(Boolean);
}

export function textoDoPdf(buf: Buffer): string {
  const bin = buf.toString("latin1");
  const linhas: string[] = [];
  let i = 0;
  while ((i = bin.indexOf("stream", i)) >= 0) {
    let ini = i + 6; if (bin[ini] === "\r") ini++; if (bin[ini] === "\n") ini++;
    const fim = bin.indexOf("endstream", ini); if (fim < 0) break;
    const dict = bin.slice(Math.max(0, i - 400), i);
    let dados: Buffer = buf.subarray(ini, fim);
    if (/FlateDecode/.test(dict.slice(dict.lastIndexOf("<<")))) {
      try { dados = inflateSync(dados); } catch { try { dados = inflateSync(dados.subarray(0, dados.length - 1)); } catch { i = fim; continue; } }
    }
    const s = dados.toString("latin1");
    if (/\bBT\b/.test(s) && /T[jJ]/.test(s)) linhas.push(...linhasDoConteudo(s));
    i = fim + 9;
  }
  return linhas.join("\n");
}
