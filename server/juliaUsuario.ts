// Júlia para usuários (não administradores): só consultas, relatórios e explicações.
// Sem alterações, sem CPF, sem usuários do sistema e sem histórico de alterações.
import { normalizar, type RespostaJulia } from "./julia";

const SO_ADMIN = "Isso é feito só por administradores. Eu posso consultar, explicar e gerar relatórios para você — para alterar, peça a um administrador.";
const CPF = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;
const esconde = (s: string) => s.replace(CPF, "***.***.***-**");

/** Perguntas que usuários não podem fazer (antes de processar). */
export function bloqueadoParaUsuario(pergunta: string): RespostaJulia | null {
  const t = normalizar(pergunta);
  if (/\b(usuarios?|senhas?|administrador(es)?|admins?|permiss\w*)\b/.test(t) || /\bhistorico (da julia|de alteracoes|das alteracoes)\b|\bdesfaz\w*\b|\bo que voce (alterou|mudou|fez|gravou)\b/.test(t)) {
    return { titulo: "Só para administradores", texto: SO_ADMIN };
  }
  return null;
}

/** Ajusta a resposta para usuários: recusa alterações e esconde CPF (texto, linhas, tabela e Excel). */
export function paraUsuario(r: RespostaJulia & { acao?: unknown; previaFerias?: unknown[] }, pergunta: string): RespostaJulia {
  if (r.acao || r.previaFerias?.length) return { titulo: "Só para administradores", texto: SO_ADMIN };
  const semCpf = <T extends { colunas: string[]; linhas: (string | number | null)[][] }>(tab: T): T => {
    const tira = tab.colunas.map((c, i) => (/^cpf/i.test(c) ? i : -1)).filter((i) => i >= 0);
    return { ...tab, colunas: tab.colunas.filter((_c, i) => !tira.includes(i)), linhas: tab.linhas.map((l) => l.filter((_v, i) => !tira.includes(i)).map((v) => (typeof v === "string" ? esconde(v) : v))) };
  };
  const out: RespostaJulia = { ...r };
  if (out.texto) out.texto = esconde(out.texto);
  if (out.titulo) out.titulo = esconde(out.titulo);
  if (out.linhas) out.linhas = out.linhas.filter((l) => !/^cpf/i.test(l.rotulo)).map((l) => ({ ...l, valor: esconde(String(l.valor)) }));
  if (out.tabela) out.tabela = semCpf(out.tabela as any);
  if (out.planilha) out.planilha = semCpf(out.planilha as any);
  if (/\bo que (voce )?sabe fazer|\bcomandos\b|\bajuda\b/.test(normalizar(pergunta))) {
    out.texto = `${out.texto ?? ""}\n\nPara você (usuário): consultas, relatórios, ficha e explicações. As alterações listadas aqui são feitas só por administradores.`.trim();
  }
  return out;
}
