// Júlia — "entende qualquer jeito de pedir": quando ela não reconhece a frase (ou fica faltando um dado,
// como o dia), o Gemini reescreve o pedido no formato dos comandos da Júlia e ela responde normalmente
// (alterações continuam com prévia + Confirmar).
// LGPD: os nomes de colaboradores da frase são trocados por marcadores ([P1], [P2]…) antes de ir ao Gemini
// e voltam depois; nenhum dado do cadastro vai junto.
import { type Colab, normalizar, palavraConfere, palavrasDoNome, type RespostaJulia } from "./julia";
import { hojeBahia, somarDias } from "./juliaDia";

const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const NAO_SAO_NOMES = new Set(normalizar(`janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro
  freire joanes solar sudoeste azul rosa amarelo verde branco julia gemini zorya amil odontoprev zurich caju live fabrica
  manha tarde noite hoje amanha ontem segunda terca quarta quinta sexta sabado domingo`).split(" "));

/** Troca os nomes de colaboradores da frase por [P1], [P2]… (palavras seguidas do mesmo nome viram um marcador só). */
export function mascararNomes(frase: string, cs: { nome: string }[], extrasNaoNome: string[] = []): { texto: string; nomes: string[] } {
  const tokensNomes = new Set<string>();
  for (const c of cs) for (const tk of normalizar(c.nome).split(" ")) if (tk.length >= 3) tokensNomes.add(tk);
  const lista = Array.from(tokensNomes);
  const proibidas = new Set([...Array.from(NAO_SAO_NOMES), ...extrasNaoNome.flatMap((e) => normalizar(e).split(" "))]);
  const ehNome = (palavra: string) => {
    const n = normalizar(palavra);
    if (n.length < 3 || proibidas.has(n) || /\d/.test(n)) return false;
    if (!palavrasDoNome(n).length) return false; // palavra de pergunta/comando
    return tokensNomes.has(n) || (n.length >= 5 && lista.some((tk) => palavraConfere(n, tk)));
  };
  const partes = frase.split(/(\s+)/);
  const nomes: string[] = []; const out: string[] = [];
  let atual: string[] = [];
  const fechar = () => { if (atual.length) { nomes.push(atual.join(" ")); out.push(`[P${nomes.length}]`); atual = []; } };
  for (const p of partes) {
    if (/^\s+$/.test(p)) { if (!atual.length) out.push(p); continue; }
    const m = /^([^A-Za-zÀ-ÿ]*)([A-Za-zÀ-ÿ'-]+)([^A-Za-zÀ-ÿ]*)$/.exec(p);
    if (m && ehNome(m[2])) {
      if (m[1]) { fechar(); out.push(m[1]); }
      atual.push(m[2]);
      if (m[3]) { fechar(); out.push(m[3]); }
      continue;
    }
    fechar();
    if (out.length && !/\s$/.test(out[out.length - 1]) && !/^\s/.test(p)) out.push(" ");
    out.push(p);
  }
  fechar();
  return { texto: out.join("").replace(/\s+/g, " ").replace(/\]\s*(?=\[)/g, "] ").trim(), nomes };
}

export function desmascarar(texto: string, nomes: string[]): string {
  return texto.replace(/\[P(\d+)\]/g, (m, i) => nomes[Number(i) - 1] ?? m);
}

/** A resposta da Júlia mostra que ela não entendeu ou ficou faltando um dado? */
export function vale_traduzir(r: RespostaJulia): boolean {
  if (r.acao || r.tabela || r.linhas?.length || r.planilha || r.ficha || r.cards?.length) return false;
  const t = (r.texto ?? "").trim();
  return /^(Não entendi|Não encontrei ninguém com|Qual o dia|Qual o nome|Para qual|Para quanto|De quem|De qual|Quem (eu|já)|Faltou|Diga assim)/.test(t);
}

/** Pede ao Gemini o comando da Júlia equivalente. Devolve null se não houver tradução. */
export async function traduzirPedido(pergunta: string, cs: Colab[]): Promise<string | null> {
  const { configIA, perguntarGemini } = await import("./configIA");
  const cfg = await configIA();
  if (!cfg.token || !cfg.ativo) return null;
  const { MANUAL_JULIA } = await import("./juliaConhecimento");
  const { lerTodas } = await import("./folgasListas");
  const listas = (await lerTodas().catch(() => [])).map((l) => l.nome);
  const { texto, nomes } = mascararNomes(pergunta, cs, listas);
  const hoje = hojeBahia();
  const dow = new Date(`${hoje}T12:00:00Z`).getUTCDay();
  const proximos = Array.from({ length: 7 }, (_, i) => somarDias(hoje, i + 1)).map((d) => `${DIAS[new Date(`${d}T12:00:00Z`).getUTCDay()]} = ${d.slice(8, 10)}/${d.slice(5, 7)}`).join(", ");
  const contexto = [
    "Você converte um pedido de RH escrito de forma livre em UM comando no formato que a assistente Júlia entende.",
    "Responda SÓ com o comando, em uma linha, sem aspas e sem explicação. Se o pedido não corresponder a nenhum comando abaixo, responda exatamente: NADA",
    "Mantenha os marcadores [P1], [P2]… exatamente como vieram (são nomes de pessoas). Não invente nomes nem valores que não estão no pedido.",
    `Hoje é ${DIAS[dow]}, ${hoje.slice(8, 10)}/${hoje.slice(5, 7)}/${hoje.slice(0, 4)}. Próximos dias: ${proximos}. Converta datas relativas (amanhã, sexta, semana que vem) para dd/mm.`,
    listas.length ? `Listas de folgas a tirar que existem: ${listas.join(", ")}.` : "",
    "Comandos que a Júlia entende (com exemplos):",
    ...MANUAL_JULIA.map(([a, b]) => `- ${a}: ${b}`),
  ].filter(Boolean).join("\n");
  let resp: string;
  try { resp = await perguntarGemini(texto, contexto, cfg); } catch { return null; }
  const linha = resp.split("\n").map((l) => l.trim()).find(Boolean)?.replace(/^["'“”`]+|["'“”`]+$/g, "").trim() ?? "";
  if (!linha || /^nada\b/i.test(linha) || linha.length > 300) return null;
  const final = desmascarar(linha, nomes);
  if (/\[P\d+\]/.test(final)) return null;
  return normalizar(final) === normalizar(pergunta) ? null : final;
}
