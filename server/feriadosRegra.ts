// Para quem vale cada feriado (Planilha VR/VT, atestados, Pendências):
//  • nacional → todo mundo;
//  • estadual (Bahia) → quem trabalha na Bahia (Salvador ou cidade do interior "- BA");
//  • municipal de Salvador (ou sem cidade) → só quem é de Salvador (sem "Cidade do interior" no cadastro);
//  • municipal de cidade do interior → só quem tem essa cidade no cadastro;
//  • setores marcados no feriado → vale também para esses setores.

/** Cidade sem a UF, para comparar ("Paulo Afonso - BA" → "PAULO AFONSO"). */
export function cidadeChave(s: string | null | undefined): string {
  return (s ?? "").split(" - ")[0].normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();
}
/** UF da pessoa: a da cidade do interior ("Coruripe - AL" → "AL"); sem cidade = Salvador, BA. */
export function ufDaPessoa(cidadeInterior: string | null | undefined): string {
  const s = (cidadeInterior ?? "").trim();
  if (!s) return "BA";
  const m = /-\s*([A-Za-z]{2})\s*$/.exec(s);
  return m ? m[1].toUpperCase() : "BA";
}

export type EscopoFeriado = "todos" | "bahia" | "salvador" | "cidade" | "setor";
export type RegraFeriado = { escopo: EscopoFeriado; cidade: string; setorIds: number[] };

export function regraDoFeriado(f: { tipo: string; municipio?: string | null; setoresAfetados?: string | null }): RegraFeriado {
  let setorIds: number[] = [];
  try { setorIds = f.setoresAfetados ? JSON.parse(f.setoresAfetados) : []; } catch { setorIds = []; }
  if (!Array.isArray(setorIds)) setorIds = [];
  if (f.tipo === "nacional") return { escopo: "todos", cidade: "", setorIds: [] };
  if (f.tipo === "estadual") return { escopo: "bahia", cidade: "", setorIds };
  const cidade = cidadeChave(f.municipio);
  if (cidade && cidade !== "SALVADOR") return { escopo: "cidade", cidade, setorIds };
  if (!cidade && setorIds.length) return { escopo: "setor", cidade: "", setorIds };
  return { escopo: "salvador", cidade: "SALVADOR", setorIds };
}

export function feriadoValePara(r: RegraFeriado, setorId: number | null | undefined, cidadeInterior: string | null | undefined): boolean {
  if (setorId && r.setorIds.includes(setorId)) return true;
  const cid = cidadeChave(cidadeInterior);
  switch (r.escopo) {
    case "todos": return true;
    case "bahia": return ufDaPessoa(cidadeInterior) === "BA";
    case "salvador": return !cid || cid === "SALVADOR";
    case "cidade": return cid === r.cidade;
    default: return false;
  }
}
