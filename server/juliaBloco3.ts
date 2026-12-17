// Júlia — Bloco 3: Movimentação do Mês (consultar e registrar), auxílios (notebook, creche, veículo) e bônus por indicação.
import {
  createMovimentacaoAuxilioCreche, createMovimentacaoAuxilioNotebook, createMovimentacaoBonusIndicacao, createMovimentacaoSeguroVida,
  createMovimentacaoValeTransporte, getAuxilioCrecheAtivos, getAuxilioNotebookAtivos, getMovimentacaoAuxilioCreche, getMovimentacaoAuxilioNotebook,
  getMovimentacaoBonusIndicacao, getMovimentacaoPlanoSaude, getMovimentacaoSeguroVida, getMovimentacaoValeTransporte, updateMovimentacaoBonusIndicacao,
} from "./db";
import { acharPorNome, type Colab, mesNaPergunta, nomeBonito, normalizar, palavrasDoNome, type RespostaJulia } from "./julia";
import type { AcaoJulia } from "./juliaComandos";
import { datasDoTexto } from "./juliaBloco1";
import { MARCA_BABA, calcularValorCreche, modalidadeCreche, valoresCreche } from "../shared/const";

type R3 = RespostaJulia & { acao?: AcaoJulia };
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const reais = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const iso = (d: unknown): string | null => { if (!d) return null; if (d instanceof Date) return d.toISOString().slice(0, 10); const s = String(d); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; };
const br = (d: unknown) => { const s = iso(d); return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—"; };
const hoje = () => new Date().toISOString().slice(0, 10);
const nomeL = (n: string | null | undefined) => nomeBonito(String(n ?? "").replace(/\d+/g, " ").replace(/\s+/g, " ").trim());
const querArquivo = (t: string) => /\b(relatorio|baix\w*|excel|planilha)\b/.test(t);
function competencia(t: string) { const h = new Date(); const m = mesNaPergunta(t) ?? h.getMonth() + 1; const a = Number(/\b(20\d{2})\b/.exec(t)?.[1] ?? (m < h.getMonth() + 1 - 6 ? h.getFullYear() + 1 : h.getFullYear())); return { mes: m, ano: a }; }
function pessoa(palavras: string[], cs: Colab[]): { c?: Colab; erro?: R3 } {
  const a = acharPorNome(palavras, cs.filter((c) => c.status === "ativo"));
  if (!palavras.length || !a.length) return { erro: { texto: palavras.length ? `Não encontrei colaborador ativo com "${palavras.join(" ")}".` : "De quem? Diga o nome." } };
  if (a.length > 1) return { erro: { texto: `Encontrei ${a.length}: ${a.slice(0, 6).map((c) => nomeBonito(c.nome)).join(", ")}. Use o nome completo.` } };
  return { c: a[0] };
}
const limpar = (t: string, res: RegExp[]) => { let s = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ").replace(/\b\d+([.,]\d+)?\b/g, " "); for (const r of res) s = s.replace(r, " "); return palavrasDoNome(s); };
const VALOR = (t: string) => { const m = /\b(?:de|valor|r)\s*(\d+(?:[.,]\d{1,2})?)\b/.exec(t) ?? /\b(\d{2,4}(?:[.,]\d{2})?)\s*(?:reais)?\s*$/.exec(t); return m ? Number(m[1].replace(",", ".")) : null; };

// ── Consulta da Movimentação do Mês ──
async function consultaMovimentacao(t: string): Promise<R3 | null> {
  if (!/\bmovimenta\w*\b/.test(t) || /\b(registr|lanc|inclu|exclu|coloc|tir)\w*\b/.test(t)) return null;
  if (/\b(como funciona|o que e|para que serve|explica\w*)\b/.test(t)) return null; // explicação da página
  const { mes, ano } = competencia(t);
  const f = { mes, ano };
  const [seg, nb, ps, od, vt, cr, bo] = await Promise.all([
    getMovimentacaoSeguroVida(f), getMovimentacaoAuxilioNotebook(f), getMovimentacaoPlanoSaude({ ...f, ramo: "saude" }), getMovimentacaoPlanoSaude({ ...f, ramo: "odonto" }),
    getMovimentacaoValeTransporte(f), getMovimentacaoAuxilioCreche(f), getMovimentacaoBonusIndicacao(f),
  ]);
  const linhas: string[][] = [];
  const add = (aba: string, l: any[], extra: (r: any) => string = () => "") => l.forEach((r) => linhas.push([aba, nomeL(r.nomeColaborador ?? r.nomeIndicador), String(r.empresa ?? ""), r.tipo === "incluir" ? "Inclusão" : r.tipo === "excluir" ? "Exclusão" : String(r.status ?? ""), extra(r)]));
  add("Seguro de vida", seg, (r) => br(r.data));
  add("Auxílio notebook", nb, (r) => reais(Number(r.valor)));
  add("Plano de saúde", ps, (r) => `${r.categoria === "dependente" ? `dep. ${nomeL(r.nomeDependente)} · ` : ""}${reais(Number(r.valor))}`);
  add("Plano odontológico", od, (r) => `${String(r.tipoPlano ?? "").replace(/^ODONTO /, "")} · ${reais(Number(r.valor))}`);
  add("Vale-transporte", vt);
  add("Auxílio creche/babá", cr, (r) => `${modalidadeCreche(r.observacao) === "baba" ? "Babá · " : ""}${nomeL(r.nomeFilho)} · ${reais(Number(r.valor))}`);
  add("Bônus por indicação", bo, (r) => `indicou ${nomeL(r.nomeIndicado)} · ${reais(Number(r.valorBonus))}`);
  const cont = [["Seguro", seg.length], ["Notebook", nb.length], ["Plano de saúde", ps.length], ["Odonto", od.length], ["VT", vt.length], ["Creche", cr.length], ["Bônus", bo.length]].filter(([, n]) => n).map(([a, n]) => `${a}: ${n}`).join(" · ");
  const r: R3 = {
    titulo: `Movimentação de ${MESES[mes - 1]}/${ano}`, texto: linhas.length ? `${linhas.length} registro(s) — ${cont}` : "Nenhum registro nessa competência.",
    tabela: linhas.length ? { colunas: ["Aba", "Colaborador", "Empresa", "Tipo", "Detalhe"], linhas } : undefined,
  };
  if (querArquivo(t)) r.planilha = { arquivo: `Movimentacao_${MESES[mes - 1]}_${ano}_${hoje()}.xlsx`, titulo: `Movimentação de ${MESES[mes - 1]}/${ano}`, colunas: ["Aba", "Colaborador", "Empresa", "Tipo", "Detalhe"], linhas };
  return r;
}

// ── Auxílios e bônus (consulta) ──
async function consultaAuxilios(t: string, cs: Colab[]): Promise<R3 | null> {
  if (/\b(registr|lanc|inclu|exclu|coloc|tir|marc|pag(ar|o|ou)?)\w*\b/.test(t.replace(/\bpagos?\b/, ""))) return null;
  if (/\bbonus\b|\bindicac\w*\b/.test(t)) {
    const l = await getMovimentacaoBonusIndicacao({});
    const st = /\bpendentes?\b/.test(t) ? "pendente" : /\bpagos?\b/.test(t) ? "pago" : null;
    const f = l.filter((x: any) => !st || x.status === st).sort((a: any, b: any) => String(iso(a.dataPagamentoPrevisto)).localeCompare(String(iso(b.dataPagamentoPrevisto))));
    const linhas = f.map((x: any) => [nomeL(x.nomeIndicador), nomeL(x.nomeIndicado), String(x.empresa), br(x.dataAdmissaoIndicado), br(x.dataPagamentoPrevisto), br(x.dataPagamentoEfetivo), reais(Number(x.valorBonus)), x.status === "pago" ? "Pago" : x.status === "cancelado" ? "Cancelado" : "Pendente"]);
    const r: R3 = { titulo: `Bônus por indicação${st ? ` (${st}s)` : ""}`, texto: `${f.length} bônus · total ${reais(f.reduce((s: number, x: any) => s + Number(x.valorBonus ?? 0), 0))}`, tabela: linhas.length ? { colunas: ["Indicador", "Indicado", "Empresa", "Admissão", "Pgto. previsto", "Pgto. efetivo", "Valor", "Status"], linhas } : undefined };
    if (querArquivo(t)) r.planilha = { arquivo: `Bonus_indicacao_${hoje()}.xlsx`, titulo: "Bônus por indicação", colunas: ["Indicador", "Indicado", "Empresa", "Admissão", "Pgto. previsto", "Pgto. efetivo", "Valor", "Status"], linhas };
    return r;
  }
  if (!/\bauxilios?\b/.test(t)) return null;
  if (/\b(como funciona|o que e|para que serve|explica\w*)\b/.test(t)) return null;
  // "auxílio do Igor" é sobre a pessoa (benefícios dela), não a lista geral
  const pal = palavrasDoNome(t.replace(/\b(auxilios?|notebook|creche|veiculo|ativos?|relatorio|baix\w*|excel|planilha|lista|quem|tem|recebe|recebem)\b/g, " "));
  if (pal.length && acharPorNome(pal, cs).length) return null;
  const linhas: string[][] = [];
  if (!/\bcreche|veiculo\b/.test(t)) for (const x of (await getAuxilioNotebookAtivos({})) as any[]) linhas.push(["Notebook", nomeL(x.nomeColaborador), String(x.empresa), br(x.dataInicio), reais(Number(x.valor))]);
  if (!/\bnotebook|veiculo\b/.test(t)) for (const x of (await getAuxilioCrecheAtivos({})) as any[]) linhas.push(["Creche", `${nomeL(x.nomeColaborador)} (filho: ${nomeL(x.nomeFilho)})`, String(x.empresa), br(x.dataNascimentoFilho), reais(Number(x.valorAtual ?? x.valor))]);
  if (!/\bnotebook|creche\b/.test(t)) for (const c of cs) if (c.status === "ativo" && Number(c.auxilioVeiculo ?? 0) > 0) linhas.push(["Veículo", nomeBonito(c.nome), c.empresa ?? "", "", reais(Number(c.auxilioVeiculo))]);
  const r: R3 = { titulo: "Auxílios ativos", texto: `${linhas.length} auxílio(s) ativo(s).`, tabela: linhas.length ? { colunas: ["Auxílio", "Colaborador", "Empresa", "Data", "Valor"], linhas } : undefined };
  if (querArquivo(t)) r.planilha = { arquivo: `Auxilios_${hoje()}.xlsx`, titulo: "Auxílios ativos", colunas: ["Auxílio", "Colaborador", "Empresa", "Data", "Valor"], linhas };
  return r;
}

// ── Registrar na Movimentação do Mês (com prévia) ──
async function registrar(t: string, cs: Colab[]): Promise<R3 | null> {
  const { mes, ano } = competencia(t);
  const comp = `${MESES[mes - 1]}/${ano}`;
  // Bônus: "lançar bônus de indicação: Igor indicou a Lorena, admitida em 10/09/2026"
  if (/\bbonus\b|\bindicou\b/.test(t) && /\b(lanc|registr|cadastr|inclu)\w*\b|\bindicou\b/.test(t)) {
    const m = /\b(?:bonus(?: de indicacao)?[: ]+)?(.+?)\s+indicou\s+(?:o|a)?\s*(.+?)(?:,|\s+admitid[oa]|\s+em\s+\d|$)/.exec(t.replace(/^.*?\b(lanc\w*|registr\w*|cadastr\w*|inclu\w*)\s+(o\s+)?/, ""));
    if (!m) return { texto: "Diga assim: \"lançar bônus de indicação: Igor Santos indicou a Lorena Lindsey, admitida em 10/09/2026\"." };
    const ind = pessoa(palavrasDoNome(m[1].replace(/\b(bonus|de|indicacao)\b/g, " ")), cs); if (ind.erro) return ind.erro;
    const indicado = acharPorNome(palavrasDoNome(m[2]), cs);
    const nomeIndicado = indicado.length === 1 ? indicado[0].nome : m[2].toUpperCase();
    const adm = datasDoTexto(t)[0] ?? (indicado.length === 1 ? iso(indicado[0].admissao) : null);
    if (!adm) return { texto: "Qual a data de admissão do indicado?" };
    const valor = VALOR(t.replace(/\d{1,2}\/\d{1,2}\/\d{4}/g, " ")) ?? 1000;
    const c = ind.c!;
    return {
      titulo: `Bônus por indicação de ${nomeBonito(c.nome)}`, texto: `Pagamento previsto 3 meses após a admissão. Competência ${comp}. Nada foi gravado ainda.`,
      acao: { tipo: "movBonus" as any, titulo: "Novo bônus", colunas: ["Indicador", "Indicado", "Admissão", "Valor"], itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), nomeBonito(nomeIndicado), br(adm), reais(valor)], dados: { nomeIndicador: c.nome, empresa: c.empresa ?? "", indicadoId: indicado.length === 1 ? indicado[0].id : null, nomeIndicado, adm, valor, mes, ano } }] },
    };
  }
  // Marcar bônus como pago
  if (/\bbonus\b/.test(t) && /\b(pago|paga|pagar|pagou|quitad\w*)\b/.test(t)) {
    const l = (await getMovimentacaoBonusIndicacao({})) as any[];
    const pal = limpar(t, [/\b(marcar|marca|marque|bonus|de|do|da|indicacao|como|pago|paga|pagar|pagou|quitado)\b/g]);
    const alvo = l.filter((x) => x.status === "pendente" && acharPorNome(pal, [{ nome: x.nomeIndicador, status: "ativo" }, { nome: x.nomeIndicado, status: "ativo" }]).length);
    if (!alvo.length) return { texto: `Não achei bônus pendente de "${pal.join(" ")}".` };
    if (alvo.length > 1) return { texto: `Achei ${alvo.length} bônus pendentes: ${alvo.map((x) => `${nomeL(x.nomeIndicador)} → ${nomeL(x.nomeIndicado)}`).join("; ")}. Seja mais específico.` };
    const b = alvo[0]; const data = datasDoTexto(t)[0] ?? hoje();
    return {
      titulo: "Marcar bônus como pago", texto: "Nada foi gravado ainda.",
      acao: { tipo: "movBonusPago" as any, titulo: "Bônus pago", colunas: ["Indicador", "Indicado", "Valor", "Pago em"], itens: [{ id: b.id, nome: nomeL(b.nomeIndicador), cols: [nomeL(b.nomeIndicador), nomeL(b.nomeIndicado), reais(Number(b.valorBonus)), br(data)], dados: { data } }] },
    };
  }
  const verbo = /\b(registr|lanc|inclu|exclu|coloc|tir|remov|cadastr)\w*\b/.exec(t);
  if (!verbo) return null;
  const excluir = /\b(exclu|tir|remov)\w*\b/.test(t);
  // Auxílio notebook
  if (/\bnotebook\b/.test(t)) {
    const p = pessoa(limpar(t, [/\b(registrar|registra|registre|lancar|lanca|lance|incluir|inclui|inclua|excluir|exclui|exclua|tirar|tira|tire|colocar|coloca|cadastrar|auxilio|notebook|no|na|do|da|de|o|a|e|movimentacao|valor|reais|em|para|pra|pro|mes|por|favor)\b/g]), cs);
    if (p.erro) return p.erro;
    const c = p.c!;
    // Na exclusão, usa o valor que a pessoa recebe hoje
    const atual = excluir ? ((await getAuxilioNotebookAtivos({})) as any[]).find((x) => x.colaboradorId === c.id || normalizar(x.nomeColaborador) === normalizar(c.nome)) : null;
    const valor = VALOR(t) ?? (atual ? Number(atual.valor) : 150);
    return {
      titulo: `${excluir ? "Excluir" : "Incluir"} auxílio notebook de ${nomeBonito(c.nome)}`, texto: `Registro na Movimentação do Mês. Nada foi gravado ainda.`,
      acao: { tipo: "movNotebook" as any, titulo: "Auxílio notebook", colunas: ["Colaborador", "Empresa", "Tipo", "Valor", excluir ? "Data da exclusão" : "Início"], itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), c.empresa ?? "", excluir ? "Exclusão" : "Inclusão", reais(valor), br(datasDoTexto(t)[0] ?? hoje())], dados: { tipo: excluir ? "excluir" : "incluir", valor, data: datasDoTexto(t)[0] ?? hoje(), empresa: c.empresa ?? "", nome: c.nome } }] },
    };
  }
  // Auxílio creche: "lançar auxílio creche do Igor para o filho Pedro Silva, nascido em 10/05/2024, valor 300"
  if (/\b(creche|baba)\b/.test(t)) {
    const baba = /\bbaba\b/.test(t);
    const fm = /\b(?:filh[oa]|crianca)\s+(.+?)(?:,|\s+nascid[oa]|\s+valor|\s+de\s+\d|$)/.exec(t);
    const antes = fm ? t.slice(0, fm.index) : t;
    const p = pessoa(limpar(antes, [/\b(registrar|registra|lancar|lanca|lance|incluir|inclui|excluir|exclui|tirar|tira|colocar|cadastrar|auxilio|creche|baba|no|na|do|da|de|o|a|para|pro|movimentacao)\b/g]), cs);
    if (p.erro) return p.erro;
    if (!fm) return { texto: "Qual o nome do filho? Ex.: \"lançar auxílio creche do Igor Santos para o filho Pedro Silva, nascido em 10/05/2024, valor 300\"." };
    const c = p.c!; const nasc = datasDoTexto(t)[0] ?? null; const { piso } = await (await import("./crechePiso")).lerPisoCreche();
    const valor = VALOR(t.replace(/\d{1,2}\/\d{1,2}\/\d{4}/g, " ")) ?? (nasc ? calcularValorCreche(nasc, undefined, piso) || null : null);
    return {
      titulo: `${excluir ? "Excluir" : "Incluir"} auxílio ${baba ? "babá" : "creche"} de ${nomeBonito(c.nome)}`, texto: `Competência ${comp}.${baba ? " Babá tem a mesma regra da creche; o reembolso exige comprovação fiscal e profissional autônoma inscrita ou empregado doméstico registrado." : ""} Nada foi gravado ainda.`,
      acao: { tipo: "movCreche" as any, titulo: baba ? "Auxílio babá" : "Auxílio creche", colunas: ["Colaborador", "Filho(a)", "Nascimento", "Tipo", "Valor"], itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), nomeBonito(fm[1]), br(nasc), excluir ? "Exclusão" : "Inclusão", reais(valor)], dados: { tipo: excluir ? "excluir" : "incluir", filho: fm[1].toUpperCase(), nasc, valor, mes, ano, empresa: c.empresa ?? "", nome: c.nome, obs: baba ? MARCA_BABA : null } }] },
    };
  }
  // Seguro / VT na movimentação
  const aba = /\bmovimenta\w*\b/.test(t) && /\bseguro\b/.test(t) ? "seguro" : /\bmovimenta\w*\b/.test(t) && /\b(vt|vale transporte)\b/.test(t) ? "vt" : null;
  if (!aba) return null;
  const p = pessoa(limpar(t, [/\b(registrar|registra|registre|lancar|lanca|incluir|inclui|inclua|excluir|exclui|exclua|tirar|tira|colocar|coloca|cadastrar|inclusao|exclusao|seguro|vida|vt|vale|transporte|na|no|do|da|de|o|a|movimentacao|mes|em)\b/g]), cs);
  if (p.erro) return p.erro;
  const c = p.c!;
  const tipo = /\b(exclu|tir|remov)\w*\b/.test(t) ? "excluir" : "incluir";
  const data = datasDoTexto(t)[0] ?? hoje();
  return {
    titulo: `Movimentação: ${tipo === "incluir" ? "inclusão" : "exclusão"} de ${nomeBonito(c.nome)} no ${aba === "seguro" ? "seguro de vida" : "vale-transporte"}`,
    texto: `Competência ${aba === "seguro" ? `${br(data)}` : comp}. Só registra na Movimentação do Mês${aba === "seguro" ? " (para marcar o seguro no cadastro, use \"incluir/tirar do seguro\")" : ""}. Nada foi gravado ainda.`,
    acao: { tipo: (aba === "seguro" ? "movSeguro" : "movVT") as any, titulo: "Movimentação", colunas: ["Colaborador", "Empresa", "Tipo", "Competência"], itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), c.empresa ?? "", tipo === "incluir" ? "Inclusão" : "Exclusão", aba === "seguro" ? br(data) : comp], dados: { tipo, data, mes, ano, empresa: c.empresa ?? "", nome: c.nome } }] },
  };
}

// ── Piso (salário base) do auxílio creche/babá ──
// "qual o piso da creche" · "alterar o salário base do auxílio creche para 1.950,00"
function valorEmReais(t: string): number | null {
  const m = /(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:reais)?\s*$/.exec(t.trim()) ?? /\bpara\s+r?\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/.exec(t);
  if (!m) return null;
  let x = m[1];
  if (/\.\d{3}/.test(x)) x = x.replace(/\./g, "");
  const n = Number(x.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
async function pisoCreche(t: string): Promise<R3 | null> {
  if (!/\b(piso|salario base)\b/.test(t) || !/\b(creche|baba|auxilio|categoria)\b/.test(t)) return null;
  const { lerPisoCreche, pisoValido } = await import("./crechePiso");
  const atual = await lerPisoCreche();
  const vAtual = valoresCreche(atual.piso);
  const mudar = /\b(alter\w*|mud\w*|troc\w*|atualiz\w*|coloc\w*|defin\w*|passa\w*|registre|lanc\w*)\b/.test(t);
  if (!mudar) {
    return {
      titulo: "Piso do auxílio creche / babá",
      texto: `Salário base (piso da categoria): ${reais(atual.piso)}. Até 24 meses: 30% = ${reais(vAtual.ate24)}. De 24 meses e 1 dia a 5 anos: 20% = ${reais(vAtual.ate60)}.${atual.atualizadoEm ? ` Alterado em ${br(atual.atualizadoEm.slice(0, 10))}${atual.atualizadoPor ? ` por ${atual.atualizadoPor}` : ""}.` : ""}`,
      sugestoes: ["alterar o piso da creche para 1.950,00"],
    };
  }
  const novo = valorEmReais(t);
  if (novo == null || !pisoValido(novo)) return { texto: `Qual o novo piso? Ex.: "alterar o piso da creche para 1.950,00". Hoje está em ${reais(atual.piso)}.` };
  const v = valoresCreche(novo);
  return {
    titulo: "Alterar piso do auxílio creche / babá",
    texto: `De ${reais(atual.piso)} para ${reais(novo)}. Até 24 meses passa de ${reais(vAtual.ate24)} para ${reais(v.ate24)}; de 24 meses e 1 dia a 5 anos, de ${reais(vAtual.ate60)} para ${reais(v.ate60)}. Os valores de todos os beneficiários são recalculados pela idade da criança. Nada foi gravado ainda.`,
    acao: { tipo: "pisoCreche" as any, titulo: "Piso da creche/babá", colunas: ["", "Hoje", "Novo"], itens: [
      { id: 1, nome: "Piso", cols: ["Salário base", reais(atual.piso), reais(novo)], dados: { piso: novo, anterior: atual.piso } },
    ] } as any,
  };
}

/** Jeitos de falar (e erros do ditado por voz) que viram o comando de sempre: "cancelamento" = excluir, "resiste" = registre. */
export function falaParaComando(t: string): string {
  return t
    .replace(/\b(resist\w*|regist\w*)\b/g, "registre")
    .replace(/\b(cancelamento|cancelar|cancela|cancele|cancelado|cancelada|encerramento|encerrar|encerra|encerre|suspensao|suspender|suspenda|desativar|desative|exclusao)\b/g, "excluir")
    .replace(/\binclusao\b/g, "incluir")
    .replace(/\bmovimentacao do mes\b/g, "movimentacao")
    .replace(/\b(e|o|a|um|uma)\s+(excluir|incluir)\b/g, "$2")
    .replace(/\s+/g, " ").trim();
}

export async function tentarBloco3(texto: string, cs: Colab[]): Promise<R3 | null> {
  const { normCmd } = await import("./juliaComandos");
  const t = falaParaComando(normCmd(texto));
  return (await pisoCreche(t)) ?? (await registrar(t, cs)) ?? (await consultaMovimentacao(t)) ?? (await consultaAuxilios(t, cs));
}

export const TIPOS_BLOCO3 = ["movBonus", "movBonusPago", "movNotebook", "movCreche", "movSeguro", "movVT", "pisoCreche"] as const;

export async function executarBloco3(tipo: string, id: number, d: Record<string, string | number | null>, ctx: any): Promise<void> {
  const quem = { createdByUserId: ctx.systemUser?.id ?? undefined, createdByNome: ctx.systemUser?.nome ?? undefined };
  const t = d.tipo === "excluir" ? "excluir" : "incluir";
  if (tipo === "movBonus") {
    await createMovimentacaoBonusIndicacao({ indicadorId: id, nomeIndicador: String(d.nomeIndicador), indicadoId: d.indicadoId ? Number(d.indicadoId) : undefined, nomeIndicado: String(d.nomeIndicado), empresa: String(d.empresa), dataAdmissaoIndicado: String(d.adm), valorBonus: Number(d.valor), observacao: "Lançado pela Júlia", competenciaMes: Number(d.mes), competenciaAno: Number(d.ano), ...quem });
  } else if (tipo === "movBonusPago") {
    await updateMovimentacaoBonusIndicacao(id, { status: "pago", dataPagamentoEfetivo: String(d.data) });
  } else if (tipo === "pisoCreche") {
    const { gravarPisoCreche } = await import("./crechePiso");
    await gravarPisoCreche(Number(d.piso), ctx.systemUser?.nome ?? null);
  } else if (tipo === "movNotebook") {
    await createMovimentacaoAuxilioNotebook({ colaboradorId: id, nomeColaborador: String(d.nome), empresa: String(d.empresa), tipo: t, dataInicio: String(d.data), valor: Number(d.valor), observacao: "Lançado pela Júlia", ...quem });
  } else if (tipo === "movCreche") {
    await createMovimentacaoAuxilioCreche({ colaboradorId: id, nomeColaborador: String(d.nome), empresa: String(d.empresa), tipo: t, nomeFilho: String(d.filho), dataNascimentoFilho: d.nasc ? String(d.nasc) : undefined, valor: d.valor != null ? Number(d.valor) : undefined, observacao: d.obs ? `${d.obs} Lançado pela Júlia` : "Lançado pela Júlia", competenciaMes: Number(d.mes), competenciaAno: Number(d.ano), ...quem });
  } else if (tipo === "movSeguro") {
    await createMovimentacaoSeguroVida({ colaboradorId: id, nomeColaborador: String(d.nome), empresa: String(d.empresa), tipo: t, data: String(d.data), observacao: "Lançado pela Júlia", ...quem });
  } else if (tipo === "movVT") {
    await createMovimentacaoValeTransporte({ colaboradorId: id, nomeColaborador: String(d.nome), empresa: String(d.empresa), tipo: t, observacao: "Lançado pela Júlia", competenciaMes: Number(d.mes), competenciaAno: Number(d.ano), ...quem });
  } else throw new Error("tipo desconhecido");
}
