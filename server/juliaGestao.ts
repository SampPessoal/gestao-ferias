// Júlia — gestão de pessoas (novas telas): checklist de desligamento e motivos de saída.
import { acharPorNome, type Colab, nomeBonito, palavrasDoNome, type RespostaJulia } from "./julia";
import { hojeBahia, somarDias } from "./juliaDia";

type R = RespostaJulia;
const norm = (s: string) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9/: ]/g, " ").replace(/\s+/g, " ").trim();
const br = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");

export const PEDE_CHECKLIST = /\bchecklist (de |do )?(desligamento|saida)\b|\bdesligamentos? (pendentes?|em aberto|abertos?)\b|\btarefas (de|do) desligamento\b|\bentrevista de saida\b/;
export const PEDE_MOTIVOS = /\bmotivos? (de |do |dos )?(desligamento|saida|demissao|demissoes|desligamentos)\b|\bpor que (as pessoas )?(estao )?(saindo|sairam|pediram demissao)\b/;

export const PEDE_INDICADOR = /\b(indicadores?|people analytics|rotatividade|turnover|absenteismo|tempo de casa|tempo medio de casa|horas? extras? (por|de cada) setor|custo (medio )?por (colaborador|pessoa|funcionario)|quantas? (admissoes|contratacoes|demissoes|desligamentos))\b/;

export const PEDE_CLIMA = /\b(pesquisa de clima|clima (organizacional|da empresa)|enps)\b/;
export const PEDE_AVALIACAO = /\b(avaliac(ao|oes) de desempenho|avaliacao (do|da|de) [a-z]+|ciclos? de avaliacao|como (foi|esta) (a )?avaliacao)\b/;
export const PEDE_ADMISSAO = /\badmiss(ao|oes) (digital|digitais|em andamento|pendentes?|abertas?)\b|\bconvites? de admissao\b|\bquem (esta|ta) (fazendo|preenchendo) (a )?admissao\b/;

export async function tentarGestao(pergunta: string, cs: Colab[]): Promise<R | null> {
  const t = norm(pergunta);
  if (/\bcomo (faco|fazer|funciona)\b/.test(t)) return null;
  if (PEDE_INDICADOR.test(t)) return indicadores(t);
  if (PEDE_ADMISSAO.test(t)) return admissoes();
  if (PEDE_CLIMA.test(t)) return clima();
  if (PEDE_AVALIACAO.test(t)) return avaliacoes(t, cs);
  if (PEDE_MOTIVOS.test(t)) return motivos();
  if (PEDE_CHECKLIST.test(t)) return checklist(t, cs);
  return null;
}

async function checklist(t: string, cs: Colab[]): Promise<R> {
  const { TAREFAS_DESLIGAMENTO, rotuloMotivo, tarefasAbertas } = await import("../shared/desligamento");
  const pal = palavrasDoNome(t.replace(/\b(checklist|de|do|da|desligamento|desligamentos|saida|pendentes?|em|aberto|abertos?|tarefas|entrevista|mostra|mostre|ver|me|o|a|como|esta|ta)\b/g, " "));
  const inativos = cs.filter((c) => c.status !== "ativo");
  if (pal.length) {
    const a = acharPorNome(pal, inativos);
    if (!a.length) return { texto: `Não encontrei ninguém desligado com "${pal.join(" ")}".` };
    if (a.length > 1) return { texto: `Encontrei ${a.length} pessoas. Qual delas?`, sugestoes: a.slice(0, 6).map((c) => `Checklist de desligamento do ${nomeBonito(c.nome)}`) };
    const c = a[0];
    const { lerDesligamento } = await import("./desligamento");
    const x = await lerDesligamento(c.id);
    if (!x) return { titulo: `Desligamento — ${nomeBonito(c.nome)}`, texto: "O checklist dele ainda não foi aberto. Abra a ficha dele (colaborador inativo) para marcar motivo e tarefas." };
    const abertas = tarefasAbertas(x);
    return {
      titulo: `Desligamento — ${nomeBonito(c.nome)}`,
      texto: `Saiu ${br(x.data)} · ${rotuloMotivo(x.motivo)}${x.obs ? ` · ${x.obs}` : ""}. ${abertas.length ? `Falta ${abertas.length}: ${abertas.map((a) => a.rotulo.toLowerCase()).join("; ")}.` : "Checklist completo ✓"}${x.entrevista?.nota != null ? ` Entrevista de saída: nota ${x.entrevista.nota}.` : ""} Para marcar, abra a ficha dele.`,
      tabela: { colunas: ["Tarefa", "Situação"], linhas: TAREFAS_DESLIGAMENTO.map((tt) => { const v = x.tarefas[tt.chave]; return [tt.rotulo, v?.feito ? "Feito" : v?.naoSeAplica ? "Não se aplica" : "Pendente"]; }) },
    };
  }
  const { checklistsAbertos } = await import("./desligamento");
  const l = await checklistsAbertos();
  if (!l.length) return { titulo: "Checklist de desligamento", texto: "Nenhum desligamento com tarefa aberta nos últimos 60 dias. ✓" };
  return {
    titulo: `Checklist de desligamento — ${l.length} em aberto`,
    texto: "Desligados nos últimos 60 dias com tarefa pendente ou sem motivo. Para ver um: \"checklist de desligamento do Fulano\".",
    tabela: { colunas: ["Nome", "Saiu", "Motivo", "Falta"], linhas: l.map((x) => [nomeBonito(x.nome), br(x.data), x.motivo ? rotuloMotivo(x.motivo) : "—", String(x.abertas.length)]) },
  };
}

async function motivos(): Promise<R> {
  const { lerTodosDesligamentos } = await import("./desligamento");
  const { rotuloMotivo } = await import("../shared/desligamento");
  const desde = somarDias(hojeBahia(), -365);
  const todos = Array.from((await lerTodosDesligamentos()).values()).filter((x) => (x.data ?? "") >= desde);
  if (!todos.length) return { titulo: "Motivos de desligamento", texto: "Ainda não há motivos registrados nos últimos 12 meses. O motivo passou a ser pedido ao inativar (ou na ficha do inativo)." };
  const cont = new Map<string, number>();
  for (const x of todos) cont.set(rotuloMotivo(x.motivo), (cont.get(rotuloMotivo(x.motivo)) ?? 0) + 1);
  const linhas = Array.from(cont.entries()).sort((a, b) => b[1] - a[1]);
  const notas = todos.map((x) => x.entrevista?.nota).filter((n): n is number => n != null);
  return {
    titulo: `Motivos de desligamento — ${todos.length} nos últimos 12 meses`,
    texto: linhas.map(([m, n]) => `${m}: ${n}`).join(" · ") + (notas.length ? `. Nota média na entrevista de saída: ${(notas.reduce((a, b) => a + b, 0) / notas.length).toFixed(1)} (${notas.length} resposta(s)).` : "."),
    tabela: { colunas: ["Motivo", "Pessoas"], linhas: linhas.map(([m, n]) => [m, String(n)]) },
  };
}

const MES_ABREV = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotMes = (m: string) => `${MES_ABREV[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const pct = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

async function indicadores(t: string): Promise<R> {
  const { montarPainel } = await import("./indicadores");
  const { textoMeses } = await import("../shared/indicadores");
  const d = await montarPainel();
  const u = d.meses.at(-1)!;
  const ano = d.meses.reduce((a, m) => ({ adm: a.adm + m.admissoes, desl: a.desl + m.desligamentos, q: a.q + m.quadro }), { adm: 0, desl: 0, q: 0 });
  const medio = ano.q / d.meses.length || 1;
  const turnover = (((ano.adm + ano.desl) / 2) / medio) * 100;
  if (/\btempo (medio )?de casa\b/.test(t)) return {
    titulo: "Tempo de casa", texto: `Média de ${textoMeses(d.tempoCasa.mediaMeses)} entre ${d.tempoCasa.total} ativos.`,
    tabela: { colunas: ["Faixa", "Pessoas"], linhas: d.tempoCasa.faixas.map((f) => [f.faixa, String(f.pessoas)]) },
  };
  if (/\bhoras? extras?\b/.test(t)) {
    const he = d.horasExtras, i = he.meses.length - 2;
    return {
      titulo: `Horas extras por setor — ${rotMes(he.meses[i])}`, texto: "Pelas batidas do Zorya, acima da jornada + 10 min de tolerância.",
      tabela: { colunas: ["Setor", "Pessoas", ...he.meses.map(rotMes)], linhas: he.setores.slice(0, 15).map((s) => [s.setor, String(s.pessoas), ...s.minutos.map((m) => `${Math.round(m / 60)}h`)]) },
    };
  }
  if (/\bcusto\b/.test(t) && d.custo) return { titulo: "Custo de benefícios por pessoa", texto: `${brl(d.custo.porColaborador)} por ativo em ${rotMes(d.custo.mes)} (total ${brl(d.custo.total)} ÷ ${d.custo.ativos} ativos).` };
  const linhas = d.meses.slice().reverse().map((m) => [rotMes(m.mes), String(m.quadro), String(m.admissoes), String(m.desligamentos), pct(m.rotatividade), pct(m.absenteismo)]);
  return {
    titulo: "Indicadores — últimos 12 meses",
    texto: `Rotatividade em 12 meses: ${pct(turnover)} (${ano.adm} admissões, ${ano.desl} desligamentos). Absenteísmo em ${rotMes(u.mes)}: ${pct(u.absenteismo)} (${u.diasAtestado} dia(s) de atestado, ${u.faltas} falta(s)). Ativos hoje: ${u.quadro}. Tempo médio de casa: ${textoMeses(d.tempoCasa.mediaMeses)}.${d.custo ? ` Custo de benefícios por pessoa: ${brl(d.custo.porColaborador)}.` : ""}`,
    tabela: { colunas: ["Mês", "Ativos", "Admissões", "Desligamentos", "Rotatividade", "Absenteísmo"], linhas },
  };
}

async function admissoes(): Promise<R> {
  const { listarAdmissoes } = await import("./admissaoDigital");
  const { STATUS_ADMISSAO, pendenciasAdmissao } = await import("../shared/admissaoDigital");
  const l = (await listarAdmissoes()).filter((a) => a.status !== "cancelado" && a.status !== "concluido");
  if (!l.length) return { titulo: "Admissão digital", texto: "Nenhuma admissão em andamento. Para mandar o link a um novo colaborador: Gestão › Admissão digital › Novo convite." };
  const enviados = l.filter((a) => a.status === "enviado").length;
  return {
    titulo: `Admissão digital — ${l.length} em andamento`,
    texto: enviados ? `${enviados} já enviou tudo e está esperando você conferir e criar o cadastro (Gestão › Admissão digital).` : "Ninguém terminou de preencher ainda.",
    tabela: { colunas: ["Nome", "Situação", "Faltam", "Link vale até"], linhas: l.map((a) => [a.convite.nome, STATUS_ADMISSAO[a.status], String(pendenciasAdmissao(a.dados, a.docs).length), br(a.validoAte)]) },
  };
}

async function clima(): Promise<R> {
  const { lerUltimoClima } = await import("./desempenhoJulia");
  return lerUltimoClima();
}
async function avaliacoes(t: string, cs: Colab[]): Promise<R> {
  const { resumoAvaliacoes } = await import("./desempenhoJulia");
  return resumoAvaliacoes(t, cs);
}
