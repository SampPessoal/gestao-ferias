// Júlia: perguntas sobre ponto (marcações do Zorya). Responde pela cópia guardada no sistema
// (tabela zoryaMarcacao); sem ela, explica o que falta e aponta a página.
import { acharPorNome, type Colab, nomeBonito, normalizar, palavrasDoNome, type RespostaJulia } from "./julia";
import { hojeBahia, somarDias } from "./juliaDia";
import { dataBR, formatarMinutos, minutosTrabalhados, normalizarNome, separarDataHora, horasUnicas } from "../shared/zorya";

const LINK = "/zorya/registros-ponto";

/** É pergunta sobre ponto? ("ponto facultativo" é feriado, não marcação) */
export function ehPerguntaDePonto(t: string): boolean {
  if (/\bponto facultativo\b/.test(t)) return false;
  if (/\b(onde fica|abr\w*|pagina|tela|como (configur|us)\w*)\b/.test(t)) return false; // dúvidas sobre a página seguem para o mapa do sistema
  return /\b(ponto|pontos|marcac\w*|batid\w*|bateu|bateram|zorya)\b/.test(t);
}

function diaDaPergunta(t: string, hoje: string): string {
  if (/\bontem\b/.test(t)) return somarDias(hoje, -1);
  const m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(t);
  if (m) return `${m[3] ?? hoje.slice(0, 4)}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return hoje;
}

const PALAVRAS_DO_PEDIDO = /\b(ponto|pontos|marcac\w*|batid\w*|bateu|bateram|zorya|registros?|de|do|da|dos|das|hoje|ontem|quem|quantos?|quantas?|o|a|os|as|e|no|na|em|dia|horarios?|horas?|mostr\w*|ver|veja|lista\w*)\b/g;

export async function tentarPonto(pergunta: string, cs: Colab[]): Promise<RespostaJulia | null> {
  const t = normalizar(pergunta);
  if (!ehPerguntaDePonto(t)) return null;
  const sugestoes = ["Pendências"];
  const { lerCopia } = await import("./zoryaSync");
  const hoje = hojeBahia();
  const dia = diaDaPergunta(t, hoje);
  let copia: Awaited<ReturnType<typeof lerCopia>> = null;
  try { copia = await lerCopia(dia, dia, null); } catch { copia = null; }
  if (!copia) {
    return {
      titulo: "Registros de ponto (Zorya)",
      texto: `Ainda não tenho as marcações de ponto guardadas no sistema. Confira a integração em Zorya › Configuração; as marcações ficam na página Registros de Ponto (${LINK}).`,
      sugestoes,
    };
  }
  // Filtro por pessoa, se a pergunta citar um nome
  const pal = palavrasDoNome(t.replace(PALAVRAS_DO_PEDIDO, " "));
  const achados = pal.length ? acharPorNome(pal, cs) : [];
  const alvo = achados.length === 1 ? achados[0] : null;
  const { ligarColaboradores } = await import("./zorya");
  const mapa = await ligarColaboradores(copia.dados.map((d) => d.nome ?? ""));
  const porId = new Map(cs.map((c) => [c.id, c]));
  const doCadastro = (nome: string | null) => { const l = mapa.get(normalizarNome(nome)); return l ? porId.get(l.id) ?? null : null; };
  let pessoas = copia.dados.map((p) => {
    const horas = horasUnicas(p.registros.filter((r) => r.status !== false).map((r) => separarDataHora(r.datahora).hora)); // repetida no mesmo minuto conta 1 vez
    return { p, c: doCadastro(p.nome), horas };
  }).filter((x) => x.horas.length);
  if (alvo) pessoas = pessoas.filter((x) => x.c?.id === alvo.id);
  const quando = dia === hoje ? "hoje" : `em ${dataBR(dia)}`;
  const sinc = copia.ultima ? ` (última atualização ${new Date(copia.ultima).toLocaleString("pt-BR", { timeZone: "America/Bahia", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})` : "";
  if (!pessoas.length) {
    return { titulo: "Registros de ponto", texto: alvo ? `${nomeBonito(alvo.nome)} não tem marcação ${quando}${sinc}.` : `Nenhuma marcação ${quando}${sinc}.`, sugestoes };
  }
  pessoas.sort((a, b) => (a.c?.nome ?? a.p.nome).localeCompare(b.c?.nome ?? b.p.nome));
  const impares = pessoas.filter((x) => x.horas.length % 2 === 1).length;
  return {
    titulo: alvo ? `Ponto de ${nomeBonito(alvo.nome)} — ${dataBR(dia)}` : `Registros de ponto — ${dataBR(dia)}`,
    texto: `${pessoas.length} colaborador(es) com marcação ${quando}${impares ? ` · ${impares} com número ímpar de batidas` : ""}${sinc}.`,
    tabela: {
      colunas: ["Colaborador", "Marcações", "Horários", "Horas"],
      linhas: pessoas.map((x) => {
        const min = minutosTrabalhados(x.horas);
        return [nomeBonito(x.c?.nome ?? x.p.nome), String(x.horas.length), x.horas.join(" · "), min == null ? "—" : formatarMinutos(min)];
      }),
    },
    sugestoes,
  };
}
