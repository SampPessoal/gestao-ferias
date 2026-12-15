// Feriados das cidades do interior: valem só para quem tem aquela "Cidade do interior" no cadastro.
// Aparecem em Pendências (aviso dos próximos 30 dias), no Calendário e na Planilha VR/VT (desconto só da pessoa).
import { eq } from "drizzle-orm";
import { colaboradores, feriados } from "../drizzle/schema";
import { getDb } from "./db";
import { cidadeChave } from "./feriadosRegra";
import type { SecaoPendencia } from "./pendencias";

type F = { data: unknown; nome: string; tipo: string; recorrente: boolean; ativo: boolean; municipio: string | null };
type C = { id: number; nome: string; cidadeInterior: string | null };

const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? "").slice(0, 10));
const somar = (s: string, n: number) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const SEM = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const nomeBonito = (n: string) => n.toLowerCase().replace(/(^|\s)\S/g, (l) => l.toUpperCase()).replace(/\s(De|Da|Do|Dos|Das|E)\s/g, (m) => m.toLowerCase());

/** Próximos feriados das cidades do interior (até `dias` à frente), com quem é de cada cidade. */
export function proximosFeriadosInterior(hoje: string, fs: F[], cs: C[], dias = 30) {
  const ate = somar(hoje, dias);
  const porCidade = new Map<string, C[]>();
  for (const c of cs) {
    const k = cidadeChave(c.cidadeInterior);
    if (!k) continue;
    if (!porCidade.has(k)) porCidade.set(k, []);
    porCidade.get(k)!.push(c);
  }
  const out: { data: string; nome: string; cidade: string; pessoas: C[] }[] = [];
  for (const f of fs) {
    if (!f.ativo || f.tipo !== "municipal") continue;
    const k = cidadeChave(f.municipio);
    if (!k || k === "SALVADOR") continue;
    const d = iso(f.data);
    let quando = f.recorrente ? `${hoje.slice(0, 4)}-${d.slice(5)}` : d;
    if (f.recorrente && quando < hoje) quando = `${Number(hoje.slice(0, 4)) + 1}-${d.slice(5)}`;
    if (quando < hoje || quando > ate) continue;
    const pessoas = porCidade.get(k) ?? [];
    const cidade = (pessoas[0]?.cidadeInterior ?? f.municipio ?? "").trim();
    out.push({ data: quando, nome: f.nome, cidade, pessoas });
  }
  return out.sort((a, b) => a.data.localeCompare(b.data) || a.cidade.localeCompare(b.cidade));
}

export function secaoFeriadosInterior(hoje: string, fs: F[], cs: C[]): SecaoPendencia | null {
  const lista = proximosFeriadosInterior(hoje, fs, cs).filter((x) => x.pessoas.length);
  if (!lista.length) return null;
  const itens = lista.flatMap((x) => {
    const falta = Math.round((Date.parse(`${x.data}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000);
    const dia = `${x.data.slice(8, 10)}/${x.data.slice(5, 7)} (${SEM[new Date(`${x.data}T12:00:00Z`).getUTCDay()]})`;
    const fds = [0, 6].includes(new Date(`${x.data}T12:00:00Z`).getUTCDay());
    return x.pessoas.map((p) => ({
      id: p.id, nome: nomeBonito(p.nome), quando: x.data, urgente: falta <= 7 && !fds,
      detalhe: `${dia} · ${x.nome} — ${x.cidade}${fds ? " · cai no fim de semana" : " · VR/VT descontado só de quem é de lá"}`,
    }));
  });
  return {
    chave: "feriadosInterior", titulo: "Feriados nas cidades do interior",
    descricao: "Próximos 30 dias. Vale só para quem é da cidade (Cidade do interior no cadastro).",
    link: "/calendario", itens,
  };
}

export async function carregarSecaoFeriadosInterior(hoje: string): Promise<SecaoPendencia | null> {
  const db = await getDb();
  if (!db) return null;
  const [fs, cs] = await Promise.all([
    db.select({ data: feriados.data, nome: feriados.nome, tipo: feriados.tipo, recorrente: feriados.recorrente, ativo: feriados.ativo, municipio: feriados.municipio }).from(feriados),
    db.select({ id: colaboradores.id, nome: colaboradores.nome, cidadeInterior: colaboradores.cidadeInterior }).from(colaboradores).where(eq(colaboradores.status, "ativo")),
  ]);
  return secaoFeriadosInterior(hoje, fs as F[], cs as C[]);
}
