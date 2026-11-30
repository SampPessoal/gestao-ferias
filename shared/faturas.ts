// Leitura das faturas (texto já extraído do PDF): AMIL, OdontoPrev e Zurich.
export const brNum = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));
const EMPRESAS = ["FREIRE", "JOANES", "SOLAR", "SUDOESTE"];
// "TECH PULSE" é a Sudoeste na OdontoPrev
const empresaDe = (t: string) => EMPRESAS.find((e) => new RegExp(`\\b${e}\\b`, "i").test(t)) ?? (/TECH\s*PULSE/i.test(t) ? "SUDOESTE" : null);

export type LinhaAmil = { numero: string; nome: string; cpf: string; plano: string; tipo: "T" | "D"; idade: number; parentesco: string; mensalidade: number; copart: number; outros: number };
export type FaturaAmil = { tipo: "amil"; empresa: string | null; competencia: string | null; linhas: LinhaAmil[]; totalGeral: number | null };
export type LinhaOdonto = { numero: string; chapa: string; nome: string; plano: string; tipo: "T" | "D"; valorFamilia: number | null };
export type FaturaOdonto = { tipo: "odonto"; empresa: string | null; competencia: string | null; linhas: LinhaOdonto[]; total: number | null; retroativo: number | null };
export type LinhaZurich = { certificado: string; cpf: string; nome: string; nasc: string; premio: number; situacao: string };
export type FaturaZurich = { tipo: "zurich"; empresa: string | null; competencia: string | null; linhas: LinhaZurich[]; premioTotal: number | null };
export type Fatura = FaturaAmil | FaturaOdonto | FaturaZurich;

export const PLANO_AMIL: Record<string, string> = { "PRATA QC": "967067", "PRATA QP": "967068", "OURO QC": "967077", "OURO QP": "967078", "S750": "963730", "AMIL S750": "963730" };

export function lerFatura(texto: string): Fatura | null {
  const L = texto.split("\n").map((l) => l.trim());
  if (/ZURICH/i.test(texto)) {
    const cab = L.find((l) => /SUCURSAL BAHIA/i.test(l)) ?? "";
    const linhas: LinhaZurich[] = [];
    for (const l of L) {
      const m = /^(\d{9})\s+(\d{12})\s+T\s+(.+?)\s+\d{1,3}\s+(\d{2}\/\d{2}\/\d{4})\s+\d{1,2}\/\d{4}\s+[\d.]+,\d{2}\s+([\d.]+,\d{2})\s+[\d.]+,\d{2}\s+(ATIVO|INCLUIDO|EXCLUIDO)$/.exec(l);
      if (m) linhas.push({ certificado: m[1], cpf: m[2].slice(-11), nome: m[3], nasc: m[4].split("/").reverse().join("-"), premio: brNum(m[5]), situacao: m[6] });
    }
    // O resumo traz a linha "FATURA ATUAL" com o prêmio total (penúltimo valor da linha de números)
    return { tipo: "zurich", empresa: empresaDe(cab), competencia: /\b(\d{2}\/\d{4})\b/.exec(cab)?.[1] ?? null, linhas, premioTotal: linhas.length ? Math.round(linhas.reduce((s, x) => s + x.premio, 0) * 100) / 100 : null };
  }
  if (/odontoprev|Nr\.Odontoprev/i.test(texto)) {
    const linhas: LinhaOdonto[] = [];
    let total: number | null = null, retroativo: number | null = null, emRetro = false;
    for (const l of L) {
      if (/INATIVA[ÇC][ÕO]ES RETROATIVAS/i.test(l)) emRetro = true;
      const tot = /Qtd Todos:\s*\d+\s+Total:\s*(-?[\d.]+,\d{2})/.exec(l);
      if (tot) { if (emRetro) retroativo = brNum(tot[1]); else total = brNum(tot[1]); continue; }
      if (emRetro) continue;
      const m = /^(\d{9})\s+(\d{1,12})\s+(.+?)\s+(IntegralDOCPME|MasterPME|\S+PME)\s+\S+\s+\d+\s+\d{2}\/\d{4}(?:\s+([\d.]+,\d{2}))?$/.exec(l);
      if (m) {
        const titular = m[5] != null; // o titular traz o valor da família; dependente vem sem valor
        linhas.push({ numero: m[1], chapa: m[2], nome: m[3], plano: /^Master/.test(m[4]) ? "Master" : "Integral DOC", tipo: titular ? "T" : "D", valorFamilia: m[5] ? brNum(m[5]) : null });
      }
    }
    const comp = /Compet[êe]ncia de (\w+) de (\d{4})/i.exec(texto);
    return { tipo: "odonto", empresa: empresaDe(L.find((l) => /^\d{6}-/.test(l)) ?? texto), competencia: comp ? `${comp[1]}/${comp[2]}` : null, linhas, total, retroativo };
  }
  if (/AMIL/i.test(texto) && /Benefici[áa]rio/i.test(texto)) {
    const linhas: LinhaAmil[] = [];
    const porNum = new Map<string, LinhaAmil>();
    const vistas = new Set<string>();
    for (const l of L) {
      const m = /^(\d{8,9})\s+(.+?)\s+(?:NA|\d{1,12})\s+(\d{11})\s+(.+?)\s+(T|D)\s+(\d{1,3})\s+(?:([A-Za-zÀ-ú\/]+)\s+)?(?:\d{2}\/\d{2}\/\d{4}\s+){1,2}(.+?)\s+(-?[\d.]+,\d{2})(-?)(?:\s+(-?[\d.]+,\d{2}))?$/.exec(l);
      if (!m) continue;
      if (vistas.has(l)) continue; // o PDF repete algumas linhas
      vistas.add(l);
      const valor = brNum(m[9]) * (m[10] === "-" ? -1 : 1);
      const ja = porNum.get(m[1]);
      const copart = /co-?participa/i.test(m[8]);
      const mens = /^Mens\./i.test(m[8]);
      const somar = (x: LinhaAmil) => { if (copart) x.copart += valor; else if (mens) x.mensalidade += valor; else x.outros += valor; };
      if (ja) { somar(ja); continue; }
      const planoTxt = m[4].toUpperCase();
      const plano = Object.keys(PLANO_AMIL).find((p) => planoTxt.includes(p)) ?? planoTxt;
      const nova: LinhaAmil = { numero: m[1].padStart(9, "0"), nome: m[2], cpf: m[3], plano, tipo: m[5] as "T" | "D", idade: Number(m[6]), parentesco: m[7] && m[7] !== m[5] ? m[7] : "", mensalidade: 0, copart: 0, outros: 0 };
      somar(nova); porNum.set(m[1], nova); linhas.push(nova);
    }
    const tg = /Total Geral\s+([\d.]+,\d{2})/.exec(texto) ?? /Total Contrato\s+([\d.]+,\d{2})/.exec(texto);
    const comp = /Mensalidade - (\d{2}\/\d{4})/.exec(texto);
    return { tipo: "amil", empresa: empresaDe(L.find((l) => /^Contrato/.test(l)) ?? ""), competencia: comp?.[1] ?? null, linhas, totalGeral: tg ? brNum(tg[1]) : null };
  }
  return null;
}
