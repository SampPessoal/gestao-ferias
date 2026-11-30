// Cálculos de férias iguais aos da tela Relação de Férias (fim = saída + dias − 1;
// retorno = primeiro dia útil após o fim, pulando fim de semana e feriados nacionais, da Bahia e de Salvador).

export function getFeriados(ano: number): Set<string> {
  const fixos = [
    `${ano}-01-01`, `${ano}-04-21`, `${ano}-05-01`, `${ano}-09-07`, `${ano}-10-12`, `${ano}-11-02`, `${ano}-11-15`,
    `${ano}-11-20`, `${ano}-12-25`, `${ano}-07-02`, `${ano}-06-24`, `${ano}-12-08`,
  ];
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m2 = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m2 + 114) / 31);
  const dia = ((h + l - 7 * m2 + 114) % 31) + 1;
  const p = Date.UTC(ano, mes - 1, dia);
  const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const dd = 86400000;
  return new Set([...fixos, fmt(p - 48 * dd), fmt(p - 47 * dd), fmt(p - 2 * dd), fmt(p), fmt(p + 60 * dd)]);
}

/** Último dia de férias: saída + dias − 1. */
export function calcDataFim(saidaIso: string, dias: number): string {
  const [y, m, d] = saidaIso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + Math.max(1, dias) - 1)).toISOString().slice(0, 10);
}

/** Primeiro dia útil depois do fim (sem fim de semana e feriado). */
export function calcRetorno(fimIso: string): string {
  const [y, m, d] = fimIso.split("-").map(Number);
  let t = Date.UTC(y, m - 1, d + 1);
  for (let n = 0; n < 30; n++) {
    const dt = new Date(t);
    const iso = dt.toISOString().slice(0, 10);
    const feriados = getFeriados(dt.getUTCFullYear());
    if (dt.getUTCDay() !== 0 && dt.getUTCDay() !== 6 && !feriados.has(iso)) return iso;
    t += 86400000;
  }
  return new Date(t).toISOString().slice(0, 10);
}

/** Dias corridos entre duas datas, contando as duas pontas. */
export function diasCorridos(ini: string, fim: string): number {
  const a = Date.parse(ini + "T00:00:00Z"), b = Date.parse(fim + "T00:00:00Z");
  return Math.round((b - a) / 86400000) + 1;
}

export type LinhaFeriasLida = {
  linha: string; empresa: string | null; nome: string; inicio: string; fim: string;
  dias: number | null; obs: string; avisos: string[];
};

const dataIso = (br: string) => { const [d, m, y] = br.split("/"); return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`; };

/**
 * Lê as linhas do documento de férias no modelo:
 *   EMPRESA: SUDOESTE
 *   NOME – 15/12/2026 a 29/12/2026 | 15 dias | SALDO
 */
export function lerLinhasFerias(texto: string): LinhaFeriasLida[] {
  const saida: LinhaFeriasLida[] = [];
  let empresa: string | null = null;
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = bruta.replace(/\s+/g, " ").trim();
    if (!linha) continue;
    const emp = /^EMPRESA\s*:\s*(.+)$/i.exec(linha);
    if (emp) { empresa = emp[1].trim().toUpperCase(); continue; }
    const m = /^(.+?)\s*[–—-]\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*(?:a|à|até|ate|-)\s*(\d{1,2}\/\d{1,2}\/\d{4})\s*(.*)$/i.exec(linha);
    if (!m) {
      // Observação que quebrou para a linha de baixo (ex.: "VENDA 10" sozinho): junta com a anterior
      const ant = saida[saida.length - 1];
      if (ant && /^\|?\s*(VENDA\s*\d+\s*%?|SALDO)\s*\|?$/i.test(linha) && !ant.obs) ant.obs = linha.replace(/\|/g, "").trim().toUpperCase();
      continue;
    }
    const resto = m[4].split("|").map((s) => s.trim()).filter(Boolean);
    let dias: number | null = null;
    const obs: string[] = [];
    for (const r of resto) {
      const dm = /^(\d{1,2})\s*dias?$/i.exec(r);
      if (dm && dias === null) dias = Number(dm[1]); else obs.push(r);
    }
    let inicio = dataIso(m[2]), fim = dataIso(m[3]);
    const avisos: string[] = [];
    if (fim < inicio) {
      const [y, mm, dd] = fim.split("-");
      const corrigido = `${Number(y) + 1}-${mm}-${dd}`;
      if (corrigido >= inicio) { avisos.push(`data final ${m[3]} antes da inicial — considerei ${dd}/${mm}/${Number(y) + 1}`); fim = corrigido; }
      else avisos.push(`data final ${m[3]} antes da inicial`);
    }
    saida.push({ linha, empresa, nome: m[1].trim(), inicio, fim, dias, obs: obs.join(" ").toUpperCase(), avisos });
  }
  return saida;
}
