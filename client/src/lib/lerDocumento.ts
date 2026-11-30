// Lê Word (.docx) e Excel (.xlsx/.xls/.csv) no navegador e devolve texto no modelo de férias:
//   EMPRESA: X
//   NOME – dd/mm/aaaa a dd/mm/aaaa | N dias | OBS
// Nada é enviado para fora: só o texto vai para o próprio sistema.

async function inflarRaw(dados: Uint8Array): Promise<Uint8Array> {
  const rd = new Blob([new Uint8Array(dados)]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const partes: Uint8Array[] = [];
  for (;;) { const { done, value } = await rd.read(); if (done) break; partes.push(value); }
  const out = new Uint8Array(partes.reduce((a, p) => a + p.length, 0));
  let o = 0; for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}

/** Extrai um arquivo de dentro de um ZIP (o .docx é um ZIP). */
async function arquivoDoZip(buf: ArrayBuffer, nome: string): Promise<Uint8Array | null> {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  let p = dv.getUint32(eocd + 16, true);
  const total = dv.getUint16(eocd + 10, true);
  const dec = new TextDecoder();
  for (let n = 0; n < total; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const metodo = dv.getUint16(p + 10, true), tamC = dv.getUint32(p + 20, true);
    const lNome = dv.getUint16(p + 28, true), lExtra = dv.getUint16(p + 30, true), lCom = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const nomeArq = dec.decode(u8.subarray(p + 46, p + 46 + lNome));
    if (nomeArq === nome) {
      const ini = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      const dados = u8.subarray(ini, ini + tamC);
      return metodo === 0 ? dados : await inflarRaw(dados);
    }
    p += 46 + lNome + lExtra + lCom;
  }
  return null;
}

const entidades = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&");

async function textoDoWord(buf: ArrayBuffer): Promise<string> {
  const xml = await arquivoDoZip(buf, "word/document.xml");
  if (!xml) throw new Error("Não consegui abrir o Word (o arquivo precisa ser .docx).");
  const s = new TextDecoder().decode(xml)
    .replace(/<w:tab\/>/g, " ").replace(/<w:br[^>]*\/>/g, "\n").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "");
  return entidades(s);
}

const dataBR = (v: unknown): string | null => {
  if (v instanceof Date && !isNaN(v.getTime())) return `${String(v.getDate()).padStart(2, "0")}/${String(v.getMonth() + 1).padStart(2, "0")}/${v.getFullYear()}`;
  const s = String(v ?? "").trim();
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (m) return `${m[1].padStart(2, "0")}/${m[2].padStart(2, "0")}/${m[3].length === 2 ? "20" + m[3] : m[3]}`;
  const i = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return i ? `${i[3]}/${i[2]}/${i[1]}` : null;
};
const sem = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

async function textoDoExcel(buf: ArrayBuffer): Promise<string> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const linhas: string[] = [];
  for (const nomeAba of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[nomeAba], { header: 1, raw: true, defval: "" });
    // Acha a linha de cabeçalho (com nome + alguma data)
    let h = -1, col: Record<string, number> = {};
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const c: Record<string, number> = {};
      rows[r].forEach((v, j) => {
        const t = sem(v);
        if (/^(nome|colaborador|funcionario)/.test(t)) c.nome ??= j;
        else if (/^(saida|inicio|de|data inicial|data de saida)/.test(t)) c.ini ??= j;
        else if (/^(fim|ate|termino|data final|retorno)/.test(t)) c.fim ??= j;
        else if (/^(dias|qtd|quantidade)/.test(t)) c.dias ??= j;
        else if (/^(obs|observ|venda|tipo)/.test(t)) c.obs ??= j;
        else if (/^empresa/.test(t)) c.emp ??= j;
      });
      if (c.nome !== undefined && c.ini !== undefined) { h = r; col = c; break; }
    }
    if (h < 0) {
      // Sem cabeçalho: trata cada linha como texto (pode estar no modelo do Word)
      for (const r of rows) linhas.push(r.map((v) => (v instanceof Date ? dataBR(v) : String(v ?? ""))).join(" ").trim());
      continue;
    }
    let empAtual = "";
    for (const r of rows.slice(h + 1)) {
      const nome = String(r[col.nome] ?? "").trim();
      const ini = dataBR(r[col.ini]);
      if (!nome || !ini) continue;
      const emp = col.emp !== undefined ? String(r[col.emp] ?? "").trim().toUpperCase() : "";
      if (emp && emp !== empAtual) { linhas.push(`EMPRESA: ${emp}`); empAtual = emp; }
      let fim = col.fim !== undefined ? dataBR(r[col.fim]) : null;
      const dias = col.dias !== undefined ? Number(String(r[col.dias]).replace(/\D/g, "")) || null : null;
      if (!fim && dias) { const [d, m, y] = ini.split("/").map(Number); const f = new Date(y, m - 1, d + dias - 1); fim = dataBR(f); }
      if (!fim) continue;
      const obs = col.obs !== undefined ? String(r[col.obs] ?? "").trim() : "";
      linhas.push(`${nome} – ${ini} a ${fim}${dias ? ` | ${dias} dias` : ""}${obs ? ` | ${obs}` : ""}`);
    }
  }
  return linhas.join("\n");
}

export async function lerDocumentoFerias(arquivo: File): Promise<string> {
  const buf = await arquivo.arrayBuffer();
  const n = arquivo.name.toLowerCase();
  if (n.endsWith(".docx")) return textoDoWord(buf);
  if (n.endsWith(".xlsx") || n.endsWith(".xls") || n.endsWith(".csv")) return textoDoExcel(buf);
  if (n.endsWith(".doc")) throw new Error("Esse é um Word antigo (.doc). Salve como .docx e anexe de novo.");
  throw new Error("Formato não suportado. Anexe Word (.docx) ou Excel (.xlsx).");
}
