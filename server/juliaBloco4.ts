// Júlia — Bloco 4: folgas (editar/excluir), dependentes da ficha, setores, feriados e usuários do sistema.
// Alterações sempre com prévia + Confirmar. Senhas e criação de usuário ficam só na tela Cadastros.
import { and, eq } from "drizzle-orm";
import { dependentes, empresas, feriados, folgas, setores, systemUsers } from "../drizzle/schema";
import { countSystemAdmins, createFeriado, createSetor, deleteFeriado, getDb, getSystemUserById, updateSetor, updateSystemUser } from "./db";
import { diasEntre } from "./folgas";
import { acharPorNome, type Colab, mesNaPergunta, nomeBonito, normalizar, palavrasDoNome, type RespostaJulia } from "./julia";
import type { AcaoJulia } from "./juliaComandos";
import { datasDoTexto } from "./juliaBloco1";

type R4 = RespostaJulia & { acao?: AcaoJulia };
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const iso = (d: unknown): string | null => { if (!d) return null; if (d instanceof Date) return d.toISOString().slice(0, 10); const s = String(d); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; };
const br = (d: unknown) => { const s = iso(d); return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—"; };
const hoje = () => new Date().toISOString().slice(0, 10);
const limpar = (t: string, res: RegExp[]) => { let s = t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ").replace(/\b\d{5,}\b/g, " "); for (const r of res) s = s.replace(r, " "); return palavrasDoNome(s); };
function pessoa(palavras: string[], cs: Colab[]): { c?: Colab; erro?: R4 } {
  const a = acharPorNome(palavras, cs);
  if (!palavras.length || !a.length) return { erro: { texto: palavras.length ? `Não encontrei "${palavras.join(" ")}".` : "De quem? Diga o nome." } };
  if (a.length > 1) return { erro: { texto: `Encontrei ${a.length}: ${a.slice(0, 6).map((c) => nomeBonito(c.nome)).join(", ")}. Use o nome completo.` } };
  return { c: a[0] };
}
const PARENT: [RegExp, string, string][] = [[/\bfilho\b/, "filho", "Filho"], [/\bfilha\b/, "filha", "Filha"], [/\b(conjuge|esposa|esposo|marido|mulher|companheir[oa])\b/, "conjuge", "Cônjuge"], [/\bentead[oa]\b/, "enteado", "Enteado(a)"]];

// ── Folgas: editar e excluir ──
async function cmdFolgas(t: string, cs: Colab[]): Promise<R4 | null> {
  if (!/\bfolgas?\b/.test(t)) return null;
  const excluir = /\b(exclu|apag|remov|cancel|delet)\w*\b/.test(t);
  const editar = /\b(mud|alter|troc|remarc|pass)\w*\b/.test(t) && /\bpara\b/.test(t);
  if (!excluir && !editar) return null;
  const p = pessoa(limpar(t.split(/\bpara\b/)[0], [/\b(excluir|exclui|exclua|apagar|apaga|remover|remove|cancelar|cancela|deletar|mudar|muda|mude|alterar|altera|trocar|troca|remarcar|remarca|passar|passa|folgas?|a|o|do|da|de|dia|em|no)\b/g]), cs);
  if (p.erro) return p.erro;
  const c = p.c!;
  const db = (await getDb())!;
  const fs = await db.select().from(folgas).where(eq(folgas.colaboradorId, c.id));
  const ds = datasDoTexto(t);
  const antes = editar ? (ds.length >= 2 ? ds[0] : null) : ds[0] ?? null;
  const cand = antes ? fs.filter((f) => f.dataInicio <= antes && f.dataFim >= antes) : fs.filter((f) => f.dataFim >= hoje()).sort((a, b) => a.dataInicio.localeCompare(b.dataInicio));
  if (!cand.length) return { texto: antes ? `Não achei folga de ${nomeBonito(c.nome)} em ${br(antes)}.` : `${nomeBonito(c.nome)} não tem folga futura. Diga a data da folga.` };
  if (cand.length > 1) return { texto: `${nomeBonito(c.nome)} tem ${cand.length} folgas: ${cand.map((f) => br(f.dataInicio)).join(", ")}. Diga qual (pela data).` };
  const f = cand[0];
  const rot = f.tipo === "compensatoria" ? "Compensatória" : f.tipo === "normal" ? "Normal" : f.titulo || "Outros";
  if (excluir) return {
    titulo: `Excluir folga de ${nomeBonito(c.nome)}`, texto: "Nada foi gravado ainda.",
    acao: { tipo: "folgaExcluir" as any, titulo: "Excluir folga", colunas: ["Colaborador", "Data", "Dias", "Tipo"], itens: [{ id: f.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), f.dataInicio === f.dataFim ? br(f.dataInicio) : `${br(f.dataInicio)} a ${br(f.dataFim)}`, String(f.dias), rot], dados: {} }] },
  };
  const novas = ds.slice(antes ? 1 : 0);
  if (!novas.length) return { texto: "Para qual dia? Ex.: \"mudar a folga do Igor de 05/12 para 06/12\"." };
  const ini = novas[0], fim = novas[1] && novas[1] >= ini ? novas[1] : ini;
  return {
    titulo: `Remarcar folga de ${nomeBonito(c.nome)}`, texto: "Nada foi gravado ainda.",
    acao: { tipo: "folgaEditar" as any, titulo: "Remarcar folga", colunas: ["Colaborador", "Era", "Passa a ser", "Tipo"], itens: [{ id: f.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), f.dataInicio === f.dataFim ? br(f.dataInicio) : `${br(f.dataInicio)} a ${br(f.dataFim)}`, ini === fim ? br(ini) : `${br(ini)} a ${br(fim)}`, rot], dados: { inicio: ini, fim } }] },
  };
}

// ── Dependentes da ficha (Registro de Empregado) ──
async function cmdDependentes(texto: string, t: string, cs: Colab[]): Promise<R4 | null> {
  if (!/\bdependentes?\b/.test(t) || /\b(plano|saude|amil|odonto\w*)\b/.test(t)) return null;
  const db = (await getDb())!;
  const incluir = /\b(cadastr|inclu|adicion|coloc|lanc)\w*\b/.test(t), excluir = /\b(exclu|remov|tir|apag)\w*\b/.test(t);
  if (incluir) {
    const m = /\bdependente\s+(.+?)[,\s]+(?:como\s+)?(filh[oa]|conjuge|esposa|esposo|marido|mulher|companheir[oa]|entead[oa])\s+(?:do|da|de)\s+(.+?)(?:\s*,|\s+nascid[oa]|\s+cpf|$)/.exec(t);
    if (!m) return { texto: "Diga assim: \"cadastrar dependente Maria Silva, filha do Igor Santos, nascida em 10/05/2015, CPF 12345678901\"." };
    const p = pessoa(palavrasDoNome(m[3]), cs.filter((c) => c.status === "ativo"));
    if (p.erro) return p.erro;
    const c = p.c!;
    const par = PARENT.find(([re]) => re.test(m[2])) ?? [/x/, "outro", "Outro"];
    const nasc = /\b\d{1,2}\/\d{1,2}\/\d{4}\b/.test(t) ? datasDoTexto(t)[0] : null;
    const cpf = (/\bcpf\s*:?\s*([\d.\-]{11,14})/.exec(texto.toLowerCase())?.[1] ?? "").replace(/\D/g, "");
    if (cpf && cpf.length !== 11) return { texto: "O CPF do dependente precisa ter 11 números." };
    const nome = m[1].replace(/,/g, " ").replace(/\s+/g, " ").trim().toUpperCase();
    return {
      titulo: `Cadastrar dependente na ficha de ${nomeBonito(c.nome)}`, texto: "Fica no Registro de Empregado (não inclui em plano). Nada foi gravado ainda.",
      acao: { tipo: "depIncluir" as any, titulo: "Novo dependente", colunas: ["Colaborador", "Dependente", "Parentesco", "Nascimento", "CPF"], itens: [{ id: c.id, nome: nomeBonito(c.nome), cols: [nomeBonito(c.nome), nomeBonito(nome), par[2], br(nasc), cpf ? `${cpf.slice(0, 3)}.***.***-${cpf.slice(9)}` : "—"], dados: { nome, parentesco: par[1], nasc, cpf: cpf || null, ir: /\b(imposto|ir)\b/.test(t) ? 1 : 0 } }] },
    };
  }
  const pal = limpar(t, [/\b(dependentes?|quais|quem|sao|os|as|do|da|de|ficha|registro|excluir|exclui|remover|remove|tirar|tira|apagar|apaga)\b/g]);
  // excluir: "excluir dependente MARIA do IGOR"
  if (excluir) {
    const deps = await db.select().from(dependentes);
    const porId = new Map(cs.map((c) => [c.id, c]));
    // "excluir dependente MARIA SILVA do IGOR SANTOS": separa dependente e colaborador
    const m = /\bdependente\s+(.+?)\s+(?:do|da|de)\s+(?:colaborador\w*\s+)?(.+)$/.exec(t);
    let alvo: typeof deps = [];
    if (m) {
      const colab = acharPorNome(palavrasDoNome(m[2]), cs);
      if (colab.length === 1) alvo = acharPorNome(palavrasDoNome(m[1]), deps.filter((d) => d.colaboradorId === colab[0].id).map((d) => ({ ...d, status: "ativo" })));
    }
    if (!alvo.length) alvo = acharPorNome(m ? palavrasDoNome(m[1]) : pal, deps.map((d) => ({ ...d, status: "ativo" })));
    if (!alvo.length) return { texto: `Não achei dependente "${pal.join(" ")}" nas fichas.` };
    if (alvo.length > 1) return { texto: `Achei ${alvo.length}: ${alvo.slice(0, 6).map((d) => `${nomeBonito(d.nome)} (de ${nomeBonito(porId.get(d.colaboradorId)?.nome ?? "?")})`).join(", ")}. Use o nome completo.` };
    const d = alvo[0], c = porId.get(d.colaboradorId);
    return {
      titulo: `Remover ${nomeBonito(d.nome)} da ficha de ${nomeBonito(c?.nome ?? "")}`, texto: "Só tira da ficha (não mexe em plano). Nada foi gravado ainda.",
      acao: { tipo: "depExcluir" as any, titulo: "Remover dependente", colunas: ["Colaborador", "Dependente", "Parentesco", "Nascimento"], itens: [{ id: d.id, nome: nomeBonito(d.nome), cols: [nomeBonito(c?.nome ?? ""), nomeBonito(d.nome), d.parentesco, br(d.dataNascimento)], dados: { colaboradorId: d.colaboradorId } }] },
    };
  }
  // consulta
  const p = pessoa(pal, cs);
  if (p.erro) return null;
  const c = p.c!;
  const ds = await db.select().from(dependentes).where(eq(dependentes.colaboradorId, c.id));
  const linhas: string[][] = ds.map((d) => [nomeBonito(d.nome), PARENT.find(([, v]) => v === d.parentesco)?.[2] ?? d.parentesco, br(d.dataNascimento), "Ficha" + (d.dependenteIR ? " · IR" : "")]);
  // Dependentes nos planos (saúde e odonto)
  try {
    const { planosDoColaborador } = await import("./planosColaborador");
    const p = await planosDoColaborador(c.id);
    for (const [onde, plano] of [["Plano de saúde", p.saude], ["Odonto", p.odonto]] as const) {
      for (const l of plano?.linhas ?? []) if (l.tipo === "D") linhas.push([nomeBonito(l.nome.replace(/\d+/g, " ").trim()), l.parentesco || "—", "—", `${onde} · nº ${l.numero}`]);
    }
  } catch { /* planos indisponíveis */ }
  return {
    titulo: `Dependentes de ${nomeBonito(c.nome)}`, texto: linhas.length ? `${linhas.length} registro(s) — na ficha (Registro de Empregado) e nos planos:` : "Nenhum dependente na ficha nem nos planos.",
    tabela: linhas.length ? { colunas: ["Nome", "Parentesco", "Nascimento", "Onde"], linhas } : undefined,
    sugestoes: [`Plano do ${nomeBonito(c.nome).split(" ")[0]} ${nomeBonito(c.nome).split(" ").slice(-1)[0]}`],
  };
}

// ── Setores ──
async function cmdSetores(texto: string, t: string): Promise<R4 | null> {
  if (!/\bsetor(es)?\b/.test(t) || /\b(como funciona|o que e|para que serve)\b/.test(t)) return null;
  if (/\b(vr|vt|vale)\b/.test(t)) return null; // "VT do setor X" é comando de VT
  if (/\b(alter|mud|troc|atualiz|corrig|pass)\w*\b/.test(t) && !/\b(o nome|renome)\w*/.test(t)) return null; // "alterar o setor do Fulano" é edição do cadastro
  const db = (await getDb())!;
  const es = await db.select({ id: empresas.id, nome: empresas.nome }).from(empresas);
  const emp = es.find((e) => new RegExp(`\\b${normalizar(e.nome)}\\b`).test(t));
  const ss = await db.select({ id: setores.id, nome: setores.nome, empresaId: setores.empresaId }).from(setores);
  const nomeEmp = (id: number | null) => es.find((e) => e.id === id)?.nome ?? "—";
  if (/\b(criar|cria|crie|cadastrar|cadastra|cadastre|novo)\b/.test(t)) {
    const m = /\bsetor\s+(.+?)(?:\s+(?:na|da|para a|pra)\s+(?:empresa\s+)?(?:freire|joanes|solar|sudoeste)\b|$)/i.exec(texto.replace(/^.*?\b(criar|cria|crie|cadastrar|cadastra|cadastre)\s+(o\s+|um\s+)?(novo\s+)?/i, ""));
    if (!m || !emp) return { texto: "Diga assim: \"criar setor Fábrica Lauro na Sudoeste\"." };
    const nome = m[1].trim();
    if (ss.some((s) => s.empresaId === emp.id && normalizar(s.nome) === normalizar(nome))) return { texto: `A ${emp.nome} já tem o setor ${nome}.` };
    return { titulo: `Criar setor ${nome} na ${emp.nome}`, texto: "Nada foi gravado ainda.", acao: { tipo: "setorCriar" as any, titulo: "Novo setor", colunas: ["Setor", "Empresa"], itens: [{ id: emp.id, nome, cols: [nome, emp.nome], dados: { nome } }] } };
  }
  if (/\b(renomear|renomeia|renomeie|mudar o nome|trocar o nome|alterar o nome)\b/.test(t)) {
    const m = /\bsetor\s+(.+?)\s+para\s+(.+)$/i.exec(texto);
    if (!m) return { texto: "Diga assim: \"renomear setor Fábrica SSA para Fábrica Salvador\"." };
    const alvo = ss.filter((s) => normalizar(s.nome) === normalizar(m[1].replace(/\s+(da|na)\s+(freire|joanes|solar|sudoeste)$/i, "")) && (!emp || s.empresaId === emp.id));
    if (alvo.length !== 1) return { texto: alvo.length ? `Há ${alvo.length} setores com esse nome (${alvo.map((s) => nomeEmp(s.empresaId)).join(", ")}). Diga a empresa.` : `Não achei o setor "${m[1]}".` };
    const s = alvo[0];
    return { titulo: `Renomear setor ${s.nome}`, texto: "Nada foi gravado ainda.", acao: { tipo: "setorRenomear" as any, titulo: "Renomear setor", colunas: ["Empresa", "De", "Para"], itens: [{ id: s.id, nome: s.nome, cols: [nomeEmp(s.empresaId), s.nome, m[2].trim()], dados: { nome: m[2].trim(), empresaId: s.empresaId } }] } };
  }
  const l = ss.filter((s) => !emp || s.empresaId === emp.id).sort((a, b) => nomeEmp(a.empresaId).localeCompare(nomeEmp(b.empresaId)) || a.nome.localeCompare(b.nome));
  return { titulo: `Setores${emp ? ` da ${emp.nome}` : ""}`, texto: `${l.length} setor(es):`, tabela: { colunas: ["Empresa", "Setor"], linhas: l.map((s) => [nomeEmp(s.empresaId), s.nome]) } };
}

// ── Feriados ──
async function cmdFeriados(texto: string, t: string): Promise<R4 | null> {
  if (!/\bferiados?\b/.test(t) || /\b(como funciona|o que e|para que serve)\b/.test(t)) return null;
  const db = (await getDb())!;
  const fs = await db.select().from(feriados);
  const tipo = /\bmunicipal\b/.test(t) ? "municipal" : /\bestadual\b/.test(t) ? "estadual" : "nacional";
  if (/\b(cadastr|cri|inclu|adicion|lanc)\w*\b/.test(t)) {
    const m = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/.exec(t);
    if (!m) return { texto: "Qual a data? Ex.: \"cadastrar feriado municipal dia 08/12 Nossa Senhora da Conceição\"." };
    const ano = m[3] ? Number(m[3]) : new Date().getFullYear();
    const data = `${ano}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    const nome = texto.replace(/^.*?\b\d{1,2}\/\d{1,2}(\/\d{4})?\b[\s,:-]*/, "").trim() || "Feriado";
    const recorrente = !m[3];
    return { titulo: `Cadastrar feriado ${tipo}`, texto: `${recorrente ? "Repete todo ano." : "Só nesse ano."} Entra no cálculo de dias úteis do VR/VT e no retorno de férias. Nada foi gravado ainda.`, acao: { tipo: "feriadoCriar" as any, titulo: "Novo feriado", colunas: ["Data", "Nome", "Tipo", "Repete"], itens: [{ id: 0, nome, cols: [br(data), nome, tipo, recorrente ? "Todo ano" : "Não"], dados: { data, nome, tipo, recorrente: recorrente ? 1 : 0 } }] } };
  }
  if (/\b(exclu|remov|apag|tir)\w*\b/.test(t)) {
    const m = /\b(\d{1,2})\/(\d{1,2})\b/.exec(t);
    const alvo = m ? fs.filter((f) => iso(f.data)?.slice(5) === `${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`) : acharPorNome(palavrasDoNome(t.replace(/\b(excluir|exclui|remover|remove|apagar|apaga|tirar|tira|feriados?|o|do|da|de)\b/g, " ")), fs.map((f) => ({ ...f, status: "ativo" })));
    if (alvo.length !== 1) return { texto: alvo.length ? `Achei ${alvo.length} feriados: ${alvo.map((f) => `${br(f.data)} ${f.nome}`).join("; ")}.` : "Não achei esse feriado." };
    const f = alvo[0];
    return { titulo: `Excluir feriado ${f.nome}`, texto: "Nada foi gravado ainda.", acao: { tipo: "feriadoExcluir" as any, titulo: "Excluir feriado", colunas: ["Data", "Nome", "Tipo"], itens: [{ id: f.id, nome: f.nome, cols: [br(f.data), f.nome, f.tipo], dados: {} }] } };
  }
  const mes = mesNaPergunta(t);
  const hojeMD = hoje().slice(5);
  const proximo = /\bproxim\w*\b/.test(t);
  const lista = fs.filter((f) => f.ativo !== false).map((f) => ({ f, md: (iso(f.data) ?? "").slice(5) }))
    .filter(({ md }) => (mes ? md.startsWith(String(mes).padStart(2, "0")) : proximo ? md >= hojeMD : true))
    .sort((a, b) => a.md.localeCompare(b.md)).slice(0, proximo ? 5 : 100);
  return { titulo: `Feriados${mes ? ` de ${MESES[mes - 1]}` : proximo ? " — próximos" : ""}`, texto: `${lista.length} feriado(s) cadastrado(s) (fora a Páscoa, Carnaval, Sexta-feira Santa e Corpus Christi, calculados sozinhos):`, tabela: lista.length ? { colunas: ["Data", "Nome", "Tipo", "Repete"], linhas: lista.map(({ f }) => [f.recorrente ? `${(iso(f.data) ?? "").slice(8, 10)}/${(iso(f.data) ?? "").slice(5, 7)}` : br(f.data), f.nome, (f as any).municipio ? `municipal · ${(f as any).municipio}` : f.tipo, f.recorrente ? "Todo ano" : "Só esse ano"]) } : undefined };
}

// ── Usuários do sistema ──
async function cmdUsuarios(t: string, ctx: any): Promise<R4 | null> {
  if (!/\b(usuarios?|acesso|login|administrador(a|es|as)?|admins?|senhas?)\b/.test(t) || /\b(como funciona|o que e|para que serve)\b/.test(t)) return null;
  if (/\bsenhas?\b/.test(t) || /\b(criar|cria|crie|cadastrar|cadastra|novo)\b.*\busuarios?\b/.test(t)) {
    return { texto: "Por segurança, criar usuário e trocar senha só pela tela Cadastros (menu Gestão › Cadastros) — senha não passa pelo chat. Eu posso listar os usuários, mudar a permissão (administrador/usuário) e ativar ou desativar alguém." };
  }
  const db = (await getDb())!;
  const us = await db.select({ id: systemUsers.id, nome: systemUsers.nome, email: systemUsers.email, role: systemUsers.role, ativo: systemUsers.ativo }).from(systemUsers);
  const role = /\b(administrador(a)?|admin)\b/.test(t) && /\b(tornar|torna|virar|vira|mudar para|passar para|promover|promove|dar)\b/.test(t) ? "admin" : /\b(usuario comum|so usuario|rebaixar|rebaixa|tirar o admin|tirar administrador)\b|\bpara usuario\b/.test(t) ? "usuario" : null;
  const ativar = /\b(reativar|reativa|ativar|ativa)\b/.test(t) ? true : /\b(desativar|desativa|bloquear|bloqueia|inativar|inativa)\b/.test(t) ? false : null;
  if (role || ativar !== null) {
    const pal = palavrasDoNome(t.replace(/\b(tornar|torna|virar|vira|mudar|muda|passar|passa|promover|promove|dar|rebaixar|rebaixa|tirar|reativar|reativa|ativar|ativa|desativar|desativa|bloquear|bloqueia|inativar|inativa|administrador(?:a|es|as)?|admin|usuarios?|comum|so|para|o|a|de|do|da|acesso)\b/g, " "));
    const a = acharPorNome(pal, us.map((u) => ({ ...u, status: "ativo" })));
    if (a.length !== 1) return { texto: a.length ? `Achei ${a.length} usuários: ${a.map((u) => u.nome).join(", ")}.` : `Não achei usuário "${pal.join(" ")}".` };
    const u = a[0];
    if (u.id === ctx?.systemUser?.id && (role === "usuario" || ativar === false)) return { texto: "Você não pode tirar o seu próprio acesso de administrador por aqui." };
    const novo = role ? (role === "admin" ? "Administrador" : "Usuário") : ativar ? "Ativo" : "Desativado";
    return { titulo: `Usuário ${u.nome}`, texto: "Nada foi gravado ainda.", acao: { tipo: "usuarioAlterar" as any, titulo: "Acesso", colunas: ["Usuário", "E-mail", "Antes", "Depois"], itens: [{ id: u.id, nome: u.nome, cols: [u.nome, u.email, role ? (u.role === "admin" ? "Administrador" : "Usuário") : u.ativo ? "Ativo" : "Desativado", novo], dados: role ? { role } : { ativo: ativar ? 1 : 0 } }] } };
  }
  return { titulo: "Usuários do sistema", texto: `${us.length} usuário(s):`, tabela: { colunas: ["Nome", "E-mail", "Permissão", "Situação"], linhas: us.sort((a, b) => a.nome.localeCompare(b.nome)).map((u) => [u.nome, u.email, u.role === "admin" ? "Administrador" : "Usuário", u.ativo ? "Ativo" : "Desativado"]) } };
}

export async function tentarBloco4(texto: string, cs: Colab[], ctx?: any): Promise<R4 | null> {
  const { normCmd } = await import("./juliaComandos");
  const t = normCmd(texto);
  return (await cmdFolgas(t, cs)) ?? (await cmdDependentes(texto, t, cs)) ?? (await cmdSetores(texto, t)) ?? (await cmdFeriados(texto, t)) ?? (await cmdUsuarios(t, ctx));
}

export const TIPOS_BLOCO4 = ["folgaEditar", "folgaExcluir", "depIncluir", "depExcluir", "setorCriar", "setorRenomear", "feriadoCriar", "feriadoExcluir", "usuarioAlterar"] as const;

export async function executarBloco4(tipo: string, id: number, d: Record<string, string | number | null>, ctx: any): Promise<void> {
  const db = (await getDb())!;
  if (tipo === "folgaEditar") {
    const ini = String(d.inicio), fim = String(d.fim);
    await db.update(folgas).set({ dataInicio: ini, dataFim: fim, dias: diasEntre(ini, fim), updatedAt: new Date() } as any).where(eq(folgas.id, id));
  } else if (tipo === "folgaExcluir") {
    await db.delete(folgas).where(eq(folgas.id, id));
  } else if (tipo === "depIncluir") {
    await db.insert(dependentes).values({ colaboradorId: id, nome: String(d.nome), parentesco: String(d.parentesco), dataNascimento: d.nasc ? String(d.nasc) : null, cpf: d.cpf ? String(d.cpf) : null, rg: null, dependenteIR: Number(d.ir) === 1 } as any);
  } else if (tipo === "depExcluir") {
    await db.delete(dependentes).where(and(eq(dependentes.id, id), eq(dependentes.colaboradorId, Number(d.colaboradorId))));
  } else if (tipo === "setorCriar") {
    await createSetor(String(d.nome), id);
  } else if (tipo === "setorRenomear") {
    await updateSetor(id, String(d.nome), d.empresaId != null ? Number(d.empresaId) : undefined);
  } else if (tipo === "feriadoCriar") {
    await createFeriado({ data: String(d.data) as any, nome: String(d.nome), tipo: String(d.tipo) as any, recorrente: Number(d.recorrente) === 1, ativo: true, municipio: null, setoresAfetados: null } as any);
  } else if (tipo === "feriadoExcluir") {
    await deleteFeriado(id);
  } else if (tipo === "usuarioAlterar") {
    if (d.role === "usuario" || Number(d.ativo) === 0) {
      if (id === ctx?.systemUser?.id) throw new Error("não pode tirar o próprio acesso");
      const alvo = await getSystemUserById(id);
      if (alvo?.role === "admin" && (await countSystemAdmins()) <= 1) throw new Error("é o único administrador");
    }
    await updateSystemUser(id, d.role ? { role: d.role === "admin" ? "admin" : "usuario" } : { ativo: Number(d.ativo) === 1 });
  } else throw new Error("tipo desconhecido");
}
