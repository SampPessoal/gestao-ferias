// Júlia — tudo da Planilha VR/VT:
//  1) Guia: explica cada aba, botão, coluna, cartão e regra da tela ("como funciona a planilha VR/VT",
//     "o que é a relação de pedido", "como lanço descontos em lote", "o que é o desc. VR"…).
//  2) Descontos (ausências) em lote pela conversa: "descontar 1 dia de todos em janeiro",
//     "descontar o dia 31/12 da Sudoeste Live em janeiro", "descontar 1 dia de todos menos Igor e Lorena",
//     "descontar 2 dias do Igor, da Lorena e do Davi", "retirar o desconto de 1 dia de todos em janeiro".
//     Sempre com prévia + Confirmar (tipo "desconto": grava a ausência manual final de cada pessoa).
import { and, eq, inArray } from "drizzle-orm";
import { ausenciasVRVT } from "../drizzle/schema";
import { getDb } from "./db";
import { acharPorNome, type Colab, nomeBonito, normalizar, palavrasDoNome, type RespostaJulia } from "./julia";
import type { RespostaComAcao } from "./juliaComandos";

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_BR = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MES_RE = MESES.join("|");

// ───────────────────────────── 1) GUIA DA TELA ─────────────────────────────

type Topico = { id: string; chaves: RegExp; titulo: string; texto: string; linhas: [string, string][] };

export const TOPICOS_PLANILHA: Topico[] = [
  {
    id: "visao", chaves: /\b(visao geral|para que serve|pra que serve|o que e a planilha|o que faz a planilha)\b/,
    titulo: "Planilha VR/VT — visão geral",
    texto: "Fica em Benefícios › Planilha VR/VT. Calcula o VR e o VT de cada colaborador no mês, por quinzena e por setor, para fazer o pedido do Caju e mandar para a contabilidade e o financeiro.",
    linhas: [
      ["Mês que abre", "sempre o mês seguinte (em dezembro abre janeiro), porque o Caju é pedido no mês anterior. As setas ‹ › e os campos de mês e ano trocam o mês."],
      ["Quem entra", "colaboradores ativos que recebem VR, VT ou valor fixo e que estão \"na planilha\" (veja Gerenciar Colaboradores). Desligado sai sozinho."],
      ["De onde vêm os valores", "do cadastro (Benefícios / ficha): VR por dia, VT por dia, valores fixos e forma de recebimento no Caju."],
      ["Conta básica", "dias a pagar = dias úteis da quinzena − ausências; valor = dias × valor por dia."],
      ["Ao vivo", "tudo é recalculado na hora: férias, atestados, ausências, feriados e mudanças no cadastro aparecem na mesma hora."],
    ],
  },
  {
    id: "gerar", chaves: /\b(gerar|gerada|apagar (a )?planilha|excluir (a )?planilha|deletar (a )?planilha)\b/,
    titulo: "Gerar e apagar a planilha do mês",
    texto: "Um mês novo aparece vazio com o botão \"Gerar Planilha de <mês> <ano>\". Depois de gerar, a planilha do mês fica disponível e é recalculada sempre ao vivo.",
    linhas: [
      ["Gerar Planilha", "libera o mês para trabalhar (não congela valores: o cálculo continua ao vivo)."],
      ["Apagar Planilha (botão vermelho)", "pede confirmação e desfaz a geração daquele mês, apagando também os dias que foram editados à mão nas células. As ausências lançadas não são apagadas."],
    ],
  },
  {
    id: "filtros", chaves: /\b(filtros?|filtrar|buscar|busca|empresa e setor|por empresa|por setor)\b/,
    titulo: "Filtros e busca",
    texto: "Na linha de cima da planilha:",
    linhas: [
      ["Empresa", "mostra só Freire, Joanes, Solar ou Sudoeste."],
      ["Setor", "mostra só um setor."],
      ["Buscar colaborador", "acha pelo nome (sem acento). O Excel exportado segue o que está filtrado."],
      ["Ocultar valores", "o olho no topo do sistema esconde os valores em R$ da tela."],
    ],
  },
  {
    id: "cartoes", chaves: /\b(cartoes|cartao|chips?|topo|resumo do topo|numeros de cima|total do mes|total da (1a|primeira|2a|segunda) quinzena)\b/,
    titulo: "Cartões do topo",
    texto: "A faixa logo abaixo dos filtros resume o mês:",
    linhas: [
      ["Dias úteis", "1ª quinzena, 2ª quinzena e total do mês (para quem é de Salvador)."],
      ["Colaboradores", "quantas pessoas estão na planilha."],
      ["Ausências", "soma dos dias de ausência do mês (férias, atestados e ausências manuais)."],
      ["Total 1ª / Total 2ª quinzena / Total do mês", "VR + VT de todo mundo (o mesmo do Excel)."],
      ["Feriados", "quantos feriados em dia de semana foram descontados e quantos são só do interior; passe o mouse para ver quais."],
    ],
  },
  {
    id: "dias", chaves: /\b(dias uteis|quinzenas?|como (sao|e) contad|como conta os dias|1a quinzena|2a quinzena|primeira quinzena|segunda quinzena)\b/,
    titulo: "Dias úteis e quinzenas",
    texto: "O sistema conta os dias úteis do mês (segunda a sexta, sem feriados) e divide em duas quinzenas:",
    linhas: [
      ["1ª quinzena", "os 10 primeiros dias úteis do mês."],
      ["2ª quinzena", "o resto dos dias úteis."],
      ["Feriado", "não conta como dia útil (veja \"feriados na planilha\")."],
      ["Escala especial", "quem tem escala própria (ex.: José dos Anjos, marinheiro, que só folga às terças) conta os dias da escala, e para ele feriado e fim de semana contam como trabalhados."],
      ["Dias a mais de VT", "algumas pessoas ganham dias extras de VT na 2ª quinzena todo mês (ex.: Fábrica Smed Alagoas, +2). Fica no lápis de editar."],
    ],
  },
  {
    id: "feriados", chaves: /\bferiados?\b/,
    titulo: "Feriados na Planilha VR/VT",
    texto: "Cada feriado em dia de semana tira um dia útil, mas só de quem ele vale:",
    linhas: [
      ["Nacional", "desconta de todo mundo."],
      ["Estadual (Bahia)", "desconta de quem trabalha na Bahia."],
      ["Municipal de Salvador", "só de quem é de Salvador (quem tem cidade do interior no cadastro não perde o dia)."],
      ["Municipal do interior", "só de quem é daquela cidade (campo cidade do interior na ficha). Aparece um selo roxo na pessoa; passe o mouse para ver o feriado."],
      ["Feriado de setor", "só dos setores marcados no feriado."],
      ["Onde cadastrar", "Gestão › Feriados (ou peça para mim: \"cadastrar feriado municipal dia 08/12 em Feira de Santana\")."],
    ],
  },
  {
    id: "ausencias", chaves: /\b(ausencias?|faltas?|coluna ausencia|como desconto|como descontar|descontar dias|desconto de dias)\b/,
    titulo: "Ausências (descontos de dias)",
    texto: "A coluna Ausências mostra quantos dias a pessoa vai perder no mês. Esses dias saem do VR e do VT.",
    linhas: [
      ["Férias", "os dias úteis de férias no mês entram sozinhos (Relação de Férias)."],
      ["Atestados", "os dias úteis do atestado entram sozinhos (Relação de Atestados)."],
      ["Ausência manual", "clique no número da coluna Ausências, digite os dias e aperte Enter (Esc cancela). Zero apaga."],
      ["Qual quinzena perde", "desconta primeiro da 2ª quinzena; se passar, desconta da 1ª."],
      ["Detalhe", "passe o mouse na ausência para ver quanto é de férias, de atestado e manual."],
      ["Folga", "folga não desconta VR/VT."],
      ["Vários de uma vez", "use o botão Descontos em lote ou peça para mim."],
    ],
  },
  {
    id: "lote", chaves: /\b(em lote|em massa|varias pessoas|varios colaboradores|de todos|todo mundo|descontos? em lote|dia 31)\b/,
    titulo: "Descontos em lote",
    texto: "Botão \"Descontos em lote\" (vermelho, ao lado de Gerenciar Colaboradores). Serve para lançar a mesma ausência para muita gente de uma vez — ex.: o dia 31/12 que foi pago e não trabalhado, descontado na planilha de janeiro.",
    linhas: [
      ["1. Mês", "abra a planilha do mês em que o desconto deve sair (ex.: janeiro)."],
      ["2. O que fazer", "Lançar desconto (tira dias) ou Retirar desconto (devolve dias lançados por engano)."],
      ["3. Dias e motivo", "quantos dias e o motivo (ex.: \"31/12 pago e não trabalhado\"); o motivo fica guardado na ausência."],
      ["4. Quem", "Todos (já vem todo mundo marcado — desmarque quem trabalhou), Por setor (clique em um ou vários setores) ou Por nome (busque e marque 2, 3, quantos quiser)."],
      ["5. Conferir", "cada nome mostra a ausência de antes e depois (ex.: 0 → 1)."],
      ["6. Lançar", "botão \"Lançar para X\": VR e VT de todos são recalculados na hora."],
      ["Soma", "o lote soma com as ausências manuais que a pessoa já tinha (2 + 1 = 3)."],
      ["Pela Júlia", "\"descontar 1 dia de todos em janeiro\", \"descontar 1 dia da Sudoeste Live em janeiro\", \"descontar 1 dia de todos menos Igor e Lorena\", \"retirar o desconto de 1 dia de todos em janeiro\"."],
    ],
  },
  {
    id: "colunas", chaves: /\b(colunas?|o que (e|significa) cada coluna|total geral|total geral vr|valor por dia)\b/,
    titulo: "Colunas da planilha",
    texto: "Cada linha é um colaborador (o setor aparece embaixo do nome):",
    linhas: [
      ["Ausências", "dias descontados no mês (clique para editar)."],
      ["VR — 1ª quinzena", "dias, valor por dia e total de VR."],
      ["VT — 1ª quinzena", "dias, valor por dia e total de VT."],
      ["Total 1ª quinzena", "VR + VT da 1ª quinzena."],
      ["VR e VT — 2ª quinzena / Total 2ª quinzena", "o mesmo para a 2ª quinzena."],
      ["Total geral", "VR + VT do mês."],
      ["Total geral VR", "só o VR do mês."],
      ["Desc. VR (10%)", "quanto o colaborador paga do VR (descontado na folha)."],
      ["Lápis", "abre a edição do colaborador."],
      ["Dias editáveis", "clicar no número de dias de uma quinzena permite trocar os dias à mão só naquele mês."],
    ],
  },
  {
    id: "descvr", chaves: /\b(desc\.? vr|desconto (do |de )?vr|descontos vr|10 ?%|dez por cento|coparticipacao do vr)\b/,
    titulo: "Desconto do VR (Desc. VR)",
    texto: "É a parte do VR que o colaborador paga, descontada na folha — não muda o que vai para o Caju.",
    linhas: [
      ["Padrão", "10% do VR do mês."],
      ["Outros tipos", "R$ 1,00 fixo ou sem desconto, conforme o cadastro da pessoa."],
      ["Onde aparece", "coluna Desc. VR na tela e DESCONTOS VR (10%) em cada aba do Excel."],
    ],
  },
  {
    id: "editar", chaves: /\b(lapis|editar (o |um )?colaborador|editar valores|mudar o valor|dias a mais|dias extras?)\b/,
    titulo: "Editar colaborador (lápis)",
    texto: "O lápis no fim da linha abre \"Editando colaborador\":",
    linhas: [
      ["Nome completo", "nome que aparece na planilha."],
      ["VR por dia", "valor por dia trabalhado."],
      ["VT por dia", "valor por dia trabalhado (0 = não recebe)."],
      ["Dias a mais de VT (2ª quinzena)", "somados aos dias úteis da 2ª quinzena todo mês (ex.: Fábrica Smed Alagoas). 0 = nenhum."],
      ["Atenção", "a mudança vai para o cadastro da pessoa e vale na hora para a planilha."],
    ],
  },
  {
    id: "cores", chaves: /\b(cores?|legenda|verde|vermelh|amarel|saldo livre|linha verde|listras?)\b/,
    titulo: "Cores e legenda (forma de recebimento no Caju)",
    texto: "A cor na lateral da linha diz como a pessoa recebe no Caju:",
    linhas: [
      ["Verde", "VT Saldo Livre (Caju)."],
      ["Vermelho", "VR Saldo Livre (Caju)."],
      ["Amarelo", "Auxílio veículo (Caju)."],
      ["Cinza", "normal."],
      ["Onde muda", "na ficha / Benefícios (forma de recebimento)."],
    ],
  },
  {
    id: "fixos", chaves: /\b(vt fixo|valor fixo|auxilio veiculo|aux\.? veiculo|fixo quinzenal|400|1\.?000)\b/,
    titulo: "VT fixo, valor fixo e auxílio veículo",
    texto: "Algumas pessoas não recebem por dia:",
    linhas: [
      ["VT fixo por quinzena", "valor fechado na quinzena (ex.: R$ 223,20 só na 1ª), em vez de dias × valor."],
      ["Valor fixo de VR", "valor por quinzena, proporcional aos dias quando há ausência."],
      ["Auxílio veículo", "valor mensal fixo (R$ 400 ou R$ 1.000), pago no Caju como auxílio veículo e somado na 1ª quinzena na Relação Financeira. No Excel da contabilidade aparece o valor, mas não soma no VT."],
    ],
  },
  {
    id: "abas", chaves: /\b(abas?|relacao de pedido|relacao da contabilidade|relacao financeira|pedido|contabilidade|financeir[ao]|relacao caju)\b/,
    titulo: "As três abas",
    texto: "Logo acima da tabela:",
    linhas: [
      ["Relação de Pedido", "junta por empresa: todos os setores Live num bloco e todos os Fábrica em outro, com o setor de origem embaixo do nome. É a que se usa para fazer o pedido do Caju."],
      ["Relação da Contabilidade", "a mesma conta, separada setor por setor. É a que vai para a contabilidade."],
      ["Relação Financeira", "VR e VT por núcleo e por quinzena de cada empresa, no modelo \"RELAÇÃO CAJU\" do financeiro, com o auxílio veículo na 1ª quinzena. Tem botão para baixar o Excel de cada empresa e confere se bate com a Contabilidade."],
    ],
  },
  {
    id: "excel", chaves: /\b(excel|exportar|baixar|planilha do rh|modelo|resumo)\b/,
    titulo: "Exportar Excel",
    texto: "Botão azul \"Exportar Excel\" (na Relação de Pedido ou na da Contabilidade; a Financeira tem os botões dela). Sai no modelo do RH:",
    linhas: [
      ["Arquivo", "\"VT VR - PEDIDO - <MÊS> - <ANO>\" ou \"VT VR - CONTABILIDADE - <MÊS> - <ANO>\"."],
      ["Abas", "uma por setor (Contabilidade) ou por empresa + Live/Fábrica (Pedido)."],
      ["Topo de cada aba", "BENEFÍCIO: CAJU <empresa> (<setor>), MÊS DE COMPETÊNCIA com os dias úteis e as duas quinzenas."],
      ["Colunas", "COLABORADOR, EMPRESA / SETOR, QTD DIAS, VALOR VR, TOTAL VR, QTD VT, VALOR VT, VALOR VT, TOTAL VR E VT (de cada quinzena), GERAL VR e DESCONTOS VR (10%)."],
      ["Fim de cada aba", "linha OBSERVAÇÕES com os totais e o TOTAL CAJU (VR + VT)."],
      ["Aba RESUMO", "por setor: total, VR e VT da 1ª quinzena, da 2ª, Total Caju, Geral VR e Geral VT, e o TOTAL GERAL."],
      ["Fórmulas", "os totais são fórmulas: mudou um valor no Excel, os totais e o resumo acompanham."],
    ],
  },
  {
    id: "gerenciar", chaves: /\b(gerenciar colaboradores|fora da planilha|tirar da planilha|colocar na planilha|incluir na planilha|excluir da planilha|quem aparece)\b/,
    titulo: "Gerenciar Colaboradores",
    texto: "Botão \"Gerenciar Colaboradores\": controla quem aparece na Planilha VR/VT.",
    linhas: [
      ["Tirar da planilha", "a pessoa continua ativa no sistema, mas deixa de entrar no VR/VT (fica em \"Fora da Planilha\")."],
      ["Colocar de volta", "na lista Fora da Planilha, adicione a pessoa de novo."],
      ["Desligado", "não precisa tirar: quem é inativado sai sozinho."],
    ],
  },
  {
    id: "ficha", chaves: /\b(ficha|dois cliques|2 cliques|duplo clique|clicar 2 vezes|clique duplo)\b/,
    titulo: "Abrir a ficha pela planilha",
    texto: "Clique duas vezes no nome do colaborador para abrir a ficha dele.",
    linhas: [],
  },
];

const JULIA_PLANILHA: [string, string][] = [
  ["Ver números", "\"planilha de janeiro\", \"planilha VR/VT da Sudoeste em janeiro\", \"quanto o Igor recebe de VR em janeiro\", \"planilha do Igor Santos\""],
  ["Descontar", "\"descontar 1 dia de todos em janeiro\", \"descontar o dia 31/12 de todos em janeiro\", \"descontar 1 dia da Sudoeste Live em janeiro\", \"descontar 1 dia de todos menos Igor e Lorena\", \"descontar 2 dias do Igor, da Lorena e do Davi em janeiro\""],
  ["Desfazer desconto", "\"retirar o desconto de 1 dia de todos em janeiro\", \"devolver 1 dia do Igor em janeiro\""],
  ["Valores", "\"alterar VR de todos para 42,50\", \"alterar VT do Igor para 11,80\", \"alterar VT de quem recebe 11,80 para 12,00\""],
  ["Explicar", "\"como funciona a planilha VR/VT\", \"o que é a relação de pedido\", \"o que é o desc. VR\", \"como lanço descontos em lote\", \"como funcionam os feriados na planilha\", \"o que significam as cores\""],
];

const PERGUNTA = /\b(como|o que|oque|pra que|para que|onde|explica|explique|me ensina|ensina|significa|serve|funciona|quero entender|o que e|qual a diferenca|cade|tem como|da pra|consigo)\b/;
const CONTEXTO = /\bplanilha\b|\bvr ?\/? ?vt\b|\bvrvt\b|\bvr e vt\b|\bvt e vr\b|\bcaju\b|\bdescontos? em lote\b|\brelacao (de pedido|da contabilidade|financeira)\b|\bgerenciar colaboradores\b|\bdesc\.? vr\b/;

/** Explica a tela da Planilha VR/VT. */
export function guiaPlanilhaVRVT(t0: string): RespostaJulia | null {
  const t = normalizar(t0);
  if (!PERGUNTA.test(t) || !CONTEXTO.test(t)) return null;
  // perguntas de números ("quanto", mês citado, "planilha do Fulano") ficam com a consulta da planilha
  if (/\bquanto|\bquantos\b|\btotal de\b/.test(t) && !/\bdesc/.test(t)) return null;
  if (new RegExp(`\\b(em|de|do mes de)\\s+(${MES_RE})\\b`).test(t) && !/\bdia 31\b/.test(t)) return null;
  if (/\b(tudo|cada parte|cada aba|todas as abas|cada funcao|completo|inteira|me ensina tudo)\b/.test(t)) return guiaCompleto();
  const achados = TOPICOS_PLANILHA.filter((x) => x.id !== "visao" && x.chaves.test(t));
  // tópicos mais específicos primeiro (descontos em lote ganha de ausências, etc.)
  const ordem = ["lote", "descvr", "gerenciar", "excel", "abas", "fixos", "cores", "editar", "feriados", "dias", "ausencias", "colunas", "cartoes", "filtros", "gerar", "ficha"];
  achados.sort((a, b) => ordem.indexOf(a.id) - ordem.indexOf(b.id));
  const tp = achados[0] ?? TOPICOS_PLANILHA[0];
  return {
    titulo: tp.titulo,
    texto: tp.texto,
    linhas: tp.linhas.map(([rotulo, valor]) => ({ rotulo, valor })),
    sugestoes: tp.id === "visao"
      ? ["Me ensina tudo da planilha VR/VT", "Como funcionam as abas da planilha?", "Como lanço descontos em lote na planilha?"]
      : ["Me ensina tudo da planilha VR/VT"],
  };
}

function guiaCompleto(): RespostaJulia {
  return {
    titulo: "Planilha VR/VT — tudo, parte por parte",
    texto: "Benefícios › Planilha VR/VT. Pergunte de qualquer parte para eu detalhar (ex.: \"como funcionam os feriados na planilha\").",
    tabela: {
      colunas: ["Parte", "Como funciona"],
      linhas: [
        ...TOPICOS_PLANILHA.map((tp) => [tp.titulo, [tp.texto, ...tp.linhas.map(([a, b]) => `${a}: ${b}`)].join(" · ")]),
        ...JULIA_PLANILHA.map(([a, b]) => [`Pela Júlia — ${a}`, b]),
      ],
    },
  };
}

// ───────────────────────────── 2) DESCONTOS EM LOTE ─────────────────────────────

export type PedidoDesconto = {
  modo: "lancar" | "retirar"; dias: number; mes: number; ano: number; motivo: string;
  alvo: Colab[]; fora: string[]; escopo: string;
};

/** Como normalizar(), mas mantém a vírgula (separa nomes). */
const normCom = (s: string) => (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9, ]/g, " ").replace(/\s*,\s*/g, " , ").replace(/\s+/g, " ").trim();

const recebe = (c: Colab) => {
  const n = (v: string | null) => (v == null || v === "" ? 0 : Number(v) || 0);
  return n(c.valorVR) > 0 || n(c.valorVT) > 0 || n(c.auxilioVeiculo) > 0;
};

function acharLista(texto: string, ativos: Colab[]): { achados: Colab[]; erros: string[] } {
  const achados: Colab[] = []; const erros: string[] = [];
  const pedacos = texto.split(/,|;|\s+e\s+(?=(?:o |a |do |da |de )?[a-z])|\s+\/\s+/).map((s) => s.trim()).filter(Boolean);
  for (const p of pedacos) {
    const pal = palavrasDoNome(p);
    if (!pal.length) continue;
    const a = acharPorNome(pal, ativos);
    if (a.length === 1) achados.push(a[0]);
    else if (!a.length) erros.push(`não achei "${pal.join(" ")}"`);
    else erros.push(`"${pal.join(" ")}" pode ser ${a.slice(0, 4).map((c) => nomeBonito(c.nome)).join(", ")} — use o nome completo`);
  }
  return { achados, erros };
}

/** Entende o pedido de desconto (sem ir ao banco). null = não é pedido de desconto. */
export function entenderDesconto(textoOriginal: string, cs: Colab[], hoje = new Date()): PedidoDesconto | { erro: RespostaComAcao } | null {
  let t = normCom(textoOriginal.replace(/(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?/g, " $1x$2 "));
  // "31/12" vira "31x12" (a barra some na normalização)
  const dataCitada = /\b(\d{1,2})x(\d{1,2})\b/.exec(t);
  let modo: "lancar" | "retirar" | null = null; let dias = 0; let motivoAuto = "";

  const ret = /\b(retir\w*|devolv\w*|estorn\w*|desfaz\w*|desfa\w*|cancel\w*|remov\w*|tir\w*)\s+(?:o |os )?(?:desconto|descontos|ausencia|ausencias)\s+(?:de\s+)?(\d{1,2})\s+dias?\b/.exec(t)
    ?? /\b(devolv\w*|estorn\w*)\s+(\d{1,2})\s+dias?\b/.exec(t);
  const lan = /\bdescont\w*\s+(?:mais\s+)?(\d{1,2})\s+dias?\b/.exec(t)
    ?? /\b(?:lanc\w*|registr\w*|coloc\w*|bot\w*)\s+(?:uma\s+|a\s+)?(\d{1,2})\s+dias?\s+de\s+(?:ausencia|falta|desconto)\b/.exec(t)
    ?? /\b(?:lanc\w*|registr\w*|coloc\w*|bot\w*)\s+(?:uma\s+)?(?:ausencia|falta|desconto)\s+de\s+(\d{1,2})\s+dias?\b/.exec(t);
  const lanDia = /\bdescont\w*\s+(?:o\s+)?dia\s*(\d{1,2})(?:x(\d{1,2}))?\b/.exec(t) ?? /\bdescont\w*\s+(?:o\s+)?(\d{1,2})x(\d{1,2})\b/.exec(t);
  if (ret) { modo = "retirar"; dias = Number(ret[2]); t = t.replace(ret[0], " "); }
  else if (lan) { modo = "lancar"; dias = Number(lan[1]); t = t.replace(lan[0], " "); }
  else if (lanDia) {
    modo = "lancar"; dias = 1;
    motivoAuto = `dia ${lanDia[1].padStart(2, "0")}${lanDia[2] ? "/" + lanDia[2].padStart(2, "0") : ""} pago e não trabalhado`;
    t = t.replace(lanDia[0], " ");
  }
  if (!modo) return null;
  if (!(dias >= 1 && dias <= 31)) return { erro: { texto: "Quantos dias? Ex.: \"descontar 1 dia de todos em janeiro\"." } };
  if (dataCitada && !motivoAuto) motivoAuto = `dia ${dataCitada[1].padStart(2, "0")}/${dataCitada[2].padStart(2, "0")}`;
  t = t.replace(/\b(?:dia\s+)?(\d{1,2})x(\d{1,2})\b/g, " ").replace(new RegExp(`\\bdia\\s+\\d{1,2}\\s+de\\s+(${MES_RE})\\b`, "g"), " ");

  // motivo
  let motivo = "";
  const mm = /\b(?:motivo|porque|pois|referente a|referente ao|ref)\s*:?\s+(.+)$/.exec(t);
  if (mm) { motivo = mm[1].trim(); t = t.slice(0, mm.index); }
  motivo = motivo || motivoAuto;

  // mês (o da planilha onde o desconto sai)
  const mesRe = new RegExp(`\\b(?:em|no mes de|mes de|na planilha de|planilha de|para|pra|no|de)\\s+(${MES_RE})\\b`);
  let mes: number | null = null;
  const mx = mesRe.exec(t);
  if (mx) { mes = MESES.indexOf(mx[1]) + 1; t = t.replace(mx[0], " "); }
  else {
    const so = new RegExp(`\\b(${MES_RE})\\b`).exec(t);
    if (so && (so[1] !== "marco")) { mes = MESES.indexOf(so[1]) + 1; t = t.replace(so[0], " "); }
  }
  if (/\b(proximo mes|mes que vem)\b/.test(t)) { mes = ((hoje.getMonth() + 1) % 12) + 1; t = t.replace(/\b(proximo mes|mes que vem)\b/, " "); }
  if (/\b(este mes|esse mes|mes atual|deste mes)\b/.test(t)) { mes = hoje.getMonth() + 1; t = t.replace(/\b(este mes|esse mes|mes atual|deste mes)\b/, " "); }
  // sem mês: a planilha que abre (mês seguinte)
  if (!mes) mes = ((hoje.getMonth() + 1) % 12) + 1;
  const ano = mes < hoje.getMonth() + 1 - 6 || (mes === 1 && hoje.getMonth() === 11) ? hoje.getFullYear() + 1 : hoje.getFullYear();

  // limpar palavras do comando
  t = t.replace(/\b(de|do|da|no|na|nos|nas)?\s*(vr|vt|vr e vt|vt e vr|vale refeicao|vale transporte|planilha|planilha vr ?vt|caju|beneficio|beneficios)\b/g, " ")
    .replace(/\b(por favor|pfv|pf|julia|ai|la|ja|dia|dias|ausencia|ausencias|desconto|descontos|lote|em lote|em massa)\b/g, " ");

  // exceções
  let excecoes = "";
  const ex = /\b(?:menos|exceto|excluindo|tirando|fora|com excecao d[oae]s?|a nao ser)\s+(.+)$/.exec(t);
  if (ex) { excecoes = ex[1]; t = t.slice(0, ex.index); }

  const ativos = cs.filter((c) => c.status === "ativo");
  const elegiveis = ativos.filter(recebe);
  let alvo: Colab[] = []; const fora: string[] = []; const partes: string[] = [];

  const todos = /\b(todos|todas|todo mundo|geral|pessoal|toda a planilha|a planilha toda|galera)\b/.test(t);
  const empresas = Array.from(new Set(ativos.map((c) => c.empresa).filter(Boolean))) as string[];
  const emp = empresas.find((e) => new RegExp(`\\b${normalizar(e)}\\b`).test(t));
  const setoresCad = Array.from(new Set(ativos.map((c) => c.setor).filter(Boolean))) as string[];
  const setor = setoresCad.map((s) => ({ s, n: normalizar(s) })).filter(({ n }) => n.length >= 3 && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t))
    .sort((a, b) => b.n.length - a.n.length)[0];
  const tipoSetor = !setor && /\b(live|fabrica)\b/.exec(t)?.[1];

  if (todos || emp || setor || tipoSetor) {
    let base = elegiveis;
    if (setor) { base = base.filter((c) => c.setor === setor.s); partes.push(`do setor ${setor.s}`); }
    else {
      if (emp) { base = base.filter((c) => c.empresa === emp); partes.push(`da ${emp}`); }
      if (tipoSetor) { base = base.filter((c) => new RegExp(`\\b${tipoSetor}\\b`).test(normalizar(c.setor))); partes.push(tipoSetor === "live" ? "dos setores Live" : "dos setores Fábrica"); }
    }
    if (!partes.length) partes.push("de todos da planilha");
    alvo = base;
  } else {
    const { achados, erros } = acharLista(t, ativos);
    if (!achados.length) {
      return { erro: { texto: erros.length ? `Não consegui saber de quem: ${erros.join("; ")}.` : "De quem? Diga \"de todos\", um setor (\"da Sudoeste Live\"), uma empresa (\"da Solar\") ou os nomes (\"do Igor, da Lorena e do Davi\").", sugestoes: ["Como lanço descontos em lote na planilha?"] } };
    }
    if (erros.length) fora.push(...erros);
    for (const c of achados) {
      if (!recebe(c)) fora.push(`${nomeBonito(c.nome)} — não recebe VR/VT`);
      else if (!alvo.includes(c)) alvo.push(c);
    }
    partes.push(alvo.length === 1 ? `de ${nomeBonito(alvo[0].nome)}` : `de ${alvo.length} pessoas`);
  }

  if (excecoes) {
    const { achados, erros } = acharLista(excecoes, ativos);
    const ids = new Set(achados.map((c) => c.id));
    alvo = alvo.filter((c) => !ids.has(c.id));
    if (achados.length) partes.push(`menos ${achados.map((c) => nomeBonito(c.nome)).join(", ")}`);
    if (erros.length) fora.push(...erros.map((e) => `exceção: ${e}`));
  }
  return { modo, dias, mes, ano, motivo, alvo, fora, escopo: partes.join(" ") };
}

type LerAusencias = (ids: number[], ano: number, mes: number) => Promise<Map<number, { dias: number; obs: string | null }>>;
const lerAusenciasDb: LerAusencias = async (ids, ano, mes) => {
  const m = new Map<number, { dias: number; obs: string | null }>();
  if (!ids.length) return m;
  const db = (await getDb())!;
  const rows = await db.select().from(ausenciasVRVT).where(and(eq(ausenciasVRVT.ano, ano), eq(ausenciasVRVT.mes, mes), inArray(ausenciasVRVT.colaboradorId, ids)));
  for (const r of rows) m.set(r.colaboradorId, { dias: r.diasAusencia, obs: r.observacao });
  return m;
};

/** Prévia do desconto (um, vários, setor, empresa ou todos). */
export async function comandoDescontoLote(textoOriginal: string, cs: Colab[], ler: LerAusencias = lerAusenciasDb, hoje = new Date()): Promise<RespostaComAcao | null> {
  const p = entenderDesconto(textoOriginal, cs, hoje);
  if (!p) return null;
  if ("erro" in p) return p.erro;
  const nomeMes = `${MESES_BR[p.mes - 1]}/${p.ano}`;
  if (!p.alvo.length) return { texto: `Ninguém para ${p.modo === "lancar" ? "descontar" : "devolver"} ${p.escopo} na planilha de ${nomeMes}.`, linhas: p.fora.length ? [{ rotulo: "Observações", valor: p.fora.join("; ") }] : undefined };
  const atuais = await ler(p.alvo.map((c) => c.id), p.ano, p.mes);
  const marca = p.motivo ? `${p.modo === "lancar" ? "+" : "-"}${p.dias}d ${p.motivo}` : `${p.modo === "lancar" ? "+" : "-"}${p.dias}d pela Júlia`;
  const itens: NonNullable<RespostaComAcao["acao"]>["itens"] = [];
  let semMudar = 0;
  for (const c of p.alvo.slice().sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))) {
    const at = atuais.get(c.id);
    const antes = at?.dias ?? 0;
    const depois = p.modo === "lancar" ? Math.min(31, antes + p.dias) : Math.max(0, antes - p.dias);
    if (depois === antes) { semMudar++; continue; }
    const obsAntes = at?.obs ?? "";
    const obs = depois === 0 ? "" : (obsAntes ? `${obsAntes} | ${marca}` : marca).slice(-500);
    itens.push({
      id: c.id, nome: nomeBonito(c.nome),
      cols: [nomeBonito(c.nome), [c.empresa, c.setor].filter(Boolean).join(" - "), String(antes), String(depois)],
      dados: { ano: p.ano, mes: p.mes, dias: depois, obs },
    });
  }
  const verbo = p.modo === "lancar" ? "Descontar" : "Devolver";
  if (!itens.length) {
    return { texto: p.modo === "retirar" ? `Ninguém ${p.escopo} tem ausência manual para devolver em ${nomeMes}.` : `Nada a mudar ${p.escopo} em ${nomeMes}.` };
  }
  const extras: string[] = [];
  if (semMudar) extras.push(`${semMudar} sem mudança${p.modo === "retirar" ? " (não tinham ausência manual)" : " (já no máximo)"}`);
  return {
    titulo: `${verbo} ${p.dias} dia(s) ${p.escopo} — planilha de ${nomeMes}`,
    texto: `${itens.length} pessoa(s) ${p.modo === "lancar" ? `perdem ${p.dias} dia(s)` : `recebem ${p.dias} dia(s) de volta`} de VR e VT${p.motivo ? ` · motivo: ${p.motivo}` : ""}${extras.length ? ` · ${extras.join(" · ")}` : ""}. Sai primeiro da 2ª quinzena. Nada foi gravado ainda.`,
    acao: {
      tipo: "desconto",
      titulo: `Ausência manual — ${nomeMes}`,
      colunas: ["Colaborador", "Empresa - Setor", "Ausência atual", "Nova ausência"],
      itens,
      foraDoAlcance: p.fora.length ? p.fora : undefined,
    },
  };
}

/** Ponto de entrada no roteador da Júlia. */
export async function tentarPlanilhaVRVT(textoOriginal: string, cs: Colab[]): Promise<RespostaComAcao | RespostaJulia | null> {
  const guia = guiaPlanilhaVRVT(textoOriginal);
  if (guia) return guia;
  return comandoDescontoLote(textoOriginal, cs);
}
