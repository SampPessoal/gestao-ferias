// Júlia — planejamento de férias (1, 2 ou 3), com as mesmas contas da Relação de Férias:
// "planejar férias do Igor dia 05/01/2027, 20 dias, planejamento 1, com venda" → prévia com fim e retorno + Confirmar.
// "planejamento do Igor" → mostra os 3 planejamentos com fim e retorno.
import { eq } from "drizzle-orm";
import { colaboradores } from "../drizzle/schema";
import { calcFim, calcRetorno, problemaSaida, textoPlanejamento } from "../shared/feriasCalc";
import { lerPlanejamento } from "../shared/planejamento";
import { getDb } from "./db";
import { acharPorNome, type Colab, nomeBonito, palavrasDoNome } from "./julia";
import { datasDoTexto } from "./juliaBloco1";
import type { RespostaComAcao } from "./juliaComandos";

const br = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "—");
const norm = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9/ ]/g, " ").replace(/\s+/g, " ").trim();
const TIRAR = /\b(planej\w*|ferias|planejamentos?|primeiro|segundo|terceiro|lanc\w*|marc\w*|coloc\w*|program\w*|agend\w*|alter\w*|mud\w*|troc\w*|defin\w*|limp\w*|apag\w*|tir\w*|remov\w*|cancel\w*|mostr\w*|ver|qual|quais|como|esta|estao|o|os|a|as|do|da|dos|das|de|dia|em|no|na|para|pra|por|a partir|partir|saida|saindo|sai|dias?|com|sem|venda|vend\w*|abono|pecuniario|e|retorno|volta|quando|ate)\b/g;

function quem(t: string, cs: Colab[]): { c?: Colab; erro?: RespostaComAcao } {
  const pal = palavrasDoNome(t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ").replace(/\b\d+\b/g, " ").replace(TIRAR, " "));
  const ativos = cs.filter((c) => c.status === "ativo");
  if (!pal.length) return { erro: { texto: "De quem é o planejamento? Ex.: \"planejar férias do Igor Santos dia 05/01/2027, 20 dias, planejamento 1\"." } };
  const a = acharPorNome(pal, ativos);
  if (!a.length) return { erro: { texto: `Não encontrei colaborador ativo com "${pal.join(" ")}".` } };
  if (a.length > 1) return { erro: { texto: `Encontrei ${a.length} pessoas. Qual delas?`, sugestoes: a.slice(0, 6).map((c) => `planejamento do ${nomeBonito(c.nome)}`) } };
  return { c: a[0] };
}

/** "planejamento 2", "segundo planejamento", "p3". */
export function numeroDoPlanejamento(t: string): 1 | 2 | 3 | null {
  const m = /\bplanejamento\s*([123])\b|\bp([123])\b/.exec(t);
  if (m) return Number(m[1] ?? m[2]) as 1 | 2 | 3;
  if (/\bprimeiro planejamento\b/.test(t)) return 1;
  if (/\bsegundo planejamento\b/.test(t)) return 2;
  if (/\bterceiro planejamento\b/.test(t)) return 3;
  return null;
}

const linhaPlan = (texto: string | null | undefined, venda: boolean) => {
  const l = lerPlanejamento(texto);
  if (!l) return [texto || "—", "", "", ""];
  return [`${br(l.inicio)} a ${br(l.fim)}`, `${l.dias}${venda ? " + 10 vendidos" : ""}`, br(calcRetorno(l.fim)), venda ? "Sim" : "Não"];
};

export async function tentarPlanejamento(pergunta: string, cs: Colab[]): Promise<RespostaComAcao | null> {
  const t = norm(pergunta);
  if (!/\bplanej\w*\b/.test(t)) return null;
  // Lista geral / relatório fica com as outras telas
  if (/\b(todos|quem|lista|relatorio|planilha|excel)\b/.test(t)) return null;
  const p = quem(t, cs);
  const n = numeroDoPlanejamento(t);
  const datas = datasDoTexto(t);
  const limpar = /\b(limp\w*|apag\w*|remov\w*|tir\w*|cancel\w*)\b/.test(t);

  // Consultar
  if (!datas.length && !limpar) {
    if (p.erro) return p.erro.texto.startsWith("De quem") ? null : p.erro;
    const db = await getDb();
    const [r] = db ? await db.select().from(colaboradores).where(eq(colaboradores.id, p.c!.id)).limit(1) : [];
    if (!r) return { texto: "Não consegui ler o cadastro agora." };
    const x = r as any;
    const linhas = [1, 2, 3].map((i) => [`Planejamento ${i}`, ...linhaPlan(x[`planejamento${i}`], !!x[`planejamento${i}Venda`])]);
    const nome = nomeBonito(p.c!.nome);
    return {
      titulo: `Planejamento de férias — ${nome}`,
      texto: linhas.some((l) => l[2]) ? "Fim, dias e retorno calculados como na Relação de Férias." : "Nenhum planejamento preenchido ainda.",
      tabela: { colunas: ["", "Período", "Dias", "Retorno", "Venda"], linhas },
      sugestoes: [`planejar férias do ${nome.split(" ")[0]} dia 05/01, 30 dias, planejamento 1`],
    };
  }
  if (p.erro) return p.erro;
  const c = p.c!;
  const nome = nomeBonito(c.nome);
  if (!n) return { texto: `Qual planejamento: 1, 2 ou 3? Ex.: "planejar férias do ${nome.split(" ")[0]} dia ${datas[0] ? br(datas[0]).slice(0, 5) : "05/01"}, 30 dias, planejamento 1".` };

  if (limpar && !datas.length) {
    return {
      titulo: `Limpar planejamento ${n} de ${nome}`, texto: "Nada foi gravado ainda.",
      acao: { tipo: "planejamento", titulo: `Planejamento ${n}`, colunas: ["Colaborador", "Passa a ser"],
        itens: [{ id: c.id, nome, cols: [nome, "(vazio)"], dados: { n, texto: null, venda: 0 } }] },
    };
  }

  const saida = datas[0];
  let dias = 0;
  const d = /\b(\d{1,2})\s*dias?\b/.exec(t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " "));
  if (d) dias = Number(d[1]);
  else if (datas[1] && datas[1] >= saida) dias = Math.round((Date.parse(datas[1]) - Date.parse(saida)) / 86400000) + 1;
  if (!(dias >= 1 && dias <= 60)) return { texto: `Quantos dias? Ex.: "planejar férias do ${nome.split(" ")[0]} dia ${br(saida).slice(0, 5)}, 20 dias, planejamento ${n}" ou "de ${br(saida).slice(0, 5)} a 24/01".` };

  const venda = /\b(sem venda|nao vend\w*|sem vender)\b/.test(t) ? false : /\b(venda|vend\w*|abono pecuniario)\b/.test(t);
  const fim = calcFim(saida, dias);
  const retorno = calcRetorno(fim);
  const aviso = problemaSaida(saida);
  const texto = textoPlanejamento(saida, dias);
  return {
    titulo: `Planejamento ${n} de ${nome}`,
    texto: `${br(saida)} a ${br(fim)} · ${dias} dias${venda ? ` + 10 vendidos = ${dias + 10}` : ""} · retorno ${br(retorno)}.${aviso ? ` ⚠️ ${aviso}` : ""} Nada foi gravado ainda.`,
    acao: { tipo: "planejamento", titulo: `Planejamento ${n}`, colunas: ["Colaborador", "Saída", "Fim", "Dias", "Retorno", "Venda"],
      itens: [{ id: c.id, nome, cols: [nome, br(saida), br(fim), String(dias), br(retorno), venda ? "Sim" : "Não"], dados: { n, texto, venda: venda ? 1 : 0 } }] },
  };
}

/** Grava o planejamento confirmado. */
export async function executarPlanejamento(id: number, d: Record<string, string | number | null>) {
  const n = Number(d.n);
  if (![1, 2, 3].includes(n)) throw new Error("planejamento inválido");
  const texto = d.texto ? String(d.texto) : null;
  if (texto && !lerPlanejamento(texto)) throw new Error("datas inválidas");
  const db = await getDb();
  if (!db) throw new Error("banco indisponível");
  await db.update(colaboradores).set({ [`planejamento${n}`]: texto, [`planejamento${n}Venda`]: !!texto && Number(d.venda) === 1 } as any).where(eq(colaboradores.id, id));
}
