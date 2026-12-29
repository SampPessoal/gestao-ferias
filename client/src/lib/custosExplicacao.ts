// Textos e seleção dos grupos do "Por que mudou?" (tela de Custos, Excel e PDF usam os mesmos).
export type Causa = "entrou" | "saiu" | "ferias" | "atestado" | "faltas" | "diasUteis" | "adicionais" | "valor" | "outros";
export type PessoaCausa = { nome: string; setor: string; valor: number; detalhe: string };
export type Bloco = { atual: number; anterior: number; causas: Partial<Record<Causa, { valor: number; pessoas: PessoaCausa[] }>> };
export type Grupo = { chave: string; empresa: string; tipo?: string; setor?: string; pessoasAtual: number; pessoasAnterior: number; vr: Bloco; vt: Bloco };
export type Explicacao = { mesAnterior: { ano: number; mes: number }; diasAtual: number; diasAnterior: number; grupos: Grupo[] };
export type Campo = "vr" | "vt" | "ambos";

export const ROTULO_CAUSA: Record<Causa, string> = {
  entrou: "Pessoas que entraram", saiu: "Pessoas que saíram", ferias: "Férias", atestado: "Atestados",
  faltas: "Faltas e descontos lançados", diasUteis: "Dias úteis do mês", adicionais: "Dias a mais lançados",
  valor: "Mudança no valor do dia", outros: "Outros ajustes",
};
export const EXPLICA_CAUSA: Record<Causa, string> = {
  entrou: "colaboradores que não estavam na planilha do mês anterior",
  saiu: "colaboradores que estavam no mês anterior e não estão mais (desligados ou tirados da planilha)",
  ferias: "dias de férias a mais (ou a menos) que no mês anterior — quem está de férias não recebe VR/VT desses dias",
  atestado: "dias de atestado do mês anterior descontados agora",
  faltas: "faltas e descontos lançados na planilha (inclusive descontos em lote, como véspera de feriado)",
  diasUteis: "o mês tem mais ou menos dias úteis que o anterior",
  adicionais: "dias a mais lançados (ex.: trabalhou no sábado)",
  valor: "o valor diário de VR ou VT da pessoa mudou",
  outros: "feriado local, admissão no meio do mês, dias editados à mão ou limite de dias",
};

/** Junta VR e VT num bloco só. */
export function blocoDe(g: Grupo, campo: Campo): Bloco {
  if (campo !== "ambos") return g[campo];
  const causas: Bloco["causas"] = {};
  for (const b of [g.vr, g.vt]) for (const [k, c] of Object.entries(b.causas) as [Causa, { valor: number; pessoas: PessoaCausa[] }][]) {
    const alvo = (causas[k] ??= { valor: 0, pessoas: [] });
    alvo.valor = Math.round((alvo.valor + c.valor) * 100) / 100;
    for (const p of c.pessoas) {
      const ja = alvo.pessoas.find((x) => x.nome === p.nome);
      if (ja) ja.valor = Math.round((ja.valor + p.valor) * 100) / 100; else alvo.pessoas.push({ ...p });
    }
  }
  for (const c of Object.values(causas)) c!.pessoas.sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor));
  return { atual: g.vr.atual + g.vt.atual, anterior: g.vr.anterior + g.vt.anterior, causas };
}

export function causasOrdenadas(b: Bloco) {
  return (Object.entries(b.causas) as [Causa, { valor: number; pessoas: PessoaCausa[] }][])
    .filter(([, c]) => Math.abs(c.valor) >= 0.01)
    .sort((a, b2) => Math.abs(b2[1].valor) - Math.abs(a[1].valor));
}

const nomeEmp = (e: string) => (e === "TODAS" ? "Todas as empresas" : e.charAt(0) + e.slice(1).toLowerCase());
export function tituloGrupo(g: Grupo) {
  if (g.setor) return g.setor;
  if (g.tipo) return `${g.tipo}${g.empresa !== "TODAS" ? ` · ${nomeEmp(g.empresa)}` : " (todas as empresas)"}`;
  return nomeEmp(g.empresa);
}

/** Quais grupos mostrar para a empresa e a divisão escolhidas. */
export function gruposPara(dados: Explicacao | undefined, empresa: string, visao: "empresa" | "tipo" | "setor"): Grupo[] {
  if (!dados) return [];
  const E = empresa || "TODAS";
  const by = (k: string) => dados.grupos.find((g) => g.chave === k);
  if (visao === "empresa") return (empresa ? [by(`E|${E}`)] : [by("TODAS"), ...["FREIRE", "JOANES", "SOLAR", "SUDOESTE"].map((e) => by(`E|${e}`))]).filter(Boolean) as Grupo[];
  if (visao === "tipo") return ["Live", "Fábrica", "Sem setor"].map((t) => by(`T|${E}|${t}`)).filter((g): g is Grupo => !!g && (g.vr.atual + g.vt.atual + g.vr.anterior + g.vt.anterior) > 0);
  return dados.grupos.filter((g) => g.setor && (!empresa || g.empresa === empresa))
    .sort((a, b) => Math.abs((b.vr.atual + b.vt.atual) - (b.vr.anterior + b.vt.anterior)) - Math.abs((a.vr.atual + a.vt.atual) - (a.vr.anterior + a.vt.anterior)));
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const rotuloCampo = (c: Campo) => (c === "vr" ? "VR" : c === "vt" ? "VT" : "VR + VT");

/** Frase pronta: "O VR da Sudoeste foi R$ X em janeiro, R$ Y a menos que em dezembro. O que mais pesou: ..." */
export function fraseResumo(g: Grupo, campo: Campo, mes: string, mesAnt: string): string {
  const b = blocoDe(g, campo);
  const dif = b.atual - b.anterior;
  const quem = tituloGrupo(g);
  const base = `${rotuloCampo(campo)} de ${quem}: ${brl(b.atual)} em ${mes}` + (b.anterior > 0
    ? (Math.abs(dif) < 0.01 ? `, igual a ${mesAnt}.` : `, ${brl(Math.abs(dif))} a ${dif < 0 ? "menos" : "mais"} que em ${mesAnt} (${brl(b.anterior)}; ${dif < 0 ? "" : "+"}${((dif / b.anterior) * 100).toFixed(1).replace(".", ",")}%).`)
    : ".");
  const cs = causasOrdenadas(b).slice(0, 3);
  if (!cs.length || Math.abs(dif) < 0.01) return base;
  const partes = cs.map(([k, c]) => `${ROTULO_CAUSA[k].toLowerCase()} (${c.valor < 0 ? "−" : "+"}${brl(Math.abs(c.valor))}, ${c.pessoas.length} pessoa${c.pessoas.length === 1 ? "" : "s"})`);
  return `${base} O que mais pesou: ${partes.join("; ")}.`;
}
