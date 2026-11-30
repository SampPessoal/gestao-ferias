// Júlia — Bloco 2: plano de saúde (AMIL) e odontológico (OdontoPrev): incluir titular/dependente, excluir,
// trocar plano; e mudar o valor do seguro de vida por empresa. Sempre com prévia + Confirmar.
import { and, eq } from "drizzle-orm";
import { empresas, planoOdontologico, planoSaude } from "../drizzle/schema";
import { alterarValorSeguroEmpresa, createPlanoSaude, getDb, getProximoNumeroBeneficiario, getValorPorFaixaEtaria, updatePlanoSaude } from "./db";
import { acharPorNome, type Colab, nomeBonito, normalizar, palavrasDoNome, type RespostaJulia } from "./julia";
import type { AcaoJulia } from "./juliaComandos";

type R2 = RespostaJulia & { acao?: AcaoJulia };
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const iso = (d: unknown): string | null => { if (!d) return null; if (d instanceof Date) return d.toISOString().slice(0, 10); const s = String(d); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; };
const idade = (nasc: string | null) => { if (!nasc) return null; const [y, m, d] = nasc.split("-").map(Number); const h = new Date(); let a = h.getFullYear() - y; if (h.getMonth() + 1 < m || (h.getMonth() + 1 === m && h.getDate() < d)) a--; return a; };
const PLANOS_SAUDE: { re: RegExp; cod: string; nome: string }[] = [
  { re: /\bprata\s*qc\b/, cod: "967067", nome: "Prata QC" }, { re: /\bprata\s*qp\b/, cod: "967068", nome: "Prata QP" },
  { re: /\bouro\s*qc\b/, cod: "967077", nome: "Ouro QC" }, { re: /\bouro\s*qp\b/, cod: "967078", nome: "Ouro QP" },
  { re: /\bs\s*750\b|\bamil s750\b/, cod: "963730", nome: "AMIL S750" },
];
const nomePlano = (cod: string) => PLANOS_SAUDE.find((p) => p.cod === cod)?.nome ?? cod;
const ODONTO: Record<string, number> = { "Integral DOC": 13.9, Master: 99.9 };
const PARENTESCO = (t: string): { saude: "Filho/Filha" | "Conjuge" | "Agregado"; odonto: string } | null =>
  /\bfilh[oa]s?\b/.test(t) ? { saude: "Filho/Filha", odonto: "Filho(a)" } : /\b(conjuge|esposa|esposo|marido|mulher|companheir[oa])\b/.test(t) ? { saude: "Conjuge", odonto: "Cônjuge" } : /\bagregad[oa]\b/.test(t) ? { saude: "Agregado", odonto: "Agregado" } : null;
const numeroNoTexto = (t: string) => /\b(?:numero|n|no|carteirinha|beneficiario|matricula|odontoprev)?\s*[:º°]?\s*(\d{6,12})\b/.exec(t)?.[1] ?? null;
const dataBR = (t: string) => { const m = /\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(t); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null; };
const ativo = (c: Colab) => c.status === "ativo";
const soDig = (x: string | null | undefined) => (x || "").replace(/\D/g, "");
const semNumeros = (n: string) => normalizar(n.replace(/\d+/g, " "));
/** Titular do colaborador no plano: pelo vínculo, pelo CPF ou pelo nome (ignorando números colados no nome). */
export function acharTitular<T extends { tipo: string; colaboradorId: number | null; cpf?: string | null; nome: string }>(ben: T[], c: Colab): T | undefined {
  const cpf = soDig(c.cpf);
  return ben.find((b) => b.tipo === "T" && b.colaboradorId === c.id)
    ?? (cpf.length === 11 ? ben.find((b) => b.tipo === "T" && soDig(b.cpf) === cpf) : undefined)
    ?? ben.find((b) => b.tipo === "T" && semNumeros(b.nome) === normalizar(c.nome));
}
const nomeLimpo = (n: string) => nomeBonito(n.replace(/\d+/g, " ").replace(/\s+/g, " ").trim());

/** "dependente MARIA CLARA DE MORAES, filha do WELLINGTON WANDERLEY, no plano ..." → nome do dependente e do titular. */
export function lerDependente(t: string): { nomeDep: string; titular: string } | null {
  const i = t.indexOf("dependente");
  if (i < 0) return null;
  const m = /^dependente\s+(.+?)[,\s]+(?:como\s+)?(?:filh[oa]|conjuge|esposa|esposo|marido|mulher|companheir[oa]|agregad[oa])\s+(?:do|da|de)\s+(?:titular\s+)?(.+?)(?:\s*,|\s+(?:no|na|ao)\s+(?:plano|amil|odonto)|$)/.exec(t.slice(i));
  if (!m) return null;
  return { nomeDep: m[1].replace(/[,]/g, " ").replace(/\s+/g, " ").trim().toUpperCase(), titular: m[2].trim() };
}

function umColab(palavras: string[], cs: Colab[]): { c?: Colab; erro?: R2 } {
  const a = acharPorNome(palavras, cs.filter(ativo));
  if (!palavras.length || !a.length) return { erro: { texto: palavras.length ? `Não encontrei colaborador ativo com "${palavras.join(" ")}".` : "De quem? Diga o nome." } };
  if (a.length > 1) return { erro: { texto: `Encontrei ${a.length} pessoas: ${a.slice(0, 6).map((c) => nomeBonito(c.nome)).join(", ")}. Use o nome completo.` } };
  return { c: a[0] };
}
const tira = (t: string, res: RegExp[]) => { let s = t.replace(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g, " ").replace(/\b\d{5,}\b/g, " "); for (const r of res) s = s.replace(r, " "); return palavrasDoNome(s); };
const VERBOS = /\b(incluir|inclui|inclua|colocar|coloca|coloque|adicionar|adiciona|adicione|cadastrar|cadastra|cadastre|excluir|exclui|exclua|tirar|tira|tire|remover|remove|remova|trocar|troca|troque|mudar|muda|mude|alterar|altera|altere|passar|passa)\b/g;
const PALAVRAS_PLANO = /\b(no|na|do|da|de|o|a|para|pro|plano|planos|saude|amil|odonto|odontologico|odontoprev|dependente|titular|numero|carteirinha|beneficiario|nascid[oa]|nascimento|em|como|prata|ouro|qc|qp|s750|integral|doc|master|filh[oa]s?|conjuge|esposa|esposo|marido|mulher|companheir[oa]|agregad[oa])\b/g;

// ── Plano de saúde ──
async function planoSaudeCmd(t: string, cs: Colab[]): Promise<R2 | null> {
  if (!/\b(plano de saude|amil)\b|\bplano\b(?!.*\bodonto)/.test(t) || /\bodonto/.test(t)) return null;
  const db = (await getDb())!;
  const ben = await db.select().from(planoSaude).where(eq(planoSaude.ativo, true));
  const incluir = /\b(inclu|coloc|adicion|cadastr)\w*\b/.test(t), excluir = /\b(exclu|tir|remov)\w*\b/.test(t), trocar = /\b(troc|mud|alter|pass)\w*\b/.test(t) && /\bpara\b/.test(t);
  if (!incluir && !excluir && !trocar) return null;

  if (excluir) {
    const pal = tira(t, [VERBOS, PALAVRAS_PLANO]);
    const a = acharPorNome(pal, ben.map((b) => ({ ...b, nome: b.nome.replace(/\d+/g, " "), status: "ativo" })));
    if (!pal.length || !a.length) return { texto: `Não encontrei "${pal.join(" ")}" no plano de saúde.` };
    if (a.length > 1) return { texto: `Encontrei ${a.length} beneficiários: ${a.slice(0, 6).map((b) => `${nomeLimpo(b.nome)} (${b.tipo === "T" ? "titular" : "dependente"})`).join(", ")}. Use o nome completo.` };
    const b = a[0];
    const familia = b.tipo === "T" ? ben.filter((x) => x.id === b.id || x.titularNumeroBeneficiario === b.numeroBeneficiario) : [b];
    return {
      titulo: `Excluir ${nomeLimpo(b.nome)} do plano de saúde`, texto: `${b.tipo === "T" ? `É titular: sai com ${familia.length - 1} dependente(s). ` : ""}O histórico fica guardado. Lembre de excluir também na AMIL. Nada foi gravado ainda.`,
      acao: { tipo: "planoExcluir" as any, titulo: "Excluir do plano", colunas: ["Beneficiário", "Tipo", "Nº", "Plano", "Mensalidade"], itens: familia.map((x) => ({ id: x.id, nome: nomeLimpo(x.nome), cols: [nomeLimpo(x.nome), x.tipo === "T" ? "Titular" : "Dependente", x.numeroBeneficiario, nomePlano(x.plano), reais(Number(x.mensalidade))], dados: { principal: x.id === b.id ? 1 : 0 } })).sort((p, q) => q.dados.principal - p.dados.principal) },
    };
  }

  const planoNovo = PLANOS_SAUDE.find((p) => p.re.test(t));
  if (trocar && !incluir) {
    if (!planoNovo) return { texto: "Para qual plano? Prata QC, Prata QP, Ouro QC, Ouro QP ou AMIL S750." };
    const p = umColab(tira(t.split(/\bpara\b/)[0], [VERBOS, PALAVRAS_PLANO]), cs);
    if (p.erro) return p.erro;
    const c = p.c!;
    const tit = acharTitular(ben, c);
    if (!tit) return { texto: `${nomeBonito(c.nome)} não está no plano de saúde.` };
    const familia = ben.filter((x) => x.id === tit.id || x.titularNumeroBeneficiario === tit.numeroBeneficiario);
    const itens = [];
    for (const x of familia) {
      const v = await getValorPorFaixaEtaria(x.empresa, planoNovo.cod, x.idade ?? 0);
      if (!v) return { texto: `Não achei o valor do ${planoNovo.nome} na tabela da ${x.empresa} para ${x.idade} anos.` };
      const novo = x.tipo === "T" ? v.valorTitular : v.valorDependente;
      itens.push({ id: x.id, nome: nomeLimpo(x.nome), cols: [nomeLimpo(x.nome), x.tipo === "T" ? "Titular" : "Dependente", `${nomePlano(x.plano)} → ${planoNovo.nome}`, `${reais(Number(x.mensalidade))} → ${reais(novo)}`], dados: { plano: planoNovo.cod, mensalidade: novo } });
    }
    return { titulo: `Trocar o plano de ${nomeBonito(c.nome)} para ${planoNovo.nome}`, texto: "A família toda muda de plano, com o valor da faixa de idade de cada um. Lembre de pedir a troca na AMIL. Nada foi gravado ainda.", acao: { tipo: "planoTrocar" as any, titulo: "Trocar plano", colunas: ["Beneficiário", "Tipo", "Plano", "Mensalidade"], itens } };
  }

  // incluir
  const dep = /\bdependente\b/.test(t);
  const numero = numeroNoTexto(t);
  if (dep) {
    // "incluir dependente MARIA SILVA filha do IGOR SANTOS no plano de saude, nascida em 10/05/2015, numero 123456789"
    const ld = lerDependente(t);
    if (!ld) return { texto: "Diga assim: \"incluir dependente NOME, filha do TITULAR, no plano de saúde, nascida em dd/mm/aaaa, número 123456789\"." };
    const par = PARENTESCO(t);
    const nasc = dataBR(t);
    if (!par || !nasc) return { texto: "Preciso do parentesco (filho/filha, cônjuge ou agregado) e da data de nascimento do dependente." };
    const p = umColab(palavrasDoNome(ld.titular), cs);
    if (p.erro) return p.erro;
    const c = p.c!;
    const tit = acharTitular(ben, c);
    if (!tit) return { texto: `${nomeBonito(c.nome)} não está no plano de saúde como titular. Inclua o titular primeiro.` };
    const nomeDep = ld.nomeDep;
    const id = idade(nasc)!;
    const v = await getValorPorFaixaEtaria(tit.empresa, tit.plano, id);
    if (!v) return { texto: `Não achei o valor do plano na tabela da ${tit.empresa} para ${id} anos.` };
    const num = numero ?? await getProximoNumeroBeneficiario(tit.empresa);
    return {
      titulo: `Incluir ${nomeBonito(nomeDep)} como dependente de ${nomeBonito(c.nome)}`, texto: `${numero ? "" : `Sem número da carteirinha: usei o provisório ${num} — atualize quando a AMIL enviar. `}Dependente paga o valor inteiro. Nada foi gravado ainda.`,
      acao: { tipo: "planoIncluir" as any, titulo: "Incluir no plano", colunas: ["Beneficiário", "Tipo", "Nº", "Plano", "Idade", "Mensalidade"], itens: [{ id: c.id, nome: nomeBonito(nomeDep), cols: [nomeBonito(nomeDep), `Dependente (${par.saude})`, num, nomePlano(tit.plano), String(id), reais(v.valorDependente)], dados: { empresa: tit.empresa, numero: num, nome: nomeDep, nasc, idade: id, plano: tit.plano, tipo: "D", tipoDepend: par.saude, mensalidade: v.valorDependente, colaboradorId: c.id, titular: tit.numeroBeneficiario } }] },
    };
  }
  if (!planoNovo) return { texto: "Qual plano? Prata QC, Prata QP, Ouro QC, Ouro QP ou AMIL S750. Ex.: \"incluir o Igor Santos no plano de saúde Prata QC, número 123456789\"." };
  const p = umColab(tira(t, [VERBOS, PALAVRAS_PLANO]), cs);
  if (p.erro) return p.erro;
  const c = p.c!;
  if (!!acharTitular(ben, c)) return { texto: `${nomeBonito(c.nome)} já está no plano de saúde. Para mudar de plano: "trocar o plano do ${nomeBonito(c.nome)} para ${planoNovo.nome}".` };
  const empresa = (c.empresa ?? "").toUpperCase();
  const nasc = iso(c.dataNascimento);
  const id = idade(nasc);
  if (id == null) return { texto: `${nomeBonito(c.nome)} está sem data de nascimento no cadastro; preciso dela para o valor do plano.` };
  const v = await getValorPorFaixaEtaria(empresa, planoNovo.cod, id);
  if (!v) return { texto: `Não achei o valor do ${planoNovo.nome} na tabela da ${empresa} para ${id} anos.` };
  const num = numero ?? await getProximoNumeroBeneficiario(empresa);
  return {
    titulo: `Incluir ${nomeBonito(c.nome)} no plano de saúde`, texto: `${numero ? "" : `Sem número da carteirinha: usei o provisório ${num} — atualize quando a AMIL enviar. `}A empresa paga 70% do Prata QC da faixa dele; o resto é do colaborador. Nada foi gravado ainda.`,
    acao: { tipo: "planoIncluir" as any, titulo: "Incluir no plano", colunas: ["Beneficiário", "Tipo", "Nº", "Plano", "Idade", "Mensalidade"], itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), "Titular", num, planoNovo.nome, String(id), reais(v.valorTitular)], dados: { empresa, numero: num, nome: c.nome, nasc, idade: id, plano: planoNovo.cod, tipo: "T", tipoDepend: "", mensalidade: v.valorTitular, colaboradorId: c.id, titular: null, cpf: (c.cpf ?? "").replace(/\D/g, "") } }] },
  };
}

// ── Odontológico ──
async function odontoCmd(t: string, cs: Colab[]): Promise<R2 | null> {
  if (!/\bodonto|\bodontoprev\b/.test(t)) return null;
  const incluir = /\b(inclu|coloc|adicion|cadastr)\w*\b/.test(t), excluir = /\b(exclu|tir|remov)\w*\b/.test(t), trocar = /\b(troc|mud|alter|pass)\w*\b/.test(t) && /\bpara\b/.test(t);
  if (!incluir && !excluir && !trocar) return null;
  const db = (await getDb())!;
  const ben = await db.select().from(planoOdontologico).where(eq(planoOdontologico.ativo, true));
  const planoNovo = /\bmaster\b/.test(t) ? "Master" : /\bintegral\b|\bdoc\b/.test(t) ? "Integral DOC" : null;

  if (excluir) {
    const pal = tira(t, [VERBOS, PALAVRAS_PLANO]);
    const a = acharPorNome(pal, ben.map((b) => ({ ...b, nome: b.nome.replace(/\d+/g, " "), status: "ativo" })));
    if (!pal.length || !a.length) return { texto: `Não encontrei "${pal.join(" ")}" no odontológico.` };
    if (a.length > 1) return { texto: `Encontrei ${a.length}: ${a.slice(0, 6).map((b) => nomeLimpo(b.nome)).join(", ")}. Use o nome completo.` };
    const b = a[0];
    const familia = b.tipo === "T" ? ben.filter((x) => x.id === b.id || x.titularNumeroOdontoprev === b.numeroOdontoprev) : [b];
    return {
      titulo: `Excluir ${nomeLimpo(b.nome)} do odontológico`, texto: `${b.tipo === "T" ? `É titular: sai com ${familia.length - 1} dependente(s). ` : ""}Lembre de excluir também na OdontoPrev. Nada foi gravado ainda.`,
      acao: { tipo: "odontoExcluir" as any, titulo: "Excluir do odonto", colunas: ["Beneficiário", "Tipo", "Nº", "Plano", "Valor"], itens: familia.map((x) => ({ id: x.id, nome: nomeLimpo(x.nome), cols: [nomeLimpo(x.nome), x.tipo === "T" ? "Titular" : "Dependente", x.numeroOdontoprev, x.plano, reais(Number(x.valor))], dados: { principal: x.id === b.id ? 1 : 0 } })).sort((p, q) => q.dados.principal - p.dados.principal) },
    };
  }
  if (trocar && !incluir) {
    if (!planoNovo) return { texto: "Para qual plano? Integral DOC (R$ 13,90) ou Master (R$ 99,90)." };
    const p = umColab(tira(t.split(/\bpara\b/)[0], [VERBOS, PALAVRAS_PLANO]), cs);
    if (p.erro) return p.erro;
    const c = p.c!;
    const tit = acharTitular(ben, c);
    if (!tit) return { texto: `${nomeBonito(c.nome)} não está no odontológico.` };
    const familia = ben.filter((x) => x.id === tit.id || x.titularNumeroOdontoprev === tit.numeroOdontoprev);
    return {
      titulo: `Trocar o odonto de ${nomeBonito(c.nome)} para ${planoNovo}`, texto: "A família toda muda de plano. Lembre de pedir na OdontoPrev. Nada foi gravado ainda.",
      acao: { tipo: "odontoTrocar" as any, titulo: "Trocar plano odonto", colunas: ["Beneficiário", "Tipo", "Plano", "Valor"], itens: familia.map((x) => ({ id: x.id, nome: nomeLimpo(x.nome), cols: [nomeLimpo(x.nome), x.tipo === "T" ? "Titular" : "Dependente", `${x.plano} → ${planoNovo}`, `${reais(Number(x.valor))} → ${reais(ODONTO[planoNovo])}`], dados: { plano: planoNovo, valor: ODONTO[planoNovo] } })) },
    };
  }
  const numero = numeroNoTexto(t);
  if (!numero) return { texto: "Qual o número OdontoPrev? Ex.: \"incluir o Igor Santos no odonto Master, número 657852900\"." };
  if (ben.some((b) => b.numeroOdontoprev === numero)) return { texto: `Já existe um beneficiário ativo com o número ${numero}.` };
  const plano = planoNovo ?? "Integral DOC";
  if (/\bdependente\b/.test(t)) {
    const ld = lerDependente(t);
    const par = PARENTESCO(t);
    if (!ld || !par) return { texto: "Diga assim: \"incluir dependente NOME, filha do TITULAR, no odonto, número 657852900\"." };
    const p = umColab(palavrasDoNome(ld.titular), cs);
    if (p.erro) return p.erro;
    const c = p.c!;
    const tit = acharTitular(ben, c);
    if (!tit) return { texto: `${nomeBonito(c.nome)} não está no odonto como titular. Inclua o titular primeiro.` };
    const nomeDep = ld.nomeDep;
    const pl = planoNovo ?? tit.plano;
    return {
      titulo: `Incluir ${nomeBonito(nomeDep)} no odonto (dependente de ${nomeBonito(c.nome)})`, texto: "Dependente paga o valor inteiro. Nada foi gravado ainda.",
      acao: { tipo: "odontoIncluir" as any, titulo: "Incluir no odonto", colunas: ["Beneficiário", "Tipo", "Nº", "Plano", "Valor"], itens: [{ id: c.id, nome: nomeBonito(nomeDep), cols: [nomeBonito(nomeDep), `Dependente (${par.odonto})`, numero, pl, reais(ODONTO[pl] ?? 13.9)], dados: { empresa: tit.empresa, numero, nome: nomeDep, tipo: "D", parentesco: par.odonto, plano: pl, titular: tit.numeroOdontoprev, valor: ODONTO[pl] ?? 13.9 } }] },
    };
  }
  const p = umColab(tira(t, [VERBOS, PALAVRAS_PLANO]), cs);
  if (p.erro) return p.erro;
  const c = p.c!;
  if (!!acharTitular(ben, c)) return { texto: `${nomeBonito(c.nome)} já está no odontológico.` };
  return {
    titulo: `Incluir ${nomeBonito(c.nome)} no odontológico`, texto: `Empresa paga R$ 6,95; colaborador paga ${reais(ODONTO[plano] - 6.95)}. Nada foi gravado ainda.`,
    acao: { tipo: "odontoIncluir" as any, titulo: "Incluir no odonto", colunas: ["Beneficiário", "Tipo", "Nº", "Plano", "Valor"], itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), "Titular", numero, plano, reais(ODONTO[plano])], dados: { empresa: (c.empresa ?? "").toUpperCase(), numero, nome: c.nome, tipo: "T", parentesco: "", plano, titular: null, valor: ODONTO[plano], cpf: (c.cpf ?? "").replace(/\D/g, "") } }] },
  };
}

// ── Valor do seguro por empresa ──
async function seguroValorCmd(t: string): Promise<R2 | null> {
  const m = /\b(alter|mud|atualiz|troc|reajust)\w*\b.*\bvalor\b.*\bseguro\b.*\b(freire|joanes|solar|sudoeste)\b.*\bpara\s+(?:r\s*)?(\d+(?:[.,]\d{1,2})?)/.exec(t)
    ?? /\b(alter|mud|atualiz|troc|reajust)\w*\b.*\bseguro\b.*\b(freire|joanes|solar|sudoeste)\b.*\bpara\s+(?:r\s*)?(\d+(?:[.,]\d{1,2})?)/.exec(t);
  if (!m) return null;
  const valor = Math.round(Number(m[3].replace(",", ".")) * 100) / 100;
  const db = (await getDb())!;
  const [e] = await db.select().from(empresas).where(eq(empresas.nome, m[2].toUpperCase()));
  if (!e) return { texto: `Empresa ${m[2]} não encontrada.` };
  const atual = Number(String(e.valorSeguroVida ?? "0").replace(",", "."));
  return {
    titulo: `Valor do seguro da ${e.nome}`, texto: "Muda o valor da empresa e de todos os colaboradores dela que têm seguro. Nada foi gravado ainda.",
    acao: { tipo: "seguroValor" as any, titulo: "Valor do seguro", colunas: ["Empresa", "De", "Para"], itens: [{ id: e.id, nome: e.nome, cols: [e.nome, reais(atual), reais(valor)], dados: { valor } }] },
  };
}

export async function tentarBloco2(texto: string, cs: Colab[]): Promise<R2 | null> {
  const { normCmd } = await import("./juliaComandos");
  const t = normCmd(texto);
  return (await seguroValorCmd(t)) ?? (await odontoCmd(t, cs)) ?? (await planoSaudeCmd(t, cs));
}

export const TIPOS_BLOCO2 = ["planoIncluir", "planoExcluir", "planoTrocar", "odontoIncluir", "odontoExcluir", "odontoTrocar", "seguroValor"] as const;

export async function executarBloco2(tipo: string, id: number, d: Record<string, string | number | null>): Promise<void> {
  const db = (await getDb())!;
  const hoje = new Date();
  if (tipo === "planoIncluir") {
    const titular = d.tipo === "T" ? String(d.numero) : String(d.titular);
    await createPlanoSaude({
      empresa: String(d.empresa) as any, numeroBeneficiario: String(d.numero), nome: String(d.nome).toUpperCase(), cpf: d.cpf ? String(d.cpf) : undefined,
      dataNascimento: d.nasc ? String(d.nasc) : undefined, idade: Number(d.idade), plano: String(d.plano), tipo: d.tipo === "D" ? "D" : "T",
      tipoDepend: (d.tipoDepend ? String(d.tipoDepend) : "") as any, mensalidade: Number(d.mensalidade), colaboradorId: Number(d.colaboradorId),
      titularNumeroBeneficiario: d.tipo === "D" ? String(d.titular) : undefined, mesReferencia: hoje.getMonth() + 1, anoReferencia: hoje.getFullYear(),
    } as any);
    const { recalcularTotalFamilia } = await import("./planoSaudeExclusao");
    await recalcularTotalFamilia(titular);
  } else if (tipo === "planoExcluir") {
    if (!Number(d.principal)) return; // o titular leva os dependentes
    const { excluirBeneficiarioDoPlano } = await import("./planoSaudeExclusao");
    await excluirBeneficiarioDoPlano(id);
  } else if (tipo === "planoTrocar") {
    await updatePlanoSaude(id, { plano: String(d.plano), mensalidade: Number(d.mensalidade) } as any);
    const { recalcularFamiliaDoBeneficiario } = await import("./planoSaudeExclusao");
    await recalcularFamiliaDoBeneficiario(id);
  } else if (tipo === "odontoIncluir") {
    const [existe] = await db.select({ id: planoOdontologico.id }).from(planoOdontologico).where(and(eq(planoOdontologico.numeroOdontoprev, String(d.numero)), eq(planoOdontologico.ativo, true)));
    if (existe) throw new Error("número OdontoPrev já existe");
    await db.insert(planoOdontologico).values({
      empresa: String(d.empresa) as any, numeroOdontoprev: String(d.numero), nome: String(d.nome).toUpperCase(), cpf: d.cpf ? String(d.cpf) : null,
      tipo: d.tipo === "D" ? "D" : "T", parentesco: d.tipo === "D" ? String(d.parentesco ?? "") : "", plano: String(d.plano),
      titularNumeroOdontoprev: d.tipo === "D" ? String(d.titular) : null, dataInclusao: hoje.toISOString().slice(0, 10), valor: Number(d.valor).toFixed(2),
      colaboradorId: d.tipo === "T" ? id : null,
    } as any);
  } else if (tipo === "odontoExcluir") {
    if (!Number(d.principal)) return;
    const { excluirBeneficiarioOdonto } = await import("./planoOdontologico");
    await excluirBeneficiarioOdonto(id);
  } else if (tipo === "odontoTrocar") {
    await db.update(planoOdontologico).set({ plano: String(d.plano), valor: Number(d.valor).toFixed(2), updatedAt: new Date() } as any).where(eq(planoOdontologico.id, id));
  } else if (tipo === "seguroValor") {
    await alterarValorSeguroEmpresa(id, Number(d.valor), true);
  } else throw new Error("tipo desconhecido");
}
