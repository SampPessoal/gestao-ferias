import { acharPorNome, mesNaPergunta, nomeBonito, normalizar, palavrasDoNome, type Colab, type RespostaJulia } from "./julia";
import { naoComemora } from "../shared/naoComemora";
import { idsComFoto } from "./aniversarioFotos";

// Cards de aniversário pela Júlia: "card de aniversário da Silvia", "cards de dezembro", "cards de hoje".
// A Júlia só diz quais cards baixar; o navegador desenha cada um no modelo do RH.

export type CardJulia = { colaboradorId: number; nome: string; dia: number; mes: number };

const MESES_BR = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const FORA_DO_NOME = new Set(`card cards cartao cartoes arte artes post posts postagem story stories parabens parabenizar aniversario aniversarios
aniversariante aniversariantes niver dia dias data baixar baixa baixe gerar gera gere fazer faz faca faz montar monte monta prepara preparar pronto prontos manda mande mandar
envia enviar me pra para do da dos das de o a os as hoje amanha mes deste desse proximo esse este todos todas`.split(/\s+/));
const PEDE_CARD = /\b(cards?|cartao|cartoes|artes?|posts?|postagem|stories|story)\b/;

const nascimento = (c: Colab) => {
  const d = c.dataNascimento instanceof Date ? c.dataNascimento.toISOString() : String(c.dataNascimento ?? "");
  return /^\d{4}-\d{2}-\d{2}/.test(d) ? { dia: Number(d.slice(8, 10)), mes: Number(d.slice(5, 7)) } : null;
};
const primeiro = (n: string) => nomeBonito(n).split(" ")[0];
const ONDE_FOTO = "Envie a foto em Relações → Aniversários (botão “Foto” ou “Enviar fotos do mês”).";

export async function tentarCards(pergunta: string, cs: Colab[]): Promise<RespostaJulia | null> {
  const t = normalizar(pergunta);
  if (!PEDE_CARD.test(t)) return null;
  if (!/aniversari|parabens|niver/.test(t) && !/\bcards?\b/.test(t)) return null;

  // null = o sistema ainda não guarda fotos (ficam no navegador); quem confere é a tela
  let fotos: Map<number, string> | null;
  try { fotos = await idsComFoto(); } catch { fotos = null; }
  const temFoto = (id: number) => (fotos ? fotos.has(id) : true);

  // Uma pessoa: "card da Silvia", "card de aniversário do João Vitor"
  // Data pedida: "card do dia 19/12", "cards de 19/12", "card do dia 19" (mês atual ou o citado)
  const dataPedida = /\b(\d{1,2})\/(\d{1,2})\b/.exec(t);
  const diaSolto = dataPedida ? null : /\bdia (\d{1,2})\b/.exec(t);
  const nomes = dataPedida || diaSolto ? [] : palavrasDoNome(t).filter((w) => !FORA_DO_NOME.has(w) && !MESES_BR.some((m) => normalizar(m) === w));
  if (nomes.length) {
    const achados = acharPorNome(nomes, cs);
    if (achados.length > 1) {
      return { texto: `Encontrei ${achados.length} pessoas. De quem é o card?`, sugestoes: achados.slice(0, 6).map((c) => `Card de aniversário do ${nomeBonito(c.nome)}`) };
    }
    if (achados.length === 1) {
      const c = achados[0];
      const n = nascimento(c);
      if (naoComemora(c.id)) return { titulo: `Card de ${nomeBonito(c.nome)}`, texto: `${nomeBonito(c.nome)} não comemora aniversário por causa da religião, então não fazemos card nem homenagem.` };
      if (!n) return { texto: `${nomeBonito(c.nome)} não tem data de nascimento no cadastro, então não consigo montar o card.` };
      if (!temFoto(c.id)) return { titulo: `Card de ${nomeBonito(c.nome)}`, texto: `Ainda não tenho a foto de ${primeiro(c.nome)} (aniversário ${String(n.dia).padStart(2, "0")}/${String(n.mes).padStart(2, "0")}). ${ONDE_FOTO}` };
      return {
        titulo: `Card de aniversário de ${nomeBonito(c.nome)}`,
        texto: `Card de ${String(n.dia).padStart(2, "0")}/${String(n.mes).padStart(2, "0")} baixando.`,
        cards: [{ colaboradorId: c.id, nome: c.nome, ...n }],
      };
    }
    return { texto: `Não encontrei ninguém com o nome “${nomes.join(" ")}”. Fale o nome como está no cadastro, ou peça “cards de dezembro”.` };
  }

  // Um dia ou um mês: "cards de hoje", "cards de amanhã", "cards dos aniversariantes de dezembro"
  const agora = new Date(Date.now() - 3 * 3600_000); // horário da Bahia
  let dia: number | null = null;
  let mes = mesNaPergunta(t);
  if (dataPedida) { dia = Number(dataPedida[1]); mes = Number(dataPedida[2]); }
  else if (diaSolto) { dia = Number(diaSolto[1]); mes = mes ?? agora.getUTCMonth() + 1; }
  if (dia && (!mes || mes < 1 || mes > 12 || dia < 1 || dia > 31)) return { texto: "Não entendi a data. Ex.: \"card de aniversário do dia 19/12\"." };
  if (dia) { /* data já definida */ }
  else if (/\bhoje\b/.test(t)) { dia = agora.getUTCDate(); mes = agora.getUTCMonth() + 1; }
  else if (/\bamanha\b/.test(t)) { const a = new Date(agora.getTime() + 86400_000); dia = a.getUTCDate(); mes = a.getUTCMonth() + 1; }
  if (!mes) mes = agora.getUTCMonth() + 1;
  const quando = dia ? `${String(dia).padStart(2, "0")}/${String(mes).padStart(2, "0")}` : MESES_BR[mes - 1].toLowerCase();

  const aniv = cs
    .filter((c) => c.status === "ativo")
    .map((c) => ({ c, n: nascimento(c) }))
    .filter((x): x is { c: Colab; n: { dia: number; mes: number } } => !!x.n && x.n.mes === mes && (!dia || x.n.dia === dia))
    .sort((a, b) => a.n.dia - b.n.dia || a.c.nome.localeCompare(b.c.nome, "pt-BR"));
  if (!aniv.length) return { texto: `Ninguém faz aniversário em ${quando}.` };

  const semFesta = aniv.filter((x) => naoComemora(x.c.id));
  const prontos = aniv.filter((x) => temFoto(x.c.id) && !naoComemora(x.c.id));
  const faltam = aniv.filter((x) => !temFoto(x.c.id) && !naoComemora(x.c.id));
  const dm = (x: { n: { dia: number; mes: number } }) => `${String(x.n.dia).padStart(2, "0")}/${String(x.n.mes).padStart(2, "0")}`;
  const tabela = fotos
    ? { colunas: ["Dia", "Nome", "Foto"], linhas: aniv.map((x) => [dm(x), nomeBonito(x.c.nome), naoComemora(x.c.id) ? "não comemora (religião)" : fotos!.has(x.c.id) ? "✓ card baixado" : "falta a foto"]) }
    : { colunas: ["Dia", "Nome"], linhas: aniv.map((x) => [dm(x), nomeBonito(x.c.nome)]) };
  const partes = [
    !fotos ? `${aniv.length} aniversariante(s) em ${quando}. Baixando os cards de quem já tem foto.`
      : prontos.length ? `Baixando ${prontos.length} card(s) de ${quando}.` : `Nenhum card de ${quando} pronto ainda.`,
    faltam.length ? `Falta a foto de ${faltam.length}: ${faltam.map((x) => primeiro(x.c.nome)).join(", ")}. ${ONDE_FOTO}` : "",
    semFesta.length ? `Sem card para ${semFesta.map((x) => nomeBonito(x.c.nome)).join(" e ")}: não comemora(m) aniversário por religião.` : "",
  ];
  return {
    titulo: `Cards de aniversário · ${dia ? quando : MESES_BR[mes - 1]}`,
    texto: partes.filter(Boolean).join(" "),
    tabela,
    cards: prontos.map((x) => ({ colaboradorId: x.c.id, nome: x.c.nome, ...x.n })),
  };
}
