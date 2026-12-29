// "Por que o VR/VT mudou?" — compara a Planilha VR/VT do mês com a do mês anterior, pessoa por pessoa,
// e separa a diferença por motivo: quem entrou, quem saiu, férias, atestados, faltas/descontos,
// dias úteis do mês, dias a mais lançados, mudança de valor e outros ajustes.
// Agrupa por empresa, por Live/Fábrica e por setor.
import { getPlanilhaVRVT } from "./db";
import { empresaDe, tipoDoSetor } from "./custos";

type Planilha = Awaited<ReturnType<typeof getPlanilhaVRVT>>;
const cache = new Map<string, { em: number; p: Promise<Planilha> }>();
/** Planilha do mês guardada por 2 min: a tela de Custos pede o mesmo mês várias vezes. */
let fila: Promise<void> = Promise.resolve();
export function planilhaCache(ano: number, mes: number): Promise<Planilha> {
  const k = `${ano}-${mes}`;
  const c = cache.get(k);
  if (c && Date.now() - c.em < 120_000) return c.p;
  // Um cálculo de planilha por vez: vários ao mesmo tempo ocupavam todas as conexões do banco
  const p = fila.then(() => getPlanilhaVRVT(ano, mes));
  fila = p.then(() => undefined, () => undefined);
  cache.set(k, { em: Date.now(), p });
  p.catch(() => cache.delete(k));
  return p;
}

export const CAUSAS = ["entrou", "saiu", "ferias", "atestado", "faltas", "diasUteis", "adicionais", "valor", "outros"] as const;
export type Causa = (typeof CAUSAS)[number];
export type PessoaCausa = { nome: string; setor: string; valor: number; detalhe: string };
export type Bloco = { atual: number; anterior: number; causas: Partial<Record<Causa, { valor: number; pessoas: PessoaCausa[] }>> };
export type Grupo = { chave: string; empresa: string; tipo?: string; setor?: string; pessoasAtual: number; pessoasAnterior: number; vr: Bloco; vt: Bloco };

type Info = {
  id: number; nome: string; empresa: string; setor: string;
  vr: number; vt: number; diaVR: number; diaVT: number; diasBase: number;
  ferias: number; atestado: number; faltas: number; adicionais: number;
};
const r2 = (n: number) => Math.round(n * 100) / 100;

function pessoasDa(p: Planilha): Map<number, Info> {
  const m = new Map<number, Info>();
  for (const s of p.setores) for (const c of s.colaboradores as any[]) {
    const veiculo = c.tipoRecebimentoCaju === "auxilio_veiculo";
    const b = c.base ?? {};
    const diasBase = (b.diasQ1 ?? p.diasQ1) + (b.diasQ2 ?? p.diasQ2);
    const vrCheio = (b.vrQ1 ?? 0) + (b.vrQ2 ?? 0);
    const vtCheio = veiculo ? 0 : (b.vtQ1 ?? 0) + (b.vtQ2 ?? 0);
    m.set(c.id, {
      id: c.id, nome: c.nome, empresa: empresaDe(s.empresaNome), setor: s.setorNome,
      vr: r2(c.totalVrQ1 + c.totalVrQ2), vt: veiculo ? 0 : r2(c.totalVtQ1 + c.totalVtQ2),
      diaVR: diasBase ? vrCheio / diasBase : 0, diaVT: diasBase ? vtCheio / diasBase : 0, diasBase,
      ferias: c.ausenciaDetalhe?.ferias ?? 0, atestado: c.ausenciaDetalhe?.atestado ?? 0, faltas: c.ausenciaDetalhe?.manual ?? 0,
      adicionais: c.diasAdicionais ?? 0,
    });
  }
  return m;
}

const dd = (n: number) => `${n} dia${Math.abs(n) === 1 ? "" : "s"}`;

/** Separa a diferença de VR ou VT de uma pessoa por motivo. */
export function decompor(a: Info | undefined, b: Info | undefined, campo: "vr" | "vt"): { causa: Causa; valor: number; detalhe: string }[] {
  const dia = campo === "vr" ? "diaVR" : "diaVT";
  if (a && !b) return a[campo] ? [{ causa: "entrou", valor: a[campo], detalhe: "entrou na planilha este mês" }] : [];
  if (!a && b) return b[campo] ? [{ causa: "saiu", valor: -b[campo], detalhe: "saiu da planilha (desligado ou tirado)" }] : [];
  if (!a || !b) return [];
  const delta = a[campo] - b[campo];
  if (Math.abs(delta) < 0.01) return [];
  const vd = a[dia] || b[dia];
  const out: { causa: Causa; valor: number; detalhe: string }[] = [];
  const add = (causa: Causa, dias: number, txt: string) => { if (dias && vd) out.push({ causa, valor: r2(dias * vd), detalhe: txt }); };
  add("ferias", -(a.ferias - b.ferias), `férias: ${dd(a.ferias)} este mês × ${dd(b.ferias)} no anterior`);
  add("atestado", -(a.atestado - b.atestado), `atestado: ${dd(a.atestado)} × ${dd(b.atestado)}`);
  add("faltas", -(a.faltas - b.faltas), `faltas/descontos lançados: ${dd(a.faltas)} × ${dd(b.faltas)}`);
  add("adicionais", a.adicionais - b.adicionais, `dias a mais: ${dd(a.adicionais)} × ${dd(b.adicionais)}`);
  add("diasUteis", a.diasBase - b.diasBase, `dias úteis do mês: ${a.diasBase} × ${b.diasBase}`);
  if (Math.abs(a[dia] - b[dia]) > 0.005 && b[dia]) {
    const diasPagosAntes = Math.max(0, b.diasBase - b.ferias - b.atestado - b.faltas + b.adicionais);
    out.push({ causa: "valor", valor: r2((a[dia] - b[dia]) * diasPagosAntes), detalhe: `valor do dia mudou: R$ ${b[dia].toFixed(2).replace(".", ",")} → R$ ${a[dia].toFixed(2).replace(".", ",")}` });
  }
  const soma = out.reduce((t, x) => t + x.valor, 0);
  const resto = r2(delta - soma);
  if (Math.abs(resto) >= 0.01) out.push({ causa: "outros", valor: resto, detalhe: "feriado local, admissão no mês, dias editados à mão ou limite de dias" });
  return out;
}

export async function explicarVRVT(ano: number, mes: number): Promise<{ mesAnterior: { ano: number; mes: number }; diasAtual: number; diasAnterior: number; grupos: Grupo[] }> {
  const ant = mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
  const [pa, pb] = await Promise.all([planilhaCache(ano, mes), planilhaCache(ant.ano, ant.mes)]);
  const A = pessoasDa(pa), B = pessoasDa(pb);
  const grupos = new Map<string, Grupo>();
  const vazio = (): Bloco => ({ atual: 0, anterior: 0, causas: {} });
  const grupo = (chave: string, base: Omit<Grupo, "chave" | "vr" | "vt" | "pessoasAtual" | "pessoasAnterior">) => {
    let g = grupos.get(chave);
    if (!g) { g = { chave, ...base, pessoasAtual: 0, pessoasAnterior: 0, vr: vazio(), vt: vazio() }; grupos.set(chave, g); }
    return g;
  };
  const ids = Array.from(new Set(Array.from(A.keys()).concat(Array.from(B.keys()))));
  for (const id of ids) {
    const a = A.get(id), b = B.get(id);
    const ref = (a ?? b)!;
    const tipo = tipoDoSetor(ref.setor);
    const alvos = [
      grupo("TODAS", { empresa: "TODAS" }),
      grupo(`E|${ref.empresa}`, { empresa: ref.empresa }),
      grupo(`T|${ref.empresa}|${tipo}`, { empresa: ref.empresa, tipo }),
      grupo(`T|TODAS|${tipo}`, { empresa: "TODAS", tipo }),
      grupo(`S|${ref.empresa}|${ref.setor}`, { empresa: ref.empresa, tipo, setor: ref.setor }),
    ];
    for (const g of alvos) { if (a) g.pessoasAtual++; if (b) g.pessoasAnterior++; }
    for (const campo of ["vr", "vt"] as const) {
      const partes = decompor(a, b, campo);
      for (const g of alvos) {
        const bl = g[campo];
        bl.atual = r2(bl.atual + (a?.[campo] ?? 0));
        bl.anterior = r2(bl.anterior + (b?.[campo] ?? 0));
        for (const p of partes) {
          const c = (bl.causas[p.causa] ??= { valor: 0, pessoas: [] });
          c.valor = r2(c.valor + p.valor);
          c.pessoas.push({ nome: ref.nome, setor: ref.setor, valor: p.valor, detalhe: p.detalhe });
        }
      }
    }
  }
  // Ordena as pessoas de cada motivo pelo tamanho do efeito e limita a lista
  for (const g of Array.from(grupos.values())) for (const bl of [g.vr, g.vt]) for (const k of Object.keys(bl.causas) as Causa[]) {
    const c = bl.causas[k]!;
    c.pessoas.sort((x, y) => Math.abs(y.valor) - Math.abs(x.valor));
    c.pessoas = c.pessoas.slice(0, 60);
  }
  return { mesAnterior: ant, diasAtual: pa.diasUteis, diasAnterior: pb.diasUteis, grupos: Array.from(grupos.values()) };
}
