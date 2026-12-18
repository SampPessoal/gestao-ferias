// Júlia lembra da conversa:
//  • "e dele?", "qual o plano dela?", "e a Lorena?" — usa a pessoa e a pergunta anteriores;
//  • "manda isso para a Lorena", "envia essa lista por e-mail para fulano@x.com", "manda pelo WhatsApp para o Igor"
//    — envia o último resultado (com prévia e Confirmar para e-mail; WhatsApp abre já com o texto pronto).
import { acharPorNome, type Colab, nomeBonito, normalizar, palavrasDoNome, type RespostaJulia, tokens } from "./julia";

import { contextoSchema } from "./juliaContexto";
export { contextoSchema };
export type ContextoJulia = import("./juliaContexto").ContextoJulia;

/** Pessoa citada na pergunta (só quando dá para ter certeza: um nome, uma pessoa). */
export function pessoaDaPergunta(pergunta: string, cs: Colab[]): { id: number; nome: string } | null {
  const pal = palavrasDoNome(pergunta);
  if (!pal.length) return null;
  const a = acharPorNome(pal, cs.filter((c) => c.status === "ativo"));
  return a.length === 1 ? { id: a[0].id, nome: nomeBonito(a[0].nome) } : null;
}

const PRONOMES = /\b(dele|dela|nele|nela|ele|ela|do mesmo|da mesma|o mesmo|a mesma|essa pessoa|esse colaborador|essa colaboradora|desse colaborador|dessa colaboradora|dessa pessoa)\b/;

/** Troca "dele/dela/ele/ela" pelo nome da última pessoa e completa "e a Lorena?" com a pergunta anterior. */
export function resolverReferencias(pergunta: string, ctx: ContextoJulia, cs: Colab[]): string {
  if (!ctx) return pergunta;
  const t = normalizar(pergunta);
  // "e a Lorena?", "e do Igor?", "e o Davi Costa?" → repete a pergunta anterior com a nova pessoa
  const seguinte = /^e (?:o |a |do |da |de |pro |pra |para o |para a )?(.+?)\s*\??$/.exec(t);
  if (seguinte && ctx.ultimaPergunta && ctx.pessoa) {
    const nova = pessoaDaPergunta(seguinte[1], cs);
    if (nova && nova.id !== ctx.pessoa.id && palavrasDoNome(seguinte[1]).length <= 4) {
      const trocada = trocarPessoa(ctx.ultimaPergunta, ctx.pessoa.nome, nova.nome);
      if (trocada) return trocada;
    }
  }
  if (!ctx.pessoa || !PRONOMES.test(t)) return pergunta;
  if (pessoaDaPergunta(pergunta.replace(new RegExp(PRONOMES.source, "gi"), " "), cs)) return pergunta; // já tem nome
  const nome = ctx.pessoa.nome;
  return pergunta
    .replace(/\b(dele|dela|do mesmo|da mesma|desse colaborador|dessa colaboradora|dessa pessoa)\b/gi, `de ${nome}`)
    .replace(/\b(nele|nela)\b/gi, `em ${nome}`)
    .replace(/\b(ele|ela|o mesmo|a mesma|essa pessoa|esse colaborador|essa colaboradora)\b/gi, nome);
}

/** Na pergunta anterior, troca as palavras do nome antigo pelo nome novo. */
export function trocarPessoa(perguntaAnterior: string, nomeAntigo: string, nomeNovo: string): string | null {
  const doNome = new Set(tokens(nomeAntigo));
  const palavras = perguntaAnterior.split(/(\s+)/);
  let ini = -1, fim = -1;
  for (let i = 0; i < palavras.length; i++) {
    const w = normalizar(palavras[i]);
    if (!w) continue;
    if (doNome.has(w)) { if (ini < 0) ini = i; fim = i; }
    else if (ini >= 0 && !/^(de|da|do|dos|das|e)$/.test(w)) break;
  }
  if (ini < 0) return null;
  const novo = nomeNovo.replace(/\?+$/, "").trim();
  return [...palavras.slice(0, ini), novo, ...palavras.slice(fim + 1)].join("").replace(/\s+/g, " ").trim();
}

// ─── Enviar o último resultado ───────────────────────────────────────────────
const VERBO_ENVIO = /\b(manda|mande|mandar|envia|envie|enviar|encaminha|encaminhe|encaminhar|entrega|entregue|entregar|repassa|repasse|repassar|compartilha|compartilhe)\b/;
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;

export function ehPedidoDeEnvio(pergunta: string): boolean {
  const t = normalizar(pergunta.replace(EMAIL, " email "));
  return VERBO_ENVIO.test(t) && /\b(para|pra|pro|ao|a)\b/.test(t)
    && (/\b(isso|isto|essa|esse|esta|este|lista|relatorio|resultado|tabela|resposta|ai|aqui|tudo)\b/.test(t) || EMAIL.test(pergunta) || /\b(email|whatsapp|zap)\b/.test(t));
}

/** Texto simples do resultado (para WhatsApp e para a versão em texto do e-mail). */
export function textoDoResultado(u: NonNullable<NonNullable<ContextoJulia>["ultima"]>, maxLinhas = 60): string {
  const partes: string[] = [];
  if (u.titulo) partes.push(`*${u.titulo}*`);
  if (u.texto) partes.push(u.texto);
  for (const l of u.linhas ?? []) partes.push(`${l.rotulo}: ${l.valor}`);
  if (u.tabela) {
    partes.push(u.tabela.colunas.join(" | "));
    for (const l of u.tabela.linhas.slice(0, maxLinhas)) partes.push(l.join(" | "));
    if (u.tabela.linhas.length > maxLinhas) partes.push(`… e mais ${u.tabela.linhas.length - maxLinhas} linha(s) no sistema.`);
  }
  return partes.join("\n");
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
export function htmlDoResultado(u: NonNullable<NonNullable<ContextoJulia>["ultima"]>, quem: string | null): string {
  const tab = u.tabela ? `<table style="border-collapse:collapse;font-size:13px;margin-top:8px">
    <tr>${u.tabela.colunas.map((c) => `<th style="border:1px solid #ccc;background:#f1f5f9;padding:4px 8px;text-align:left">${esc(c)}</th>`).join("")}</tr>
    ${u.tabela.linhas.map((l) => `<tr>${l.map((c) => `<td style="border:1px solid #ddd;padding:4px 8px">${esc(c)}</td>`).join("")}</tr>`).join("")}</table>` : "";
  const linhas = (u.linhas ?? []).map((l) => `<tr><td style="padding:2px 12px 2px 0;color:#555">${esc(l.rotulo)}</td><td style="padding:2px 0"><b>${esc(l.valor)}</b></td></tr>`).join("");
  return `<div style="font-family:Arial,sans-serif;color:#111">
    ${u.titulo ? `<h2 style="font-size:17px;margin:0 0 6px">${esc(u.titulo)}</h2>` : ""}
    ${u.texto ? `<p style="margin:0 0 6px">${esc(u.texto).replace(/\n/g, "<br>")}</p>` : ""}
    ${linhas ? `<table style="font-size:13px">${linhas}</table>` : ""}${tab}
    <p style="font-size:11px;color:#888;margin-top:14px">Enviado pela Júlia — Gestão de RH${quem ? `, a pedido de ${esc(quem)}` : ""}.</p></div>`;
}

/** "manda isso para a Lorena" → prévia de e-mail (Confirmar) ou link do WhatsApp. */
export function prepararEnvio(pergunta: string, ctx: ContextoJulia, cs: Colab[], quem: string | null): RespostaJulia & { link?: { rotulo: string; url: string } } {
  const u = ctx?.ultima;
  if (!u || (!u.texto && !u.tabela && !u.linhas?.length)) {
    return { texto: "Enviar o quê? Primeiro me peça a lista, o relatório ou a informação, e depois diga \"manda isso para…\"." };
  }
  const t = normalizar(pergunta.replace(EMAIL, " "));
  const querZap = /\b(whatsapp|zap|wpp|whats)\b/.test(t);
  const email = EMAIL.exec(pergunta)?.[0]?.toLowerCase() ?? null;
  // destinatário pelo nome: o que vem depois de "para / pra / pro"
  const alvo = /\b(?:para|pra|pro|ao)\s+(?:o |a )?(.+)$/.exec(t)?.[1]
    ?.replace(/\b(por|pelo|pela|no|via|em)\s+(email|e mail|whatsapp|zap|wpp|whats)\b.*$/, "")
    .replace(/\b(email|e mail|whatsapp|zap|wpp|whats)\b/g, " ").trim() ?? "";
  let pessoa: Colab | null = null;
  if (!email && alvo) {
    const pal = palavrasDoNome(alvo);
    const achados = pal.length ? acharPorNome(pal, cs.filter((c) => c.status === "ativo")) : [];
    if (achados.length > 1) return { texto: `Para quem? Achei ${achados.slice(0, 5).map((c) => nomeBonito(c.nome)).join(", ")}. Diga o nome completo.` };
    pessoa = achados[0] ?? null;
    if (!pessoa) return { texto: `Não achei "${alvo}" entre os colaboradores. Diga o nome completo ou o e-mail (ex.: "manda isso para fulano@empresa.com").` };
  }
  const titulo = u.titulo ?? "Resultado da Júlia";
  const texto = textoDoResultado(u);

  if (querZap) {
    const tel = (pessoa?.celular ?? "").replace(/\D/g, "");
    if (!pessoa) return { texto: "Para mandar pelo WhatsApp, diga o nome do colaborador (ex.: \"manda isso pelo WhatsApp para o Igor Santos\")." };
    if (tel.length < 10) return { texto: `${nomeBonito(pessoa.nome)} está sem celular no cadastro. Cadastre o celular na ficha ou mande por e-mail.` };
    const num = tel.length <= 11 ? `55${tel}` : tel;
    const msg = texto.length > 3500 ? texto.slice(0, 3500) + "\n…" : texto;
    return {
      titulo: `WhatsApp para ${nomeBonito(pessoa.nome)}`,
      texto: `Abri a mensagem pronta para ${nomeBonito(pessoa.nome)} (${tel}). Confira no WhatsApp e toque em enviar.`,
      link: { rotulo: "Abrir no WhatsApp", url: `https://wa.me/${num}?text=${encodeURIComponent(msg)}` },
    };
  }

  const para = email ?? pessoa?.emailCorporativo?.trim().toLowerCase() ?? null;
  if (!para) {
    if (pessoa) return { texto: `${nomeBonito(pessoa.nome)} está sem e-mail no cadastro. Diga o e-mail (ex.: "manda isso para fulano@empresa.com") ou peça "manda pelo WhatsApp para ${nomeBonito(pessoa.nome).split(" ")[0]}".` };
    return { texto: "Para quem? Diga o nome do colaborador ou o e-mail (ex.: \"manda isso para a Lorena\" ou \"envia para fulano@empresa.com\")." };
  }
  const nomeDest = pessoa ? nomeBonito(pessoa.nome) : para;
  const qtd = u.tabela ? ` (${u.tabela.linhas.length} linha${u.tabela.linhas.length === 1 ? "" : "s"})` : "";
  return {
    titulo: `Enviar por e-mail para ${nomeDest}`,
    texto: `Vou mandar "${titulo}"${qtd} para ${para}. Nada foi enviado ainda: confira e confirme.`,
    acao: {
      tipo: "enviarEmail",
      titulo: "Envio por e-mail",
      colunas: ["Para", "E-mail", "Assunto"],
      itens: [{
        id: pessoa?.id ?? 0, nome: nomeDest, cols: [nomeDest, para, titulo],
        dados: { para, assunto: `${titulo} — Gestão de RH`.slice(0, 180), html: htmlDoResultado(u, quem).slice(0, 180_000), texto: texto.slice(0, 50_000) },
      }],
    },
  };
}

/** Executa o envio confirmado (tipo "enviarEmail"). */
export async function executarEnvio(itens: { id: number; dados: Record<string, string | number | null> }[]): Promise<{ ok: number; erros: string[] }> {
  const { enviarEmail } = await import("./email");
  let ok = 0; const erros: string[] = [];
  for (const it of itens) {
    const para = String(it.dados.para ?? "");
    if (!EMAIL.test(para)) { erros.push(`e-mail inválido: ${para}`); continue; }
    const r = await enviarEmail({ para: [para], assunto: String(it.dados.assunto ?? "Gestão de RH"), html: String(it.dados.html ?? ""), texto: String(it.dados.texto ?? "") });
    if (r.ok) ok++; else erros.push(r.erro ?? "falhou");
  }
  return { ok, erros };
}
