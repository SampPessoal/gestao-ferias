// Júlia — relatórios em Excel e ficha do colaborador, baixados na hora (não alteram nada).
import { metadeEmpresa } from "../shared/seguroVida";
import { and, eq, gte, lte } from "drizzle-orm";
import { folgas, historicoFerias, planoOdontologico, planoSaude } from "../drizzle/schema";
import { getDb } from "./db";
import { acharPorNome, type Colab, mesNaPergunta, nomeBonito, normalizar, palavrasDoNome, pessoaCitada, type PlanilhaJulia, type RespostaJulia } from "./julia";
import { tipoVR } from "./juliaConhecimento";
import { examesDosAnos } from "./exameFerias";
import { situacaoExame, textoExame } from "../shared/examePeriodico";

const MESES_BR = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const iso = (d: unknown): string | null => { if (!d) return null; if (d instanceof Date) return d.toISOString().slice(0, 10); const s = String(d); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; };
const br = (d: unknown) => { const s = iso(d); return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : ""; };
const num = (v: unknown): number | null => { if (v == null || v === "") return null; const s = String(v); const n = Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s); return isFinite(n) ? n : null; };
const hojeIso = () => new Date().toISOString().slice(0, 10);
const arq = (partes: string[]) => `${partes.filter(Boolean).join("_").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9_-]+/g, "_")}_${hojeIso()}.xlsx`;
const anoDoMes = (mes: number) => { const h = new Date(); return mes < h.getMonth() + 1 - 6 ? h.getFullYear() + 1 : h.getFullYear(); };

const PREVIA = 25;
function pronto(p: PlanilhaJulia, extra = ""): RespostaJulia {
  const fmt = (v: string | number | null) => (v == null ? "" : typeof v === "number" && !Number.isInteger(v) ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v));
  return {
    titulo: p.titulo,
    texto: `${p.linhas.length ? `📥 Baixei o Excel “${p.arquivo}” com ${p.linhas.length} linha(s).${p.linhas.length > PREVIA ? ` Abaixo, as primeiras ${PREVIA}.` : ""}` : "Não há dados para esse relatório — gerei o arquivo vazio."}${extra}`,
    planilha: p,
    tabela: p.linhas.length ? { colunas: p.colunas, linhas: p.linhas.slice(0, PREVIA).map((l) => l.map(fmt)) } : undefined,
  };
}

function filtroEmpresa(t: string, cs: Colab[]): string | null {
  const emps = Array.from(new Set(cs.map((c) => c.empresa).filter(Boolean))) as string[];
  return emps.find((e) => new RegExp(`\\b${normalizar(e)}\\b`).test(t)) ?? null;
}

/** Relatórios da Júlia; "em PDF" no pedido troca o Excel por PDF (mesma tabela). */
export async function tentarRelatorio(pergunta: string, cs: Colab[]): Promise<RespostaJulia | null> {
  const r = await relatorioBase(pergunta, cs);
  if (r?.planilha && /\bpdf\b/.test(normalizar(pergunta))) {
    const arquivo = r.planilha.arquivo.replace(/\.xlsx$/i, ".pdf");
    r.planilha = { ...r.planilha, arquivo, formato: "pdf" };
    r.texto = (r.texto ?? "").replace(/o Excel “[^”]+”/, `o PDF “${arquivo}”`);
  }
  return r;
}

async function relatorioBase(pergunta: string, cs: Colab[]): Promise<RespostaJulia | null> {
  const t = normalizar(pergunta);

  // ── Ficha do colaborador ──
  if (/\bficha\b/.test(t) && !/\bcomo funciona\b|\bo que e\b/.test(t)) {
    const palavras = palavrasDoNome(t.replace(/\b(ficha|baixa|baixar|baixe|gera|gerar|gere|manda|mandar|mande|quero|em|pdf|word|docx|excel|xlsx|do|da|de|registro|empregado)\b/g, " "));
    const a = acharPorNome(palavras, cs);
    if (!palavras.length || !a.length) return { texto: palavras.length ? `Não encontrei "${palavras.join(" ")}".` : "De quem é a ficha? Ex.: \"ficha do João Vitor\"." };
    if (a.length > 1) return { texto: `Encontrei ${a.length} pessoas. Qual delas?`, sugestoes: a.slice(0, 6).map((c) => `Ficha do ${nomeBonito(c.nome)}`) };
    const c = a[0];
    const formato = /\b(word|docx)\b/.test(t) ? "docx" : /\b(excel|xlsx|planilha)\b/.test(t) ? "xlsx" : "pdf";
    return {
      titulo: `Ficha de ${nomeBonito(c.nome)}${c.status !== "ativo" ? " (desligado)" : ""}`,
      texto: `📥 Baixando a ficha em ${formato === "pdf" ? "PDF" : formato === "docx" ? "Word" : "Excel"}, com os dados atuais do cadastro.`,
      ficha: { colaboradorId: c.id, formato, nome: nomeBonito(c.nome) },
      sugestoes: [`Ficha do ${nomeBonito(c.nome)} em Word`, `Ficha do ${nomeBonito(c.nome)} em Excel`],
    };
  }

  if (!/\b(relatorios?|relacao|relacoes|listagem|exporta\w*|baix\w*|planilha (de|do|da|dos|das)|lista em excel|excel)\b/.test(t)) return null;
  if (/\b(como funciona|o que e|para que serve|explica\w*)\b/.test(t)) return null; // "como funciona a Relação de Férias" é explicação da página
  if (/\b(exames?|aso|atestados?|abonos?|bonus|indicac\w*|auxilios?|movimenta\w*)\b/.test(t)) return null; // relatórios próprios nos Blocos 1 e 3
  // Pergunta sobre UMA pessoa ("qual o plano odonto do João Vitor Prates") não é relação geral
  if (!/\bficha\b/.test(t) && pessoaCitada(t, cs)) return null;
  const emp = filtroEmpresa(t, cs);
  const sufEmp = emp ? ` da ${emp}` : "";
  const daEmp = (c: Colab) => !emp || c.empresa === emp;
  const ativos = cs.filter((c) => c.status === "ativo" && daEmp(c));
  const mes = mesNaPergunta(t);
  const db = (await getDb())!;

  if (/aniversari/.test(t)) {
    const m = mes ?? new Date().getMonth() + 1, ano = anoDoMes(m);
    const l = ativos.filter((c) => iso(c.dataNascimento)?.slice(5, 7) === String(m).padStart(2, "0"))
      .sort((a, b) => iso(a.dataNascimento)!.slice(8).localeCompare(iso(b.dataNascimento)!.slice(8)) || a.nome.localeCompare(b.nome));
    return pronto({ arquivo: arq(["Aniversariantes", MESES_BR[m - 1], emp ?? ""]), titulo: `Aniversariantes de ${MESES_BR[m - 1]}${sufEmp}`,
      colunas: ["Dia", "Nome", "Data de nascimento", "Completa (anos)", "Empresa", "Setor"],
      linhas: l.map((c) => { const d = iso(c.dataNascimento)!; return [Number(d.slice(8, 10)), nomeBonito(c.nome), br(d), ano - Number(d.slice(0, 4)), c.empresa, c.setor]; }) });
  }
  if (/\bfolgas?\b/.test(t)) {
    const m = mes ?? new Date().getMonth() + 1, ano = anoDoMes(m);
    const ini = `${ano}-${String(m).padStart(2, "0")}-01`, fim = new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10);
    let fs: (typeof folgas.$inferSelect)[] = [];
    try { fs = await db.select().from(folgas).where(and(lte(folgas.dataInicio, fim), gte(folgas.dataFim, ini))); } catch { /* tabela ausente */ }
    const porId = new Map(cs.map((c) => [c.id, c]));
    const rot = (f: typeof fs[number]) => (f.tipo === "compensatoria" ? "Compensatória" : f.tipo === "normal" ? "Normal" : f.titulo || "Outros");
    const l = fs.filter((f) => porId.has(f.colaboradorId) && daEmp(porId.get(f.colaboradorId)!)).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));
    return pronto({ arquivo: arq(["Folgas", MESES_BR[m - 1], String(ano), emp ?? ""]), titulo: `Folgas de ${MESES_BR[m - 1]}/${ano}${sufEmp}`,
      colunas: ["Colaborador", "Empresa", "Setor", "De", "Até", "Dias", "Tipo", "Motivo", "Registrado por"],
      linhas: l.map((f) => { const c = porId.get(f.colaboradorId)!; return [nomeBonito(c.nome), c.empresa, c.setor, br(f.dataInicio), br(f.dataFim), f.dias, rot(f), f.motivo ?? "", f.registradoPor ?? ""]; }) });
  }
  if (/\bferias\b/.test(t) && /\b(saldos?|vencend|vencid|limite|vencimento|periodo)\b/.test(t)) {
    const l = ativos.slice().sort((a, b) => String(iso(a.dataLimite) ?? "9").localeCompare(String(iso(b.dataLimite) ?? "9")));
    return pronto({ arquivo: arq(["Saldo_de_ferias", emp ?? ""]), titulo: `Saldo de férias${sufEmp}`,
      colunas: ["Colaborador", "Empresa", "Setor", "Admissão", "Período aquisitivo", "Vencimento", "Data limite", "Saldo (dias)"],
      linhas: l.map((c) => [nomeBonito(c.nome), c.empresa, c.setor, br(c.admissao), br(c.periodoAquisitivo), br(c.vencimento), br(c.dataLimite), c.saldo]) });
  }
  if (/\bferias\b/.test(t)) {
    const m = mes ?? new Date().getMonth() + 1, ano = anoDoMes(m);
    const ini = `${ano}-${String(m).padStart(2, "0")}-01`, fim = new Date(Date.UTC(ano, m, 0)).toISOString().slice(0, 10);
    const lanc = await db.select().from(historicoFerias).where(and(lte(historicoFerias.dataSaida, fim as any), gte(historicoFerias.dataRetorno, ini as any)));
    const porId = new Map(cs.map((c) => [c.id, c]));
    const l = lanc.filter((x) => porId.get(x.colaboradorId)?.status === "ativo" && daEmp(porId.get(x.colaboradorId)!)).sort((a, b) => String(iso(a.dataSaida)).localeCompare(String(iso(b.dataSaida))));
    // Exame periódico: um por ano; feito no ano das férias (antes ou depois) = "Sim"
    const anosEx = Array.from(new Set(l.map((x) => Number(String(iso(x.dataSaida)).slice(0, 4))).filter((a) => a > 2000)));
    let ex: Awaited<ReturnType<typeof examesDosAnos>> = { exames: [], isentos: [] };
    try { if (anosEx.length) ex = await examesDosAnos(anosEx); } catch { /* sem exames */ }
    const isentos = new Set(ex.isentos);
    return pronto({ arquivo: arq(["Ferias", MESES_BR[m - 1], String(ano), emp ?? ""]), titulo: `Férias de ${MESES_BR[m - 1]}/${ano}${sufEmp}`,
      colunas: ["Colaborador", "Empresa", "Setor", "Saída", "Último dia", "Retorno", "Dias gozados", "Dias vendidos", "Período", "Exame periódico"],
      linhas: l.map((x) => { const c = porId.get(x.colaboradorId)!; return [nomeBonito(c.nome), c.empresa, c.setor, br(x.dataSaida), br(x.dataFim), br(x.dataRetorno), x.diasGozados, x.diasVendidos ?? 0, x.periodoRef ?? "", textoExame(situacaoExame(ex.exames, isentos, x.colaboradorId, iso(x.dataSaida)))]; }) });
  }
  if (/\bseguro\b/.test(t)) {
    const l = ativos.filter((c) => c.temSeguroVida);
    return pronto({ arquivo: arq(["Seguro_de_vida", emp ?? ""]), titulo: `Seguro de vida${sufEmp}`,
      colunas: ["Colaborador", "Empresa", "Setor", "Valor", "Empresa paga", "Colaborador paga"],
      linhas: l.map((c) => { const v = num(c.valorSeguroVida) ?? num(c.seguroEmpresa); const e = v != null ? metadeEmpresa(v) : null; return [nomeBonito(c.nome), c.empresa, c.setor, v, e, v != null && e != null ? Math.round((v - e) * 100) / 100 : null]; }) });
  }
  // Planos: todos, só dependentes ou só titulares ("relação dos dependentes do odonto")
  const soDep = /\bdependentes?\b/.test(t), soTit = /\btitulares?\b/.test(t) && !soDep;
  const recorte = soDep ? " — dependentes" : soTit ? " — titulares" : "";
  const nomeL = (n: string) => nomeBonito(n.replace(/\d+/g, " ").replace(/\s+/g, " ").trim());
  if ((soDep || soTit) && !/\bodonto|\bodontoprev\b|\bplanos?\b|\bsaude\b|\bamil\b|\bficha\b/.test(t)) {
    return { texto: `${soDep ? "Dependentes" : "Titulares"} de onde?`, sugestoes: soDep
      ? ["Relação dos dependentes do odonto", "Relação dos dependentes do plano de saúde", "Dependentes do Fulano (ficha)"]
      : ["Relação dos titulares do odonto", "Relação dos titulares do plano de saúde"] };
  }
  if (/\bodonto|\bodontoprev\b/.test(t)) {
    const l = await db.select().from(planoOdontologico).where(eq(planoOdontologico.ativo, true));
    const titularDe = new Map(l.filter((x) => x.tipo === "T").map((x) => [x.numeroOdontoprev, x.nome]));
    const f = l.filter((x) => (!emp || x.empresa === emp) && (!soDep || x.tipo === "D") && (!soTit || x.tipo === "T"))
      .sort((a, b) => String(a.empresa).localeCompare(String(b.empresa)) || String(a.titularNumeroOdontoprev ?? a.numeroOdontoprev).localeCompare(String(b.titularNumeroOdontoprev ?? b.numeroOdontoprev)) || (a.tipo === "T" ? -1 : 1));
    if (soDep) return pronto({ arquivo: arq(["Odonto_dependentes", emp ?? ""]), titulo: `Plano odontológico${recorte}${sufEmp}`,
      colunas: ["Empresa", "Dependente", "Parentesco", "Titular", "Nº OdontoPrev", "Nº do titular", "Plano", "Valor"],
      linhas: f.map((x) => [x.empresa, nomeL(x.nome), x.parentesco ?? "", nomeL(titularDe.get(x.titularNumeroOdontoprev ?? "") ?? "—"), x.numeroOdontoprev, x.titularNumeroOdontoprev ?? "", x.plano, num(x.valor)]) });
    return pronto({ arquivo: arq([soTit ? "Odonto_titulares" : "Plano_odontologico", emp ?? ""]), titulo: `Plano odontológico${recorte}${sufEmp}`,
      colunas: ["Empresa", "Tipo", "Nome", "Nº OdontoPrev", "Nº do titular", "Parentesco", "Plano", "Valor"],
      linhas: f.map((x) => [x.empresa, x.tipo === "T" ? "Titular" : "Dependente", nomeL(x.nome), x.numeroOdontoprev, x.titularNumeroOdontoprev ?? "", x.parentesco ?? "", x.plano, num(x.valor)]) });
  }
  if (/\bplanos?\b|\bsaude\b|\bamil\b/.test(t)) {
    const l = await db.select().from(planoSaude).where(eq(planoSaude.ativo, true));
    const titularDe = new Map(l.filter((x) => x.tipo === "T").map((x) => [x.numeroBeneficiario, x.nome]));
    const f = l.filter((x) => (!emp || x.empresa === emp) && (!soDep || x.tipo === "D") && (!soTit || x.tipo === "T"))
      .sort((a, b) => String(a.empresa).localeCompare(String(b.empresa)) || String(a.titularNumeroBeneficiario ?? a.numeroBeneficiario).localeCompare(String(b.titularNumeroBeneficiario ?? b.numeroBeneficiario)) || (a.tipo === "T" ? -1 : 1));
    if (soDep) return pronto({ arquivo: arq(["Plano_de_saude_dependentes", emp ?? ""]), titulo: `Plano de saúde (AMIL)${recorte}${sufEmp}`,
      colunas: ["Empresa", "Dependente", "Parentesco", "Titular", "Nº beneficiário", "Nº do titular", "Plano", "Idade", "Mensalidade"],
      linhas: f.map((x) => [x.empresa, nomeL(x.nome), x.tipoDepend ?? "", nomeL(titularDe.get(x.titularNumeroBeneficiario ?? "") ?? "—"), x.numeroBeneficiario, x.titularNumeroBeneficiario ?? "", x.plano, x.idade, num(x.mensalidade)]) });
    return pronto({ arquivo: arq([soTit ? "Plano_de_saude_titulares" : "Plano_de_saude", emp ?? ""]), titulo: `Plano de saúde (AMIL)${recorte}${sufEmp}`,
      colunas: ["Empresa", "Tipo", "Nome", "Nº beneficiário", "Nº do titular", "Plano", "Idade", "Mensalidade"],
      linhas: f.map((x) => [x.empresa, x.tipo === "T" ? "Titular" : "Dependente", nomeL(x.nome), x.numeroBeneficiario, x.titularNumeroBeneficiario ?? "", x.plano, x.idade, num(x.mensalidade)]) });
  }
  if (/\bvr\b|\bvt\b|\bvale\b|\bbeneficios?\b/.test(t)) {
    const rot = { clt: "CLT (por dia)", estagiario: "Estagiário (por dia)", mensal: "Mensal fixo", sem: "Sem VR" } as const;
    return pronto({ arquivo: arq(["VR_VT", emp ?? ""]), titulo: `VR e VT${sufEmp}`,
      colunas: ["Colaborador", "Empresa", "Setor", "Tipo de VR", "VR", "VT", "Tipo de VT"],
      linhas: ativos.slice().sort((a, b) => String(a.empresa).localeCompare(String(b.empresa)) || a.nome.localeCompare(b.nome)).map((c) => {
        const vt = num(c.valorVT); return [nomeBonito(c.nome), c.empresa, c.setor, rot[tipoVR(c)], num(c.valorVR), vt, vt == null || vt === 0 ? "Sem VT" : vt >= 100 ? "Fixo mensal" : "Por dia"];
      }) });
  }
  // Colaboradores (padrão)
  const desl = /\b(desligad\w*|inativ\w*|demitid\w*)\b/.test(t), ativ = /\bativos?\b/.test(t);
  const situacao = desl && ativ ? "todos" : desl ? "desligados" : "ativos";
  const lista = cs.filter((c) => daEmp(c) && (situacao === "todos" || (situacao === "ativos" ? c.status === "ativo" : c.status !== "ativo")))
    .sort((a, b) => String(a.empresa).localeCompare(String(b.empresa)) || a.nome.localeCompare(b.nome));
  const nomeSit = situacao === "todos" ? "ativos e desligados" : situacao;
  return pronto({ arquivo: arq(["Colaboradores", situacao, emp ?? ""]), titulo: `Colaboradores ${nomeSit}${sufEmp}`,
    colunas: ["Nome", "Empresa", "Setor", "Cargo", "CPF", "Nascimento", "Admissão", "Situação", ...(situacao !== "ativos" ? ["Desligamento"] : []), "Celular", "E-mail", "VR", "VT", "Seguro de vida"],
    linhas: lista.map((c) => [nomeBonito(c.nome), c.empresa, c.setor, c.cargo ?? "", c.cpf ?? "", br(c.dataNascimento), br(c.admissao), c.status === "ativo" ? "Ativo" : "Desligado", ...(situacao !== "ativos" ? [br(c.dataDemissao)] : []), c.celular ?? "", c.emailCorporativo ?? "", num(c.valorVR), num(c.valorVT), c.temSeguroVida ? "Sim" : "Não"]) },
    situacao === "ativos" && !ativ ? " (considerei só os ativos; peça \"desligados\" ou \"ativos e desligados\" se quiser os outros)" : "");
}
