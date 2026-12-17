// Júlia — conhecimento do sistema (páginas e regras). Textos fixos + dados ao vivo (VT por setor, VR padrão).
import type { RespostaJulia } from "./julia";

export const PAGINAS: { nome: string; caminho: string; secao: string; chaves: RegExp; texto: string }[] = [
  { nome: "Dashboard", caminho: "/", secao: "Principal", chaves: /dashboard|inicio|painel/, texto: "Resumo geral: colaboradores ativos e inativos, férias urgentes (passaram ou estão perto da data limite da CLT), visão por empresa e alertas do mês." },
  { nome: "Colaboradores", caminho: "/colaboradores", secao: "Principal", chaves: /colaboradores?|cadastro|ficha/, texto: "Cadastro de todos os colaboradores (Freire, Joanes, Solar e Sudoeste). Cada ficha tem dados pessoais, documentos, endereço, contrato, dependentes, benefícios (VR, VT, seguro, planos) e o Registro de Empregado. Inativar tira a pessoa das listas, do VR/VT do mês, do plano de saúde e do odontológico." },
  { nome: "Férias", caminho: "/ferias", secao: "Principal", chaves: /^ferias$|controle de ferias|saldo de ferias/, texto: "Controle de férias de cada colaborador: período aquisitivo, vencimento, data limite, saldo e situação (em dia, atenção, crítico). O saldo é recalculado sozinho a cada lançamento." },
  { nome: "Calendário", caminho: "/calendario", secao: "Principal", chaves: /calendario/, texto: "Calendário com férias, eventos e feriados do mês." },
  { nome: "Relação de Férias", caminho: "/relacao-ferias", secao: "Relações", chaves: /relacao de ferias|lancar ferias|registrar ferias/, texto: "Lançamento e histórico de férias por mês (saída, retorno, dias, venda de 10 dias, período de referência). O retorno é o primeiro dia útil depois do fim, sem fins de semana e feriados nacionais, da Bahia e de Salvador. Também guarda o histórico de cancelamentos." },
  { nome: "Relação de Abonos", caminho: "/relacao-abonos", secao: "Relações", chaves: /abonos?/, texto: "Registro de abonos (dias abonados) dos colaboradores por mês." },
  { nome: "Relação de Atestados", caminho: "/relacao-atestados", secao: "Relações", chaves: /atestados?/, texto: "Registro de atestados médicos. Os dias de atestado descontam VR e VT na Planilha VR/VT do mês." },
  { nome: "Relação de Aniversários", caminho: "/relacao-aniversarios", secao: "Relações", chaves: /aniversarios|aniversariantes/, texto: "Aniversariantes do mês em ordem de dia, com idade que completam. No dia do aniversário aparece um aviso no topo do sistema. Ali também ficam os cards de aniversário: envie as fotos do mês (com o nome da pessoa no arquivo) e baixe cada card ou todos de uma vez." },
  { nome: "Relação de Folgas", caminho: "/relacao-folgas", secao: "Relações", chaves: /relacao de folgas|folgas registradas|^folgas?$/, texto: "Duas abas. Folgas registradas: controle de folgas (compensatória, normal ou outros com título, como prêmio ou Novembro Azul), de dia inteiro ou meia folga (ex.: trabalhou de manhã e folgou à tarde, com o horário da folga); é só controle do RH, não desconta VR/VT. Folgas a tirar: listas de quem precisa tirar uma folga (ex.: Novembro Azul) — cria a lista, escolhe as pessoas e vai marcando \"Sim, já tirou\" (a pessoa sai da lista e a folga entra em Folgas registradas)." },
  { nome: "Folgas a tirar", caminho: "/relacao-folgas", secao: "Relações", chaves: /folgas? a tirar|lista de folgas|novembro azul|outubro rosa/, texto: "Aba da Relação de Folgas. Botão \"Nova lista de folgas\": nome da lista (ex.: Novembro Azul), prazo opcional e as pessoas (digita e escolhe várias), cada uma marcada como folga inteira ou meia folga (clica na etiqueta para trocar). Cada lista mostra quem falta e \"4 de 10 já tiraram\". \"Sim, já tirou\" pergunta o dia (e, na meia folga, se foi de manhã ou à tarde e o horário), tira a pessoa da lista e registra a folga em Folgas registradas. O X tira quem entrou por engano; \"Ver quem já tirou\" tem o Desfazer. Pela Júlia: \"registrar nas folgas a tirar do Novembro Azul: Gledson, Ramon e Davi\", \"o Gledson já tirou a folga do Novembro Azul dia 28/11\", \"quem falta tirar folga do Novembro Azul?\"." },
  { nome: "Plano de Saúde", caminho: "/plano-saude", secao: "Saúde & Proteção", chaves: /plano de saude|amil|saude/, texto: "Beneficiários da AMIL (titulares e dependentes) por empresa, com nº do beneficiário, plano, valor, quanto a empresa paga e quanto o colaborador paga. Tem coparticipação, tabela de valores e simulador." },
  { nome: "Plano Odontológico", caminho: "/plano-odontologico", secao: "Saúde & Proteção", chaves: /odonto|odontoprev/, texto: "Beneficiários da OdontoPrev por empresa, com nº, plano (Integral DOC ou Master), valor, empresa paga e colaborador paga." },
  { nome: "Seguro de Vida", caminho: "/seguro-vida", secao: "Saúde & Proteção", chaves: /seguro/, texto: "Quem tem seguro de vida (Zurich), valor por empresa e a divisão entre empresa e colaborador." },
  { nome: "Exames Periódicos", caminho: "/exames-periodicos", secao: "Saúde & Proteção", chaves: /exames?|aso|periodico/, texto: "Controle dos exames periódicos (ASO) e seus vencimentos." },
  { nome: "Planilha VR/VT", caminho: "/planilha-vrvt", secao: "Benefícios", chaves: /planilha|planilha vr|planilha vt/, texto: "Cálculo mensal de VR e VT por quinzena, por setor, para o pedido do Caju (abre no mês seguinte). 1ª quinzena = 10 primeiros dias úteis; 2ª = o resto. Dias a pagar = dias úteis − ausências (férias, atestados, ausências manuais e descontos em lote; sai primeiro da 2ª quinzena). Feriados: nacional para todos, Bahia para quem é da Bahia, Salvador só para quem é de Salvador, interior só para quem é da cidade. Abas: Relação de Pedido (empresa + Live/Fábrica), Relação da Contabilidade (por setor) e Relação Financeira (modelo Relação Caju). Botões: Gerenciar Colaboradores, Descontos em lote, Apagar Planilha e Exportar Excel (modelo do RH com aba RESUMO). Pergunte \"me ensina tudo da planilha VR/VT\" para o passo a passo de cada parte." },
  { nome: "Benefícios", caminho: "/relacao-beneficios", secao: "Benefícios", chaves: /relacao de beneficios|beneficios/, texto: "Relação dos valores de VR, VT, auxílios e forma de recebimento (Caju) de cada colaborador. É daqui que a Planilha VR/VT tira os valores por dia." },
  { nome: "Folha do Mês", caminho: "/folha-mes", secao: "Financeiro", chaves: /folha/, texto: "Fechamento mensal por colaborador (valores e exceções do mês)." },
  { nome: "Movimentação do Mês", caminho: "/movimentacao-mes", secao: "Financeiro", chaves: /movimentacao/, texto: "Inclusões e exclusões por competência: seguro de vida, auxílio notebook, plano de saúde, plano odontológico, vale-transporte, auxílio creche e bônus por indicação. Exporta Excel e PDF." },
  { nome: "Auxílios & Bônus", caminho: "/auxilios-bonus", secao: "Financeiro", chaves: /auxilios?|bonus/, texto: "Painel dos auxílios ativos (notebook, creche) e bônus por indicação." },
  { nome: "Setores", caminho: "/setores", secao: "Gestão", chaves: /setores?/, texto: "Cadastro de setores de cada empresa (ex.: Fábrica SSA, Fábrica FSA, Fábrica PA, Live)." },
  { nome: "Relatórios", caminho: "/relatorio", secao: "Gestão", chaves: /relatorios?/, texto: "Relatórios em Excel: colaboradores, férias, histórico, atestados, abonos e outros." },
  { nome: "Feriados", caminho: "/feriados", secao: "Gestão", chaves: /feriados?/, texto: "Feriados usados nos cálculos (nacionais, da Bahia e de Salvador)." },
  { nome: "Desempenho e clima", caminho: "/desempenho", secao: "Gestão", chaves: /desempenho|avaliac|feedback|clima|enps|satisfacao/, texto: "Avaliação de desempenho em ciclos (autoavaliação pelo link, avaliação do gestor pelo link e feedback registrado pelo RH, com média por competência) e pesquisa de clima anônima com eNPS, perguntas e comentários (por empresa/setor só com 3+ respostas)." },
  { nome: "Admissão digital", caminho: "/admissao-digital", secao: "Gestão", chaves: /admissao digital|convite de admissao|link de admissao|documentos? (do|da) (novo|nova)|novo colaborador/, texto: "O RH gera um link (manda por WhatsApp ou e-mail); o novo colaborador preenche os dados, a conta bancária, os dependentes e envia as fotos dos documentos pelo celular. O RH confere e cria o cadastro com um clique; a ficha de registro sai no modelo da empresa." },
  { nome: "Avisos automáticos", caminho: "/avisos", secao: "Gestão", chaves: /avisos?( automaticos?)?|e-?mails? automaticos?|lembretes? por e-?mail|notifica/, texto: "E-mails que o sistema manda sozinho (cada um liga e desliga): ponto esquecido ontem, férias em 7 dias, exame vencendo, parabéns no aniversário e, para o gestor de cada setor, quem não bateu ponto às 10h. Também fica a chave do serviço de e-mail (Resend), o remetente e os e-mails do RH." },
  { nome: "Indicadores", caminho: "/indicadores", secao: "Gestão", chaves: /indicadores?|rotatividade|turnover|absenteismo|tempo de casa|people analytics/, texto: "Painel mês a mês (12 meses): ativos, admissões, desligamentos, rotatividade, absenteísmo (atestados + faltas do Zorya), horas extras por setor, custo de benefícios por pessoa, tempo de casa e motivos de saída." },
  { nome: "Pendências", caminho: "/pendencias", secao: "Principal", chaves: /pendencias?|pendente/, texto: "Tudo o que precisa de atenção do RH agora, por área (férias vencendo, contrato de experiência vencendo, checklist de desligamento, vigia da jornada, cadastros incompletos, exames, ponto etc.), com link para resolver." },
  { nome: "Cadastros", caminho: "/cadastros", secao: "Gestão", chaves: /cadastros|usuarios/, texto: "Usuários do sistema e permissões (administrador ou usuário)." },
  { nome: "Registros de Ponto (Zorya)", caminho: "/zorya/registros-ponto", secao: "Integrações", chaves: /zorya|registros? de ponto|marcac(ao|oes) de ponto/, texto: "Consulta as marcações de ponto do Zorya por período e empregador: horários de cada dia, horas somadas, marcações fora do raio, lançamentos manuais e desconsideradas. Exporta para Excel. O token e os empregadores ficam em Zorya › Configuração (administradores)." },
  { nome: "Ponto ao vivo (Zorya › aba Hoje)", caminho: "/zorya/registros-ponto", secao: "Integrações", chaves: /ponto ao vivo|ponto de hoje|aba hoje|quem bateu/, texto: "Aba Hoje de Registros de Ponto: quem bateu hoje, quem está trabalhando, em intervalo, já saiu, ainda não bateu, chegou atrasado (tolerância de 5 min), batida faltando e quem está de férias/atestado/folga. Escolhe outro dia no campo Dia. Tem Relatório (PDF/Excel)." },
  { nome: "Jornadas e pontualidade (Zorya)", caminho: "/zorya/registros-ponto", secao: "Integrações", chaves: /jornadas?|pontualidade|atrasos/, texto: "Aba de Registros de Ponto: por colaborador no período, a jornada (horário de entrada, saída e intervalo, igual à escala do Zorya), atrasos, saídas antes/depois, dias incompletos, intervalo longo e batidas repetidas. Dá para alterar a jornada de um ou de vários (fica no Histórico, com desfazer)." },
  { nome: "Folha de ponto (Zorya)", caminho: "/zorya/registros-ponto", secao: "Integrações", chaves: /folha de ponto|espelho|banco de horas|horas extras|saldo de horas/, texto: "Aba de Registros de Ponto igual à tela Ajustes da folha do Zorya: escolhe o colaborador e o período e mostra os totais (saldo, horas trabalhadas, horas extras HE1/HE2/HE3, horas noturnas, faltas, banco de horas) e o dia a dia (jornada, Entrada 1, Saída 1, Entrada 2, Saída 2, horas trabalhadas e observações). Botão \"Ver espelho\" gera PDF para assinar ou Excel. Os números vêm prontos do Zorya. Pela Júlia: \"folha de ponto do Ramon de novembro\"." },
  { nome: "Pontos a corrigir (Zorya)", caminho: "/zorya/registros-ponto", secao: "Integrações", chaves: /pontos? a corrigir|ponto incompleto|esqueceu de bater|nao bateu/, texto: "Aba de Registros de Ponto: escolhe o colaborador e o período (desde 10/2017) e lista os dias em que ele bateu só parte do ponto (sem entrada, sem almoço, sem saída, batida repetida) e os dias de trabalho em que não bateu nenhum ponto (pela escala do Zorya). Folga, férias, feriado e dias abonados não entram; abonos e observações do Zorya aparecem em \"Justificados no Zorya\". Noite de implantação (entrou à noite e saiu de manhã) conta como um turno só. Tem PDF e Excel." },
  { nome: "Folha do Zorya (importação)", caminho: "/zorya/importar-folha", secao: "Integrações", chaves: /folha do zorya|importar folha|abonos do zorya|observacoes do zorya/, texto: "Traz do Zorya os abonos, observações, atestados, feriados e faltas de cada dia, pela API oficial. Atualiza sozinho todo dia (últimos 40 dias); tem botão para atualizar na hora. É o que faz o Pontos a corrigir não acusar dia já resolvido no Zorya." },
];

export type ColabRegra = { status: string; cargo: string | null; setor: string | null; empresa: string | null; valorVR: string | null; valorVT: string | null };
const n = (v: string | null) => (v == null || v === "" ? null : Number(v));
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Tipo de VR de uma pessoa: estagiário, mensal fixo ou CLT (diário). */
export function tipoVR(c: { cargo: string | null; valorVR: string | null }): "estagiario" | "mensal" | "clt" | "sem" {
  const v = n(c.valorVR);
  if (!v) return "sem";
  if (v > 100) return "mensal";
  if (/estagi/i.test(c.cargo || "") || Math.abs(v - 26.59) < 0.005) return "estagiario";
  return "clt";
}

/** Valor mais comum entre os números. */
export function moda(valores: number[]): number | null {
  const m = new Map<number, number>();
  for (const v of valores) m.set(v, (m.get(v) ?? 0) + 1);
  let melhor: number | null = null, q = 0;
  m.forEach((c, v) => { if (c > q) { melhor = v; q = c; } });
  return melhor;
}

export function regrasVR(cs: ColabRegra[]): RespostaJulia {
  const at = cs.filter((c) => c.status === "ativo");
  const clt = at.filter((c) => tipoVR(c) === "clt").map((c) => n(c.valorVR)!);
  const est = at.filter((c) => tipoVR(c) === "estagiario");
  const mens = at.filter((c) => tipoVR(c) === "mensal");
  const sem = at.filter((c) => tipoVR(c) === "sem");
  const padrao = moda(clt);
  return {
    titulo: "Regras do VR (vale-refeição)",
    texto: "Como o VR funciona no sistema:",
    linhas: [
      { rotulo: "CLT", valor: `${padrao != null ? reais(padrao) : "—"} por dia útil (${clt.length} pessoas)` },
      { rotulo: "Estagiário", valor: `${est.length ? reais(n(est[0].valorVR)!) : "R$ 26,59"} por dia (${est.length} pessoa(s))` },
      { rotulo: "Valor mensal fixo", valor: mens.length ? mens.map((c) => `${reais(n(c.valorVR)!)}`).join(", ") + ` — ${mens.length} pessoa(s), valor do mês, não por dia` : "nenhum" },
      { rotulo: "Sem VR", valor: `${sem.length} pessoa(s) ativa(s)` },
      { rotulo: "Cálculo no mês", valor: "dias úteis − ausências (férias, atestados e descontos manuais) × valor por dia, por quinzena" },
      { rotulo: "\"VR de todos\"", valor: "quer dizer os CLT; estagiários e valores mensais fixos ficam de fora" },
    ],
  };
}

export function regrasVT(cs: ColabRegra[]): RespostaJulia {
  const at = cs.filter((c) => c.status === "ativo");
  const porSetor = new Map<string, number[]>();
  const fixos: number[] = [];
  let sem = 0;
  for (const c of at) {
    const v = n(c.valorVT);
    if (!v) { sem++; continue; }
    if (v >= 100) { fixos.push(v); continue; }
    const k = `${c.setor ?? "Sem setor"} (${c.empresa ?? ""})`;
    porSetor.set(k, [...(porSetor.get(k) ?? []), v]);
  }
  const linhas = Array.from(porSetor.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([setor, vs]: [string, number[]]) => {
    const cont = new Map<number, number>(); vs.forEach((v: number) => cont.set(v, (cont.get(v) ?? 0) + 1));
    return [setor, Array.from(cont.entries()).sort((a, b) => b[1] - a[1]).map(([v, q]) => `${reais(v)} (${q})`).join(" · ")];
  });
  return {
    titulo: "Regras do VT (vale-transporte)",
    texto: `O VT é por dia e muda conforme o local/deslocamento de cada pessoa (Salvador tem um valor, o interior tem outros). ${fixos.length} pessoa(s) têm valor fixo mensal (R$ 400 ou R$ 1.000, auxílio veículo) e ${sem} não recebem VT. Valores por setor hoje:`,
    tabela: { colunas: ["Setor", "Valor por dia (quantidade)"], linhas },
  };
}

export const REGRAS_TEXTO: { chaves: RegExp; titulo: string; linhas: [string, string][] }[] = [
  { chaves: /ferias|periodo|vencimento|data limite|antecip/, titulo: "Regras de férias", linhas: [
    ["Período aquisitivo", "12 meses a partir da admissão; ao completar, ganha 30 dias de direito."],
    ["Vencimento", "último dia do período aquisitivo."],
    ["Data limite", "vencimento + 11 meses: até quando a pessoa precisa sair de férias."],
    ["Saída antecipada", "pode sair até 1 mês antes do vencimento, perdendo 1 dia (venda de 10 ou fracionada) ou 2 dias (30 corridos)."],
    ["Venda", "até 10 dias vendidos (\"VENDA 10\"); \"VENDA 100%\" é vender o período sem gozar."],
    ["Retorno", "primeiro dia útil depois do fim, sem fim de semana e feriados nacionais, da Bahia e de Salvador."],
    ["Saldo", "recalculado sozinho a cada lançamento; o período nunca volta para trás."],
  ] },
  { chaves: /plano de saude|amil|subsidio|saude/, titulo: "Regras do plano de saúde (AMIL)", linhas: [
    ["Subsídio", "a empresa paga 70% do Prata QC do titular, da mesma empresa e faixa etária, limitado ao valor do plano."],
    ["Dependente", "sem subsídio: o colaborador paga o valor inteiro."],
    ["Faixa etária", "muda sozinha no dia do aniversário do beneficiário."],
    ["Desempenho e clima", "\"avaliações de desempenho\", \"pesquisa de clima\", \"eNPS\", \"avaliação do Fulano\"; para criar: Gestão › Desempenho e clima (só administradores)"],
  ["Admissão digital", "\"admissões em andamento\"; para criar o link: Gestão › Admissão digital › Novo convite (só administradores)"],
  ["Avisos automáticos", "na tela Gestão › Avisos automáticos (só administradores): liga cada aviso por e-mail, cadastra o gestor de cada setor, vê a prévia do dia e o histórico"],
  ["Indicadores", "\"indicadores\", \"rotatividade\", \"absenteísmo\", \"tempo de casa\", \"horas extras por setor\", \"custo por colaborador\""],
  ["Desligamento", "inativar o colaborador tira ele e os dependentes do plano."],
  ] },
  { chaves: /odonto|odontoprev/, titulo: "Regras do odontológico (OdontoPrev)", linhas: [
    ["Planos", "Integral DOC R$ 13,90 e Master R$ 99,90 por pessoa."],
    ["Titular", "a empresa paga R$ 6,95 (50% do Integral DOC); o colaborador paga o resto."],
    ["Dependente", "sem subsídio."],
  ] },
  { chaves: /seguro/, titulo: "Regras do seguro de vida (Zurich)", linhas: [
    ["Valor", "definido por empresa (Freire, Joanes, Solar e Sudoeste)."],
    ["Divisão", "a empresa paga 50% (arredondado para baixo no centavo) e o colaborador o restante."],
  ] },
  { chaves: /ativos?|desligad|inativ|demiti|demissao/, titulo: "Ativos e desligados", linhas: [
    ["Ativo", "está trabalhando: entra no VR/VT do mês, nos planos, no seguro, nas listas (aniversários, férias, folgas) e nas alterações em massa."],
    ["Desligado (inativo)", "saiu da empresa: sai sozinho do VR/VT do mês, do plano de saúde e do odontológico; não aparece nas listas nem nas alterações."],
    ["Histórico", "nada é apagado: a ficha, as férias, os atestados e os planos antigos continuam guardados."],
    ["Reativar", "se a pessoa voltar, basta reativar o cadastro."],
    ["Na conferência", "aviso quando um desligado ainda está marcado no seguro, no plano de saúde ou no odontológico."],
  ] },
  { chaves: /folga/, titulo: "Regras das folgas", linhas: [
    ["Tipos", "compensatória, normal ou outros (com título, ex.: prêmio)."],
    ["VR/VT", "folga não desconta VR/VT; só atestado e ausências manuais descontam."],
  ] },
];

/** Tudo o que a Júlia sabe fazer, com exemplos (também vai para a IA explicar "como faço…"). */
export const MANUAL_JULIA: [string, string][] = [
  ["Consultar um colaborador", "\"dados do Igor Santos\", \"quando a Lorena foi admitida?\", \"cargo do Thiago\", \"CPF do Igor\", \"contato da Ana\", \"plano do Wellington\", \"benefícios da Ana Carolina\", \"férias do Thiago Teles\", \"folgas do Igor\""],
  ["Listas e perguntas do dia", "\"aniversariantes de dezembro\", \"quem faz aniversário hoje/amanhã/esta semana\", \"quem está de férias hoje\", \"quem sai/volta de férias esta semana\", \"quem está de atestado hoje\", \"folgas de hoje\", \"quantos colaboradores temos\""],
  ["Perguntas combinadas e comparações", "\"quem da Sudoeste está de férias em janeiro\", \"colaboradores da Solar sem plano de saúde\", \"comparar outubro com novembro\""],
  ["Totais e custos", "\"quanto gastamos de plano de saúde\", \"total de VR do mês\", \"custo do seguro\""],
  ["Alterar cadastro", "\"alterar o cargo do Igor Santos para Analista\", \"mudar o celular da Lorena para 71 99999-0000\", \"alterar o setor do Fulano para Fábrica SSA\", \"inativar o Fulano dia 10/12\", \"reativar o Fulano\""],
  ["Férias", "\"lançar férias do Igor Santos dia 05/01, 30 dias\", \"cancelar as férias do Igor\"; 📎 mande o Word/Excel de férias que eu confiro e lanço"],
  ["Auxílio creche / babá", "\"qual o piso da creche\", \"alterar o piso da creche para 1.950,00\" (recalcula os valores pela idade), \"lançar auxílio babá do Igor Santos para o filho Pedro Silva, nascido em 10/05/2026\""],
  ["Planejamento de férias", "\"planejar férias do Igor Santos dia 05/01/2027, 20 dias, planejamento 1\", \"planejamento 2 do Igor de 01/07 a 15/07 com venda\", \"planejamento do Igor\", \"limpar planejamento 3 do Igor\" (calcula fim e retorno igual à Relação de Férias)"],
  ["Atestados, abonos e exames", "\"lançar atestado do Igor Santos dia 10/12, 2 dias\", \"lançar abono do Igor Santos dia 15/12\", \"registrar exame periódico do Igor dia 03/12\""],
  ["VR/VT e descontos", "\"alterar VR de todos para 42,50\", \"alterar VR da Sudoeste para 42,50\", \"alterar VT do Igor para 11,80\", \"alterar VT de quem recebe 11,80 para 12,00\", \"descontar 5 dias do Igor em dezembro\""],
  ["Descontos em lote (Planilha VR/VT)", "\"descontar 1 dia de todos em janeiro\", \"descontar o dia 31/12 de todos em janeiro\", \"descontar 1 dia da Sudoeste Live em janeiro\", \"descontar 1 dia de todos da Solar\", \"descontar 1 dia de todos menos Igor e Lorena\", \"descontar 2 dias do Igor, da Lorena e do Davi\", \"retirar o desconto de 1 dia de todos em janeiro\""],
  ["Como funciona a Planilha VR/VT", "\"me ensina tudo da planilha VR/VT\", \"o que é a relação de pedido\", \"como lanço descontos em lote\", \"o que é o desc. VR\", \"como funcionam os feriados na planilha\", \"o que significam as cores da planilha\", \"como exportar o Excel da planilha\", \"pra que serve o gerenciar colaboradores\""],
  ["Plano de saúde e odontológico", "\"incluir o Igor Santos no plano de saúde Prata QC, número 123456789\", \"tirar o Igor do plano\", \"trocar o plano do Igor para Ouro\", \"incluir o Igor Santos no odonto Master, número 657852900\""],
  ["Seguro de vida", "\"incluir a Lorena no seguro\", \"tirar o Fulano do seguro\", \"alterar o valor do seguro da Sudoeste para 6,50\""],
  ["Movimentação, auxílios e bônus", "\"movimentação de dezembro\", \"auxílios ativos\", \"bônus de indicação pendentes\", \"lançar auxílio creche do Igor Santos para o filho Pedro Silva, nascido em 10/05/2024, valor 300\", \"lançar bônus de indicação: Igor Santos indicou a Lorena Lindsey, admitida em 10/09/2026\""],
  ["Folgas registradas", "\"registrar folga compensatória do Igor dia 05/12\", \"registrar meia folga do Igor dia 05/12 à tarde das 13h às 18h\", \"mudar a folga do Igor de 05/12 para 06/12\", \"excluir a folga do Igor de 05/12\""],
  ["Folgas a tirar (listas)", "\"registrar nas folgas a tirar do Novembro Azul: Gledson, Ramon e Davi\" (cria a lista se não existir; diga \"meia folga\" para marcar como meia), \"o Gledson já tirou a folga do Novembro Azul dia 28/11\", \"tirar o Davi da lista Novembro Azul\", \"quem falta tirar folga do Novembro Azul?\", \"folgas a tirar\""],
  ["Dependentes, setores, feriados e usuários", "\"cadastrar dependente Pedro Silva, filho do Igor Santos, nascido em 10/05/2020\", \"setores da Sudoeste\", \"criar setor Live na Solar\", \"cadastrar feriado municipal dia 08/12 Nossa Senhora da Conceição\", \"usuários do sistema\", \"tornar a Mariana administradora\""],
  ["Ponto ao vivo (Zorya)", "\"resumo do ponto de hoje\", \"quem chegou atrasado hoje\", \"quem ainda não bateu ponto\", \"quem está trabalhando agora\", \"quem está em intervalo\", \"quem já saiu\", \"batida faltando hoje\", \"ponto do Ramon ontem\", \"quem bateu ponto em 05/12\""],
  ["Pontualidade e jornada", "\"atrasos do Ramon em novembro\", \"quem mais atrasou em novembro\", \"jornada do Marcos Mota\", \"alterar a jornada do Marcos para 08:30 às 17:30 com intervalo de 1h\""],
  ["Pontos a corrigir", "\"pontos a corrigir do Davi em novembro\", \"pontos a corrigir do Marcos em 2024\", \"pontos a corrigir do Davi de 01/11 a 15/11\" (inclui dias sem nenhuma batida)"],
  ["Folha de ponto (Zorya)", "\"folha de ponto do Ramon de novembro\", \"banco de horas do Ramon\", \"horas extras do Gledson mês passado\" — mesmos números do Zorya"],
  ["Folha do Zorya", "\"atualizar a folha do Zorya\" (abonos, observações, faltas dos últimos 40 dias), \"folha do Zorya\" (quando foi a última atualização)"],
  ["Pendências", "\"pendências\", \"o que está pendente?\""],
  ["Desligamento", "\"desligar Fulano por pedido de demissão\" (motivos: pedido, sem justa causa, justa causa, fim da experiência, acordo, fim do estágio), \"checklist de desligamento\", \"checklist de desligamento do Fulano\", \"motivos de desligamento\""],
  ["Vigia da jornada", "\"vigia da jornada\", \"riscos trabalhistas\", \"quem ficou sem almoço?\", \"vigia da jornada do Fulano\" (últimos 30 dias: hora extra acima de 2h, descanso menor que 11h, almoço menor que 50 min, banco de horas acima de 40h)"],
  ["Contrato de experiência", "\"quem está em experiência?\", \"contratos de experiência vencendo\" (avisa 15 dias antes dos 45 e dos 90 dias)"],
  ["Planilha VR/VT", "\"planilha de dezembro\", \"planilha VR/VT da Sudoeste em dezembro\", \"quanto o Igor recebe de VR em dezembro\", \"planilha do Igor Santos\" — mesmos números da tela"],
  ["Custos", "\"custos de dezembro\", \"quanto custa cada empresa\", \"custos do mês passado\" — VR, VT, planos, seguro, auxílios e bônus por empresa"],
  ["Folha do Mês", "\"folha do mês de novembro\", \"descontos da folha de novembro\", \"desconto do Igor na folha de novembro\""],
  ["Calendário", "\"eventos de dezembro\", \"calendário de hoje\", \"agenda desta semana\""],
  ["Relatórios (baixo o Excel na hora)", "\"relatório de colaboradores ativos\", \"relatório dos desligados\", \"relatório dos ativos da Sudoeste\", \"relatório de aniversariantes de dezembro\", \"relatório de férias de janeiro\", \"relatório de saldo de férias\", \"relatório de VR e VT\", \"relatório do seguro\", \"relatório do plano de saúde\", \"relatório do odontológico\", \"relatório de folgas de dezembro\""],
  ["Ficha do colaborador", "\"ficha do João Vitor\" (PDF), \"ficha do João Vitor em Word\" ou \"em Excel\""],
  ["Cards de aniversário", "\"card de aniversário da Silvia\", \"cards de hoje\", \"cards de amanhã\", \"cards dos aniversariantes de dezembro\" (fotos em Relações → Aniversários)"],
  ["Faturas em PDF", "📎 AMIL (técnica ou completa), OdontoPrev e Zurich: confiro com o sistema e aponto as diferenças (sem alterar nada)"],
  ["Regras e páginas", "\"regras do VR\", \"regras do VT\", \"regras de férias\", \"regras do plano de saúde\", \"regras do seguro\", \"o que tem no sistema\", \"como funciona a Planilha VR/VT\""],
  ["Conferência e histórico", "\"confere o sistema\" (aponto o que estiver fora de ordem), \"histórico de alterações\", \"últimas alterações\""],
  ["Perguntar à IA", "\"como faço…?\", \"onde fica…?\", \"passo a passo…\" vão para a IA (Gemini); \"Gemini, …\" ou \"IA: …\" manda qualquer pergunta direto para ela"],
];

export function textoAjuda(): RespostaJulia {
  return {
    titulo: "Tudo o que eu sei fazer",
    texto: "Pergunte ou mande um comando do seu jeito — toda alteração passa por uma prévia e só é gravada quando você clicar em Confirmar.",
    linhas: MANUAL_JULIA.map(([rotulo, valor]) => ({ rotulo, valor })),
  };
}

export function respostaPaginas(t: string): RespostaJulia | null {
  if (/\b(o que tem|quais (as )?paginas|quais (as )?abas|como (e|funciona) o sistema|mapa do sistema|me (mostra|explica) o sistema)\b/.test(t)) {
    return { titulo: "Mapa do sistema", texto: "Páginas do menu, por seção:", tabela: { colunas: ["Seção", "Página", "Para que serve"], linhas: PAGINAS.map((p) => [p.secao, p.nome, p.texto]) } };
  }
  if (/\b(como funciona|o que e|o que faz|para que serve|explica|explique)\b/.test(t)) {
    const p = PAGINAS.find((x) => x.chaves.test(t));
    if (p) return { titulo: p.nome, texto: p.texto, linhas: [{ rotulo: "Onde fica", valor: `menu ${p.secao} › ${p.nome}` }] };
  }
  return null;
}

export function respostaRegras(t: string, cs: ColabRegra[]): RespostaJulia | null {
  if (/\bdiferenca\b.*\b(ativo|desligad|inativ)|\b(o que e|o que significa)\b.*\b(desligad|inativ)/.test(t)) {
    const r = REGRAS_TEXTO.find((x) => x.titulo === "Ativos e desligados")!;
    return { titulo: r.titulo, texto: "", linhas: r.linhas.map(([rotulo, valor]) => ({ rotulo, valor })) };
  }
  if (!/\b(regras?|como e calculad|como calcula|como funciona)\b/.test(t)) return null;
  // "como funciona a planilha / a página / a aba X" é sobre a página, não a regra
  if (!/\bregras?\b/.test(t) && /\b(planilha|pagina|aba|tela|relacao|movimentacao|folha)\b/.test(t)) return null;
  if (/\bvt\b|vale transporte/.test(t)) return regrasVT(cs);
  if (/\bvr\b|vale refeicao/.test(t)) return regrasVR(cs);
  const r = REGRAS_TEXTO.find((x) => x.chaves.test(t));
  return r ? { titulo: r.titulo, texto: "", linhas: r.linhas.map(([rotulo, valor]) => ({ rotulo, valor })) } : null;
}
