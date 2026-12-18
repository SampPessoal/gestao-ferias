// Júlia — Bloco 1: editar colaborador, inativar/reativar, férias por comando e cancelamento,
// atestados, abonos, exames periódicos e totais do mês. Alterações sempre com prévia + Confirmar.
import { rotuloMotivo, type MotivoDesligamento } from "../shared/desligamento";
import { metadeEmpresa } from "../shared/seguroVida";
import { and, eq, gte, lte } from "drizzle-orm";
import { abonos, atestados, empresas, historicoFerias, planoOdontologico, setores } from "../drizzle/schema";
import {
  createAbono, createAtestado, deleteHistoricoFerias, getDb, getExamesPeriodicos, getPlanilhaVRVT,
  getSaldoAbonoPorColaborador, toggleStatusColaborador, updateColaborador, upsertExamePeriodico,
} from "./db";
import { acharPorNome, type Colab, mesNaPergunta, nomeBonito, normalizar, palavrasDoNome, type RespostaJulia } from "./julia";
import type { AcaoJulia } from "./juliaComandos";
import { analisarFerias, type ItemFerias } from "./juliaFerias";
import { planosDoColaborador } from "./planosColaborador";
import { calcDataFim } from "../shared/feriasCalculo";
import { diasDoAbono, diasNoMes } from "../shared/abonosMes";

/** "das 8h às 11h", "das 08:00 as 11:30", "de 13h30 até 15h" → { inicio: "08:00", fim: "11:00" } */
export function horasDoTexto(t: string): { inicio: string; fim: string } | null {
  const m = /\bd[ae]s?\s+(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|horas)?\s+(?:as|a|ate)\s+(\d{1,2})(?:[:h](\d{2}))?\s*(?:h|hs|horas)?\b/.exec(t);
  if (!m) return null;
  const f = (h: string, mi?: string) => (Number(h) <= 23 && Number(mi ?? 0) <= 59 ? `${h.padStart(2, "0")}:${(mi ?? "00").padStart(2, "0")}` : null);
  const inicio = f(m[1], m[2]), fim = f(m[3], m[4]);
  return inicio && fim && fim > inicio ? { inicio, fim } : null;
}

export type RespostaB1 = RespostaJulia & { acao?: AcaoJulia; previaFerias?: ItemFerias[] };
const MESES_BR = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const iso = (d: unknown): string | null => { if (!d) return null; if (d instanceof Date) return d.toISOString().slice(0, 10); const s = String(d); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; };
const br = (d: unknown) => { const s = iso(d); return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—"; };
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hoje = () => new Date().toISOString().slice(0, 10);

/** Datas dd/mm[/aaaa] do texto; sem ano: ano atual (ou o próximo, se já passou há mais de 2 meses). */
export function datasDoTexto(t: string): string[] {
  return Array.from(t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)).map((m) => {
    const d = m[1].padStart(2, "0"), mm = m[2].padStart(2, "0");
    if (m[3]) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${mm}-${d}`;
    const a = new Date().getFullYear();
    const c = `${a}-${mm}-${d}`;
    return Date.parse(c) < Date.now() - 60 * 86400000 ? `${a + 1}-${mm}-${d}` : c;
  });
}
function pessoa(t: string, cs: Colab[], tirar: RegExp[], soAtivos = true): { c?: Colab; erro?: RespostaB1 } {
  let s = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ").replace(/\b\d+\b/g, " ");
  for (const r of tirar) s = s.replace(r, " ");
  const palavras = palavrasDoNome(s);
  const base = soAtivos ? cs.filter((c) => c.status === "ativo") : cs;
  const a = acharPorNome(palavras, base);
  if (!palavras.length || !a.length) return { erro: { texto: palavras.length ? `Não encontrei${soAtivos ? " colaborador ativo" : ""} com "${palavras.join(" ")}".` : "De quem? Diga o nome do colaborador." } };
  if (a.length > 1) return { erro: { texto: `Encontrei ${a.length} pessoas: ${a.slice(0, 6).map((c) => nomeBonito(c.nome)).join(", ")}. Repita com o nome completo.` } };
  return { c: a[0] };
}
const item = (c: Colab, cols: string[], dados: Record<string, string | number | null>) => ({ id: c.id, nome: nomeBonito(c.nome), cols, dados });

// ── 1. Editar dados do colaborador ──
const CAMPOS: { re: RegExp; campo: string; rotulo: string }[] = [
  { re: /\bcargo|funcao\b/, campo: "cargo", rotulo: "Cargo" },
  { re: /\bsetor\b/, campo: "setorId", rotulo: "Setor" },
  { re: /\bempresa\b/, campo: "empresaId", rotulo: "Empresa" },
  { re: /\b(celular|telefone|fone|whatsapp)\b/, campo: "celular", rotulo: "Celular" },
  { re: /\be ?mail\b/, campo: "emailCorporativo", rotulo: "E-mail" },
  { re: /\b(data de )?nascimento\b/, campo: "dataNascimento", rotulo: "Data de nascimento" },
  { re: /\b(data de )?admissao\b/, campo: "admissao", rotulo: "Admissão" },
  { re: /\bcpf\b/, campo: "cpf", rotulo: "CPF" },
  { re: /\brg\b/, campo: "rg", rotulo: "RG" },
  { re: /\bnome\b/, campo: "nome", rotulo: "Nome" },
];
export async function cmdEditar(texto: string, t: string, cs: Colab[]): Promise<RespostaB1 | null> {
  const m = /\b(alterar|altera|altere|mudar|muda|mude|atualizar|atualiza|atualize|trocar|troca|troque|corrigir|corrige|corrija)\b/.exec(t);
  if (!m || /\b(vr|vt|vale|seguro)\b/.test(t)) return null;
  const campo = CAMPOS.find((c) => c.re.test(t.split(/\bpara\b/)[0]));
  if (!campo) return null;
  const idx = texto.toLowerCase().lastIndexOf(" para ");
  if (idx < 0) return { texto: `Para qual valor? Ex.: "alterar ${campo.rotulo.toLowerCase()} do Igor Santos para ..."` };
  const valorTxt = texto.slice(idx + 6).trim().replace(/[.!?]+$/, "");
  const antesPara = normalizar(texto.slice(0, idx));
  const p = pessoa(antesPara, cs, [m[0] ? new RegExp(`\\b${m[1]}\\b`, "g") : /x^/, campo.re, /\b(o|a|do|da|de|data)\b/g], false);
  if (p.erro) return p.erro;
  const c = p.c!;
  const db = (await getDb())!;
  let valor: string | number | null = valorTxt, mostra = valorTxt, atual = "";
  const atualDe = (k: string) => String((c as any)[k] ?? "—");
  switch (campo.campo) {
    case "cargo": case "nome": valor = valorTxt.toUpperCase(); mostra = valor; atual = atualDe(campo.campo); break;
    case "celular": { const d = valorTxt.replace(/\D/g, ""); if (d.length < 10) return { texto: "Telefone inválido (com DDD)." }; valor = d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; mostra = valor; atual = atualDe("celular"); break; }
    case "emailCorporativo": if (!/^\S+@\S+\.\S+$/.test(valorTxt)) return { texto: "E-mail inválido." }; valor = valorTxt.toLowerCase(); mostra = valor; atual = atualDe("emailCorporativo"); break;
    case "cpf": { const d = valorTxt.replace(/\D/g, ""); if (d.length !== 11) return { texto: "CPF precisa ter 11 números." }; valor = `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`; mostra = valor; atual = atualDe("cpf"); break; }
    case "rg": valor = valorTxt; atual = "—"; break;
    case "dataNascimento": case "admissao": { const ds = datasDoTexto(valorTxt.replace(/(\d{1,2}\/\d{1,2})$/, "$1")); if (!ds.length || !/\/\d{4}/.test(valorTxt)) return { texto: "Informe a data completa, ex.: 15/03/1990." }; valor = ds[0]; mostra = br(ds[0]); atual = br((c as any)[campo.campo]); break; }
    case "setorId": { const ss = await db.select({ id: setores.id, nome: setores.nome, empresaId: setores.empresaId, empresa: empresas.nome }).from(setores).leftJoin(empresas, eq(setores.empresaId, empresas.id)); const alvo = normalizar(valorTxt); const ach = ss.filter((s) => normalizar(s.nome) === alvo || normalizar(s.nome).includes(alvo)); const daEmp = ach.filter((s) => s.empresa === c.empresa); const esc = (daEmp.length ? daEmp : ach); if (esc.length !== 1) return { texto: esc.length ? `Achei ${esc.length} setores: ${esc.map((s) => `${s.nome} (${s.empresa})`).join(", ")}. Seja mais específico.` : `Não achei o setor "${valorTxt}".` }; valor = esc[0].id; mostra = `${esc[0].nome} (${esc[0].empresa})`; atual = c.setor ?? "—"; break; }
    case "empresaId": { const es = await db.select({ id: empresas.id, nome: empresas.nome }).from(empresas); const e = es.find((x) => normalizar(x.nome) === normalizar(valorTxt)); if (!e) return { texto: `Empresa "${valorTxt}" não existe (${es.map((x) => x.nome).join(", ")}).` }; valor = e.id; mostra = e.nome; atual = c.empresa ?? "—"; break; }
  }
  return {
    titulo: `Alterar ${campo.rotulo.toLowerCase()} de ${nomeBonito(c.nome)}`, texto: "Nada foi gravado ainda.",
    acao: { tipo: "editar" as any, titulo: campo.rotulo, colunas: ["Colaborador", "Campo", "De", "Para"], itens: [item(c, [nomeBonito(c.nome), campo.rotulo, atual, mostra], { campo: campo.campo, valor })] },
  };
}

// ── 2. Inativar / reativar ──
const MOTIVO_PALAVRAS = /\b(por )?(pedido de demissao|pediu (as contas|demissao)|pedido|sem justa causa|justa causa|fim (do )?(contrato )?(de )?experiencia|acordo|fim (do )?estagio|termino (do |de )?(contrato de )?(experiencia|estagio))\b/g;
export function motivoDoTexto(t: string): MotivoDesligamento | null {
  if (/\bsem justa causa\b/.test(t)) return "sem_justa_causa";
  if (/\bjusta causa\b/.test(t)) return "justa_causa";
  if (/\b(pedido de demissao|pediu (as contas|demissao)|a pedido)\b/.test(t)) return "pedido";
  if (/\b(fim|termino)\b.*\bexperiencia\b/.test(t)) return "fim_experiencia";
  if (/\b(fim|termino)\b.*\bestagio\b/.test(t)) return "fim_estagio";
  if (/\bacordo\b/.test(t)) return "acordo";
  return null;
}
export function cmdStatus(t: string, cs: Colab[]): RespostaB1 | null {
  const inat = /\b(inativ|deslig|demit|desativ)\w*\b/.test(t) && !/\brelatorio|quem|lista|diferenca\b/.test(t) && !/\b(checklist|desligamentos|motivos|entrevista|tarefas)\b/.test(t);
  const reat = /\breativ\w*\b/.test(t);
  if (!inat && !reat) return null;
  const motivo = inat ? motivoDoTexto(t) : null;
  const p = pessoa(t, cs, [MOTIVO_PALAVRAS, /\b(inativ|deslig|demit|desativ|reativ)\w*\b/g, /\b(o|a|colaborador|colaboradora|em|no dia|dia|data|por|motivo)\b/g], !reat ? true : false);
  if (p.erro) return p.erro;
  const c = p.c!;
  if (reat && c.status === "ativo") return { texto: `${nomeBonito(c.nome)} já está ativo.` };
  if (inat && c.status !== "ativo") return { texto: `${nomeBonito(c.nome)} já está desligado.` };
  const data = datasDoTexto(t)[0] ?? hoje();
  const avisos = inat ? [
    "sai do VR/VT do mês e das listas", "sai do plano de saúde (com os dependentes)",
    c.temSeguroVida ? "tem seguro de vida: tire também do seguro e da Zurich" : "",
    "confira o odontológico e a Movimentação do Mês",
  ].filter(Boolean) : ["volta para as listas, VR/VT e alterações", "planos e seguro precisam ser incluídos de novo, se for o caso"];
  return {
    titulo: `${inat ? "Desligar" : "Reativar"} ${nomeBonito(c.nome)}`, texto: `${inat ? `Desligamento em ${br(data)} · motivo: ${motivo ? rotuloMotivo(motivo) : "não informado (diga, por exemplo, \"por pedido de demissão\")"}. ` : ""}Nada foi gravado ainda.`,
    linhas: avisos.map((a) => ({ rotulo: "•", valor: a })),
    acao: { tipo: "status" as any, titulo: inat ? "Desligar" : "Reativar", colunas: ["Colaborador", "Empresa", "Situação nova"], itens: [item(c, [nomeBonito(c.nome), c.empresa ?? "", inat ? `Desligado em ${br(data)}` : "Ativo"], { status: inat ? "inativo" : "ativo", data: inat ? data : null, motivo })] },
  };
}

// ── 3. Férias por comando e cancelamento ──
async function cmdFerias(t: string, cs: Colab[]): Promise<RespostaB1 | null> {
  if (/\bcancel\w*\b.*\bferias\b|\bferias\b.*\bcancel\w*\b/.test(t)) {
    const p = pessoa(t, cs, [/\bcancel\w*\b/g, /\bferias\b/g, /\b(as|a|o|do|da|de|dia|em|que|sai|saida|motivo)\b/g]);
    if (p.erro) return p.erro;
    const c = p.c!;
    const db = (await getDb())!;
    const ls = await db.select().from(historicoFerias).where(eq(historicoFerias.colaboradorId, c.id));
    const data = datasDoTexto(t)[0];
    const cand = data ? ls.filter((x) => iso(x.dataSaida) === data) : ls.filter((x) => (iso(x.dataRetorno) ?? "") >= hoje()).sort((a, b) => String(iso(a.dataSaida)).localeCompare(String(iso(b.dataSaida))));
    if (!cand.length) return { texto: data ? `Não achei férias de ${nomeBonito(c.nome)} saindo em ${br(data)}.` : `${nomeBonito(c.nome)} não tem férias marcadas para cancelar. Diga a data de saída.` };
    const f = cand[0];
    return {
      titulo: `Cancelar férias de ${nomeBonito(c.nome)}`, texto: "O saldo é recalculado e o cancelamento fica no histórico. Nada foi gravado ainda.",
      acao: { tipo: "cancelarFerias" as any, titulo: "Cancelar férias", colunas: ["Colaborador", "Saída", "Retorno", "Dias"], itens: [item(c, [nomeBonito(c.nome), br(f.dataSaida), br(f.dataRetorno), `${f.diasGozados}${f.diasVendidos ? ` + venda ${f.diasVendidos}` : ""}`], { historicoId: f.id, motivo: "Cancelado pela Júlia a pedido do RH" })] },
    };
  }
  if (!/\b(lanc|registr|marc|agend|coloc)\w*\b.*\bferias\b/.test(t)) return null;
  const data = datasDoTexto(t)[0];
  if (!data) return { texto: "Qual a data de saída? Ex.: \"lançar férias do Igor Santos dia 05/01, 30 dias\"." };
  const dm = /\b(\d{1,2})\s*dias\b/.exec(t.replace(/venda\s*\d+\s*(dias)?/g, ""));
  const vend = /\bvenda\s*(?:de\s*)?(100\s*%|\d{1,2})\b/.exec(t);
  const vendaTotal = vend && /100/.test(vend[1]);
  const dias = vendaTotal ? 30 : dm ? Number(dm[1]) : 30;
  const p = pessoa(t, cs, [/\b(lanc|registr|marc|agend|coloc)\w*\b/g, /\bferias\b/g, /\bvenda\s*(de\s*)?(100\s*%|\d+)\s*(dias)?/g, /\b\d+\s*dias\b/g, /\b(as|a|o|do|da|de|dia|em|com|sem|saindo|saida|corridos?|dias|vend\w*|abono|pecuniario|retorno|volta|partir|apartir)\b/g]);
  if (p.erro) return p.erro;
  const c = p.c!;
  const fim = calcDataFim(data, dias);
  const linha = `EMPRESA: ${c.empresa}\n${c.nome} – ${br(data)} a ${br(fim)} | ${dias} dias${vend ? ` | VENDA ${vendaTotal ? "100%" : vend[1]}` : ""}`;
  const itens = await analisarFerias(linha);
  return { titulo: `Férias de ${nomeBonito(c.nome)}`, texto: "Conferi saldo, período e regras. Confira e confirme abaixo.", previaFerias: itens };
}

// ── 4. Atestados ──
async function cmdAtestado(t: string, cs: Colab[]): Promise<RespostaB1 | null> {
  if (!/\batestados?\b/.test(t)) return null;
  const db = (await getDb())!;
  if (/\b(lanc|registr|coloc|inclu|cadastr)\w*\b/.test(t)) {
    const ds = datasDoTexto(t);
    if (!ds.length) return { texto: "Qual a data do atestado? Ex.: \"lançar atestado do Igor Santos dia 10/12, 2 dias\"." };
    const dm = /\b(\d{1,3})\s*dias?\b/.exec(t);
    const hr = horasDoTexto(t);
    const comp = !!hr || /\bcomparecimento|horas?\b/.test(t);
    const dias = comp ? 1 : ds[1] ? Math.round((Date.parse(ds[1]) - Date.parse(ds[0])) / 86400000) + 1 : dm ? Number(dm[1]) : 1;
    const fim = ds[1] ?? calcDataFim(ds[0], dias);
    const tipo = /\bodonto|dentista\b/.test(t) ? "odontologico" : /\bacompanh\w*\b/.test(t) ? "acompanhante" : "medico";
    const p = pessoa(t, cs, [/\b(lanc|registr|coloc|inclu|cadastr)\w*\b/g, /\batestados?\b/g, /\b(medico|odontologico|odonto|dentista|acompanhante|comparecimento|de|do|da|das|dia|dias|a|as|ate|em|horas?|hs?)\b/g]);
    if (p.erro) return p.erro;
    const c = p.c!;
    return {
      titulo: `Lançar atestado de ${nomeBonito(c.nome)}`, texto: `${comp ? `Atestado de comparecimento${hr ? ` das ${hr.inicio} às ${hr.fim}` : " (diga também o horário, ex.: \"das 8h às 11h\")"} — não desconta o dia inteiro.` : `Desconta ${dias} dia(s) de VR/VT na Planilha do mês.`} Nada foi gravado ainda.`,
      acao: { tipo: "atestado" as any, titulo: "Novo atestado", colunas: ["Colaborador", "Início", "Fim", "Dias", "Tipo"], itens: [item(c, [nomeBonito(c.nome), br(ds[0]), br(fim), String(dias), `${tipo === "medico" ? "Médico" : tipo === "odontologico" ? "Odontológico" : "Acompanhante"}${comp ? " · comparecimento" : ""}`], { inicio: ds[0], fim, dias, tipo, comp: comp ? 1 : 0, ...(hr ? { hIni: hr.inicio, hFim: hr.fim } : {}) })] },
    };
  }
  // consulta
  const mes = mesNaPergunta(t);
  const pal = palavrasDoNome(t.replace(/\batestados?\b/g, " "));
  const porId = new Map(cs.map((c) => [c.id, c]));
  if (pal.length && acharPorNome(pal, cs).length === 1) {
    const c = acharPorNome(pal, cs)[0];
    const ls = (await db.select().from(atestados).where(eq(atestados.colaboradorId, c.id))).sort((a, b) => String(iso(b.dataInicio)).localeCompare(String(iso(a.dataInicio))));
    return { titulo: `Atestados de ${nomeBonito(c.nome)}`, texto: ls.length ? `${ls.length} atestado(s):` : "Nenhum atestado registrado.", tabela: ls.length ? { colunas: ["Início", "Fim", "Dias", "Tipo"], linhas: ls.slice(0, 20).map((a) => [br(a.dataInicio), br(a.dataFim), String(a.diasAfastamento), String(a.tipo ?? "")]) } : undefined };
  }
  const m = mes ?? new Date().getMonth() + 1, ano = new Date().getFullYear();
  const ini = `${ano}-${String(m).padStart(2, "0")}-01`, fim = new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10);
  const ls = await db.select().from(atestados).where(and(lte(atestados.dataInicio, fim as any), gte(atestados.dataFim, ini as any)));
  const linhasA = ls.map((a) => [nomeBonito(porId.get(a.colaboradorId)?.nome ?? "?"), porId.get(a.colaboradorId)?.empresa ?? "", br(a.dataInicio), br(a.dataFim), String(a.diasAfastamento), String(a.tipo ?? ""), String(a.tipoAfastamento ?? "")]);
  return {
    texto: ls.length ? `${ls.length} atestado(s) em ${MESES_BR[m - 1]}:` : `Nenhum atestado em ${MESES_BR[m - 1]}.`,
    tabela: ls.length ? { colunas: ["Colaborador", "Empresa", "Início", "Fim", "Dias", "Tipo", "Afastamento"], linhas: linhasA } : undefined,
    planilha: /\b(relatorio|baix\w*|excel)\b/.test(t) ? { arquivo: `Atestados_${MESES_BR[m - 1]}_${ano}_${hoje()}.xlsx`, titulo: `Atestados de ${MESES_BR[m - 1]}/${ano}`, colunas: ["Colaborador", "Empresa", "Início", "Fim", "Dias", "Tipo", "Afastamento"], linhas: linhasA } : undefined,
  };
}

// ── 5. Abonos (máx. 2 dias por ano) ──
async function cmdAbono(t: string, cs: Colab[]): Promise<RespostaB1 | null> {
  if (!/\babonos?\b/.test(t)) return null;
  const ano = new Date().getFullYear();
  if (/\b(lanc|registr|coloc|inclu|dar|da)\w*\b/.test(t)) {
    const ds = datasDoTexto(t);
    if (!ds.length) return { texto: "Qual o dia do abono? Ex.: \"lançar abono do Igor Santos dia 15/12\"." };
    const p = pessoa(t, cs, [/\b(lanc|registr|coloc|inclu|dar|da)\w*\b/g, /\babonos?\b/g, /\b(de|do|da|dia|dias|e|em)\b/g]);
    if (p.erro) return p.erro;
    const c = p.c!;
    const anoRef = Number(ds[0].slice(0, 4));
    const usado = await getSaldoAbonoPorColaborador(c.id, anoRef);
    const dias = Math.min(2, ds.length);
    if (usado + dias > 2) return { texto: `${nomeBonito(c.nome)} já usou ${usado} dia(s) de abono em ${anoRef}. O limite é 2 por ano.` };
    return {
      titulo: `Lançar abono de ${nomeBonito(c.nome)}`, texto: `Já usados em ${anoRef}: ${usado} de 2. Nada foi gravado ainda.`,
      acao: { tipo: "abono" as any, titulo: "Novo abono", colunas: ["Colaborador", "Data(s)", "Dias"], itens: [item(c, [nomeBonito(c.nome), ds.slice(0, 2).map(br).join(" e "), String(dias)], { data1: ds[0], data2: ds[1] ?? null, dias, ano: anoRef })] },
    };
  }
  const db = (await getDb())!;
  const pal = palavrasDoNome(t.replace(/\babonos?\b/g, " "));
  const a = acharPorNome(pal, cs);
  if (pal.length && a.length === 1) {
    const c = a[0];
    const ls = await db.select().from(abonos).where(eq(abonos.colaboradorId, c.id));
    const usado = ls.filter((x) => x.anoReferencia === ano).reduce((s, x) => s + (x.diasAbonados ?? 0), 0);
    return { titulo: `Abonos de ${nomeBonito(c.nome)}`, texto: `Em ${ano}: ${usado} de 2 dias usados.`, tabela: ls.length ? { colunas: ["Ano", "Data", "Dias"], linhas: ls.map((x) => [String(x.anoReferencia), br(x.dataAbono), String(x.diasAbonados)]) } : undefined };
  }
  const porId = new Map(cs.map((c) => [c.id, c]));
  // Por mês: "abonos de setembro", "quantas pessoas tiraram abono em setembro"
  const mesAb = mesNaPergunta(t);
  if (mesAb) {
    const hojeD = new Date();
    const anoM = /\b(20\d\d)\b/.exec(t) ? Number(/\b(20\d\d)\b/.exec(t)![1]) : mesAb > hojeD.getMonth() + 1 ? ano - 1 : ano;
    const todos = await db.select().from(abonos);
    const doMes = todos.filter((x) => diasNoMes(x, anoM, mesAb) > 0).sort((x, y) => String(x.dataAbono).localeCompare(String(y.dataAbono)));
    const pessoas = new Set(doMes.map((x) => x.colaboradorId)).size;
    const dias = doMes.reduce((s, x) => s + diasNoMes(x, anoM, mesAb), 0);
    const linhasM = doMes.map((x) => [nomeBonito(porId.get(x.colaboradorId)?.nome ?? "?"), porId.get(x.colaboradorId)?.empresa ?? "", diasDoAbono(x).map(br).join(" e "), String(diasNoMes(x, anoM, mesAb))]);
    const nomeMes = MESES_BR[mesAb - 1].charAt(0).toUpperCase() + MESES_BR[mesAb - 1].slice(1);
    return {
      titulo: `Abonos de ${nomeMes}/${anoM}`,
      texto: pessoas ? `${pessoas} pessoa(s) tiraram abono em ${nomeMes.toLowerCase()}/${anoM}, somando ${dias} dia(s).` : `Ninguém tirou abono em ${nomeMes.toLowerCase()}/${anoM}.`,
      tabela: doMes.length ? { colunas: ["Colaborador", "Empresa", "Data(s)", "Dias no mês"], linhas: linhasM } : undefined,
      planilha: /\b(relatorio|baix\w*|excel)\b/.test(t) ? { arquivo: `Abonos_${nomeMes}_${anoM}_${hoje()}.xlsx`, titulo: `Abonos de ${nomeMes}/${anoM}`, colunas: ["Colaborador", "Empresa", "Data(s)", "Dias no mês"], linhas: linhasM } : undefined,
    };
  }
  const ls = await db.select().from(abonos).where(eq(abonos.anoReferencia, ano));
  const linhasB = ls.map((x) => [nomeBonito(porId.get(x.colaboradorId)?.nome ?? "?"), porId.get(x.colaboradorId)?.empresa ?? "", br(x.dataAbono), String(x.diasAbonados)]);
  return {
    texto: `${ls.length} abono(s) em ${ano}:`,
    tabela: ls.length ? { colunas: ["Colaborador", "Empresa", "Data", "Dias"], linhas: linhasB } : undefined,
    planilha: /\b(relatorio|baix\w*|excel)\b/.test(t) ? { arquivo: `Abonos_${ano}_${hoje()}.xlsx`, titulo: `Abonos ${ano}`, colunas: ["Colaborador", "Empresa", "Data", "Dias"], linhas: linhasB } : undefined,
  };
}

// ── 6. Exames periódicos ──
async function cmdExame(t: string, cs: Colab[]): Promise<RespostaB1 | null> {
  if (!/\bexames?\b|\baso\b/.test(t)) return null;
  const ano = Number(/\b(20\d{2})\b/.exec(t)?.[1] ?? new Date().getFullYear());
  if (/\b(registr|lanc|marc|coloc|inform)\w*\b/.test(t)) {
    const ds = datasDoTexto(t);
    const p = pessoa(t, cs, [/\b(registr|lanc|marc|coloc|inform)\w*\b/g, /\b(exames?|aso|periodicos?|fez|realizou|de|do|da|dia|em)\b/g]);
    if (p.erro) return p.erro;
    const c = p.c!;
    const data = ds[0] ?? hoje();
    return {
      titulo: `Registrar exame periódico de ${nomeBonito(c.nome)}`, texto: "Nada foi gravado ainda.",
      acao: { tipo: "exame" as any, titulo: "Exame realizado", colunas: ["Colaborador", "Ano", "Data do exame"], itens: [item(c, [nomeBonito(c.nome), data.slice(0, 4), br(data)], { ano: Number(data.slice(0, 4)), data })] },
    };
  }
  const rows = await getExamesPeriodicos(ano);
  const ativos = rows.filter((r) => r.status === "ativo");
  const pal = palavrasDoNome(t.replace(/\b(exames?|aso|periodicos?|20\d{2})\b/g, " "));
  const a = acharPorNome(pal, cs);
  if (pal.length && a.length === 1) {
    const r = rows.find((x) => x.colaboradorId === a[0].id);
    return { titulo: `Exame periódico de ${nomeBonito(a[0].nome)} (${ano})`, texto: r?.realizou ? `Realizado em ${br(r.dataExame)}.` : r?.aguardando ? `Ainda não tem 1 ano de empresa. Pode fazer o exame periódico a partir de ${br(r.primeiroExame)}.` : `Ainda não realizou o exame de ${ano}.` };
  }
  if (/\b(venc\w*|atrasad\w*)\b/.test(t)) {
    // Mesmo critério da página Pendências: vencidos ou vencendo nos próximos 30 dias
    const iso = (d: unknown) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? "").slice(0, 10));
    const lista = ativos.filter((r: any) => r.statusExame === "vencido" || r.statusExame === "a_vencer")
      .sort((a: any, b: any) => iso(a.proximoExame).localeCompare(iso(b.proximoExame)));
    return {
      titulo: "Exames periódicos vencidos ou vencendo (30 dias)",
      texto: lista.length ? `${lista.length} colaborador(es):` : "Nenhum exame vencido ou vencendo nos próximos 30 dias.",
      tabela: lista.length ? { colunas: ["Colaborador", "Empresa", "Situação", "Próximo exame"], linhas: lista.map((r: any) => [nomeBonito(r.colaboradorNome), r.empresaNome, r.statusExame === "vencido" ? "Vencido" : "Vencendo", br(iso(r.proximoExame))]) } : undefined,
      sugestoes: ["Exames periódicos pendentes"],
    };
  }
  const feitos = ativos.filter((r) => r.realizou), pend = ativos.filter((r) => !r.realizou && !r.aguardando);
  const aguard = ativos.filter((r) => r.aguardando);
  return {
    titulo: `Exames periódicos ${ano}`, texto: `${feitos.length} realizados · ${pend.length} pendentes${aguard.length ? ` · ${aguard.length} com menos de 1 ano de empresa (ainda não precisam)` : ""} (ativos).`,
    tabela: pend.length ? { colunas: ["Pendente", "Empresa", "Setor"], linhas: pend.map((r) => [nomeBonito(r.colaboradorNome), r.empresaNome, r.setorNome ?? ""]) } : undefined,
    planilha: /\b(relatorio|baix\w*|excel)\b/.test(t) ? { arquivo: `Exames_periodicos_${ano}_${hoje()}.xlsx`, titulo: `Exames periódicos ${ano}`, colunas: ["Colaborador", "Empresa", "Setor", "Realizou", "Data do exame", "Observações"], linhas: ativos.map((r) => [nomeBonito(r.colaboradorNome), r.empresaNome, r.setorNome ?? "", r.realizou ? "Sim" : r.aguardando ? `Aguardando 1 ano (a partir de ${br(r.primeiroExame)})` : "Não", br(r.dataExame), r.observacoes ?? ""]) } : undefined,
  };
}

// ── 7. Totais do mês ──
async function cmdTotais(t: string, cs: Colab[]): Promise<RespostaB1 | null> {
  if (!/\b(quanto|total|totais|gasto|gasta|gastamos|gastam|gastando|custo|custa|custam|soma)\b/.test(t)) return null;
  // Se a pergunta cita uma pessoa, é sobre ela (ex.: "quanto o Igor paga de plano") — não é total geral
  const pal = palavrasDoNome(t.replace(/\b(quanto|total|totais|gasto|gasta|gastamos|gastam|gastando|custo|custa|custam|soma|paga|pagamos|empresa|mes|mensal|com|no|na|de|do|da|plano|saude|odonto|odontologico|seguro|vida|vr|vt|vale)\b/g, " "));
  if (pal.length && acharPorNome(pal, cs).length) return null;
  const ativos = cs.filter((c) => c.status === "ativo");
  const linhas: { rotulo: string; valor: string }[] = [];
  const quer = (re: RegExp) => re.test(t) || !/\b(seguro|odonto|plano|saude|vr|vt|vale)\b/.test(t);
  const mes = mesNaPergunta(t) ?? new Date().getMonth() + 1, ano = new Date().getFullYear();
  if (quer(/\bvr\b|\bvt\b|\bvale\b/)) {
    const p = await getPlanilhaVRVT(ano, mes);
    const s = (k: keyof (typeof p.setores)[number]) => p.setores.reduce((a, x) => a + Number(x[k] ?? 0), 0);
    linhas.push({ rotulo: `VR de ${MESES_BR[mes - 1]}`, valor: `${reais(s("totalGeralVR"))} (desconto do colaborador ${reais(s("totalDescontoVR"))})` });
    linhas.push({ rotulo: `VT de ${MESES_BR[mes - 1]}`, valor: `${reais(s("totalGeralVT"))}${s("totalAuxilioVeiculo") ? ` + auxílio veículo ${reais(s("totalAuxilioVeiculo"))}` : ""}` });
  }
  if (quer(/\bseguro\b/)) {
    let tot = 0, emp = 0;
    for (const c of ativos) if (c.temSeguroVida) { const v = Number(String(c.valorSeguroVida ?? c.seguroEmpresa ?? "0").replace(",", ".")); tot += v; emp += metadeEmpresa(v); }
    linhas.push({ rotulo: "Seguro de vida (mês)", valor: `${reais(tot)} — empresa ${reais(emp)} · colaboradores ${reais(tot - emp)}` });
  }
  if (quer(/\bodonto/)) {
    const db = (await getDb())!;
    const o = await db.select({ tipo: planoOdontologico.tipo, valor: planoOdontologico.valor }).from(planoOdontologico).where(eq(planoOdontologico.ativo, true));
    const tot = o.reduce((a, x) => a + Number(x.valor ?? 0), 0), emp = o.filter((x) => x.tipo === "T").length * 6.95;
    linhas.push({ rotulo: "Odontológico (mês)", valor: `${reais(tot)} — empresa ${reais(emp)} · colaboradores ${reais(tot - emp)}` });
  }
  if (quer(/\bplano|saude\b/) && !/\bodonto/.test(t)) {
    let tot = 0, emp = 0;
    const { carregarDadosPlanos } = await import("./planosColaborador");
    const dados = await carregarDadosPlanos();
    const ps = await Promise.all(ativos.map((c) => planosDoColaborador(c.id, { dados, colab: { id: c.id, nome: c.nome, cpf: c.cpf } }).catch(() => null)));
    for (const p of ps) if (p?.saude) { tot += p.saude.total.valor; emp += p.saude.total.empresaPaga; }
    linhas.push({ rotulo: "Plano de saúde (mês)", valor: `${reais(tot)} — empresa ${reais(emp)} · colaboradores ${reais(tot - emp)}` });
  }
  return { titulo: "Totais", texto: "Valores atuais do sistema:", linhas };
}

export async function tentarBloco1(texto: string, cs: Colab[]): Promise<RespostaB1 | null> {
  const t = normalizar(texto);
  return (await cmdFerias(t, cs)) ?? (await cmdAtestado(t, cs)) ?? (await cmdAbono(t, cs)) ?? (await cmdExame(t, cs))
    ?? cmdStatus(t, cs) ?? (await cmdEditar(texto, t, cs)) ?? (await cmdTotais(t, cs));
}

/** Executa um item confirmado (chamado pelo juliaAcao.executar). */
export async function executarBloco1(tipo: string, id: number, d: Record<string, string | number | null>, ctx: any): Promise<void> {
  const db = (await getDb())!;
  const [c] = await db.select().from((await import("../drizzle/schema")).colaboradores).where(eq((await import("../drizzle/schema")).colaboradores.id, id));
  if (!c) throw new Error("colaborador não encontrado");
  if (tipo === "editar") {
    await updateColaborador(id, { [String(d.campo)]: d.valor } as any);
  } else if (tipo === "status") {
    await toggleStatusColaborador(id, d.status === "inativo" ? "inativo" : "ativo", d.data ? String(d.data) : null);
    if (d.status === "inativo") {
      const { inativarPlanoDoColaborador } = await import("./planoSaudeExclusao"); await inativarPlanoDoColaborador(id);
      const { updateSeguroVida } = await import("./db"); await updateSeguroVida(id, { temSeguroVida: false, valorSeguroVida: null });
      const { abrirChecklist } = await import("./desligamento");
      await abrirChecklist(id, d.data ? String(d.data) : null, (d.motivo as MotivoDesligamento | null) ?? null, null, ctx?.systemUser?.nome ?? null).catch(() => {});
    }
  } else if (tipo === "cancelarFerias") {
    await deleteHistoricoFerias(Number(d.historicoId), ctx.systemUser?.id ?? undefined, ctx.systemUser?.nome ?? undefined, String(d.motivo ?? "Cancelado pela Júlia"));
  } else if (tipo === "atestado") {
    const novo = await createAtestado({ colaboradorId: id, empresaId: c.empresaId, setorId: c.setorId, dataInicio: String(d.inicio) as any, dataFim: String(d.fim) as any, diasAfastamento: Number(d.dias), diasDescontar: Number(d.comp) ? 0 : null, tipoAfastamento: Number(d.comp) ? "comparecimento" : "integral", tipo: String(d.tipo) as any, observacao: "Lançado pela Júlia", createdByUserId: ctx.systemUser?.id ?? null, createdByNome: ctx.systemUser?.nome ?? null } as any);
    if (Number(d.comp) && d.hIni && d.hFim && novo?.id) {
      const { gravarHoras } = await import("./atestadoHoras");
      await gravarHoras(novo.id, { inicio: String(d.hIni), fim: String(d.hFim), local: null }, ctx.systemUser?.nome ?? null);
    }
  } else if (tipo === "abono") {
    const usado = await getSaldoAbonoPorColaborador(id, Number(d.ano));
    if (usado + Number(d.dias) > 2) throw new Error("limite de 2 dias de abono no ano");
    await createAbono({ colaboradorId: id, empresaId: c.empresaId, setorId: c.setorId, anoReferencia: Number(d.ano), dataAbono: String(d.data1) as any, ...(d.data2 ? { dataAbono2: String(d.data2) as any } : {}), diasAbonados: Number(d.dias), observacao: "Lançado pela Júlia", createdByUserId: ctx.systemUser?.id ?? null, createdByNome: ctx.systemUser?.nome ?? null } as any);
  } else if (tipo === "exame") {
    await upsertExamePeriodico(id, Number(d.ano), true, String(d.data));
  } else throw new Error("tipo desconhecido");
}
