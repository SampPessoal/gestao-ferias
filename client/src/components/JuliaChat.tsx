import { useEffect, useRef, useState } from "react";
import { Bot, Send, X, Sparkles, Paperclip, CheckCircle2, AlertTriangle, XCircle, SkipForward, Mic, Square } from "lucide-react";
import { useDitado } from "@/lib/ditado";
import { lerDocumentoFerias } from "@/lib/lerDocumento";
import { baixarFichaJulia, baixarPlanilhaJulia } from "@/lib/juliaDownload";
import { trpc } from "@/lib/trpc";
import { useSystemAuth } from "@/hooks/useSystemAuth";

type Acao = {
  tipo: "vr" | "vt" | "desconto" | "folga" | "seguroIncluir" | "seguroTirar" | "editar" | "status" | "cancelarFerias" | "atestado" | "abono" | "exame" | "planoIncluir" | "planoExcluir" | "planoTrocar" | "odontoIncluir" | "odontoExcluir" | "odontoTrocar" | "seguroValor" | "movBonus" | "movBonusPago" | "movNotebook" | "movCreche" | "movSeguro" | "movVT" | "folgaEditar" | "folgaExcluir" | "depIncluir" | "depExcluir" | "setorCriar" | "setorRenomear" | "feriadoCriar" | "feriadoExcluir" | "usuarioAlterar" | "desfazer"; titulo: string; colunas: string[];
  itens: { id: number; nome: string; cols: string[]; dados: Record<string, string | number | null> }[];
  foraDoAlcance?: string[];
};
type Planilha = { arquivo: string; titulo: string; colunas: string[]; linhas: (string | number | null)[][] };
type Resposta = {
  previaFerias?: unknown[];
  acao?: Acao;
  planilha?: Planilha;
  ficha?: { colaboradorId: number; formato: "pdf" | "docx" | "xlsx"; nome: string };
  cards?: { colaboradorId: number; nome: string; dia: number; mes: number }[];
  texto: string; titulo?: string;
  linhas?: { rotulo: string; valor: string }[];
  tabela?: { colunas: string[]; linhas: string[][] };
  sugestoes?: string[];
  sobre?: { id: number; nome: string };
  link?: { rotulo: string; url: string };
};
type ItemFerias = {
  linha: string; status: "ok" | "aviso" | "ja_lancado" | "erro"; mensagens: string[];
  colaboradorId?: number; nome?: string; empresa?: string; empresaId?: number | null; setorId?: number | null;
  dataSaida?: string; dataFim?: string; dataRetorno?: string; diasGozados?: number;
  venda10?: "SIM" | "NAO"; diasVendidos?: number; periodoRef?: string;
};
type Mensagem =
  | { de: "eu"; texto: string }
  | { de: "julia"; r: Resposta; estado?: "aguardando" | "executando" | "feito" | "cancelado"; resultado?: string }
  | { de: "previa"; arquivo: string; itens: ItemFerias[]; estado: "aguardando" | "lancando" | "feito" | "cancelado"; resultado?: string };

const brData = (s?: string) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const ICONE = {
  ok: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-label="ok" />,
  aviso: <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-label="atenção" />,
  ja_lancado: <SkipForward className="h-3.5 w-3.5 text-muted-foreground" aria-label="já lançado" />,
  erro: <XCircle className="h-3.5 w-3.5 text-red-600" aria-label="não será lançado" />,
};

/** Prévia das férias lidas do documento: só lança o que estiver ok/atenção, depois do Confirmar. */
function PreviaFerias({ m, onConfirmar, onCancelar }: { m: Extract<Mensagem, { de: "previa" }>; onConfirmar: () => void; onCancelar: () => void }) {
  const lancaveis = m.itens.filter((i) => i.status === "ok" || i.status === "aviso");
  const cont = (s: ItemFerias["status"]) => m.itens.filter((i) => i.status === s).length;
  return (
    <div className="space-y-2">
      <p className="font-semibold text-foreground">Li o documento “{m.arquivo}”: {m.itens.length} férias</p>
      <p className="text-xs text-muted-foreground">
        {cont("ok")} ok · {cont("aviso")} com atenção · {cont("ja_lancado")} já lançadas · {cont("erro")} não serão lançadas
      </p>
      <div className="max-h-72 overflow-auto rounded-md border bg-background">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-muted">
            <tr><th className="px-2 py-1.5" /><th className="px-2 py-1.5 text-left">Colaborador</th><th className="px-2 py-1.5 text-left">Saída</th><th className="px-2 py-1.5 text-left">Retorno</th><th className="px-2 py-1.5 text-left">Dias</th></tr>
          </thead>
          <tbody>
            {m.itens.map((i, k) => (
              <tr key={k} className="border-t align-top">
                <td className="px-2 py-1">{ICONE[i.status]}</td>
                <td className="px-2 py-1">
                  <span className="font-medium">{i.nome ?? i.linha.split(/[–—-]/)[0]}</span>
                  {i.empresa && <span className="text-muted-foreground"> · {i.empresa}</span>}
                  {i.mensagens.map((t, j) => <span key={j} className={`block ${i.status === "erro" ? "text-red-700" : i.status === "aviso" ? "text-amber-700" : "text-muted-foreground"}`}>{t}</span>)}
                </td>
                <td className="px-2 py-1 whitespace-nowrap">{brData(i.dataSaida)}</td>
                <td className="px-2 py-1 whitespace-nowrap">{brData(i.dataRetorno)}</td>
                <td className="px-2 py-1 whitespace-nowrap">{i.diasGozados === 0 ? `venda 100% (${i.diasVendidos})` : `${i.diasGozados ?? "—"}${i.diasVendidos ? ` + venda ${i.diasVendidos}` : ""}`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {m.estado === "aguardando" && (
        lancaveis.length ? (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onConfirmar} className="rounded-md px-3 py-1.5 text-xs font-semibold text-white" style={{ background: "oklch(0.48 0.20 252)" }}>
              Confirmar lançamento ({lancaveis.length})
            </button>
            <button type="button" onClick={onCancelar} className="rounded-md border px-3 py-1.5 text-xs">Cancelar</button>
            <span className="text-[11px] text-muted-foreground">Nada foi gravado ainda.</span>
          </div>
        ) : <p className="text-xs text-muted-foreground">Não há férias novas para lançar.</p>
      )}
      {m.estado === "lancando" && <p className="text-xs text-muted-foreground">Lançando…</p>}
      {m.estado === "cancelado" && <p className="text-xs text-muted-foreground">Cancelado. Nada foi gravado.</p>}
      {m.estado === "feito" && <p className="text-xs font-medium text-emerald-700">{m.resultado}</p>}
    </div>
  );
}

const BOAS_VINDAS_USUARIO: Resposta = {
  texto: "Oi! Eu sou a Júlia, assistente do sistema. Pergunte sobre um colaborador — nascimento, admissão, cargo, setor, plano, benefícios, férias ou folgas —, peça listas (aniversariantes, férias do mês), relatórios em Excel, a ficha de alguém ou como funciona qualquer página. As alterações no sistema são feitas pelos administradores.",
  sugestoes: ["O que você sabe fazer?", "Aniversariantes de dezembro", "Quem está de férias em dezembro", "Relatório de colaboradores ativos", "Como funciona a Planilha VR/VT"],
};

const BOAS_VINDAS: Resposta = {
  texto: "Oi! Eu sou a Júlia, assistente do sistema. Pergunte sobre um colaborador — nascimento, admissão, cargo, plano (com nº do beneficiário e dependentes), benefícios, férias ou folgas — ou peça listas como aniversariantes e férias do mês.\n\n📎 Você também pode anexar o Word ou Excel de férias: eu confiro tudo e só lanço depois do seu “Confirmar”.",
  sugestoes: ["O que você sabe fazer?", "Relatório de colaboradores ativos", "Ficha do João Vitor", "Confere o sistema", "Regras do VR", "Regras do VT"],
};

function RespostaJulia({ r, onSugestao }: { r: Resposta; onSugestao: (s: string) => void }) {
  return (
    <div className="space-y-2">
      {r.titulo && <p className="font-semibold text-foreground">{r.titulo}</p>}
      {r.texto && <p className="whitespace-pre-line">{r.texto}</p>}
      {r.linhas && r.linhas.length > 0 && (
        <dl className="space-y-1">
          {r.linhas.map((l, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2">
              <dt className="text-muted-foreground">{l.rotulo}</dt>
              <dd className="font-medium text-foreground break-words">{l.valor}</dd>
            </div>
          ))}
        </dl>
      )}
      {r.tabela && (
        <div className="max-h-64 overflow-auto rounded-md border bg-background">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted">
              <tr>{r.tabela.colunas.map((c, i) => <th key={i} className="px-2 py-1.5 text-left font-semibold whitespace-nowrap">{c}</th>)}</tr>
            </thead>
            <tbody>
              {r.tabela.linhas.map((l, i) => (
                <tr key={i} className="border-t">{l.map((v, j) => <td key={j} className="px-2 py-1 whitespace-nowrap">{v}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {r.sugestoes && r.sugestoes.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {r.sugestoes.map((s) => (
            <button key={s} type="button" onClick={() => onSugestao(s)}
              className="rounded-full border px-2.5 py-1 text-[11px] text-foreground/80 hover:bg-muted transition-colors">{s}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Prévia de uma alteração pedida à Júlia: só grava no Confirmar. */
function AcaoPrevia({ a, estado, resultado, onConfirmar, onCancelar }: { a: Acao; estado?: string; resultado?: string; onConfirmar: () => void; onCancelar: () => void }) {
  return (
    <div className="space-y-2 pt-1">
      <div className="max-h-64 overflow-auto rounded-md border bg-background">
        <table className="w-full text-xs">
          <thead className="sticky top-0 bg-muted"><tr>{a.colunas.map((c) => <th key={c} className="px-2 py-1.5 text-left font-semibold whitespace-nowrap">{c}</th>)}</tr></thead>
          <tbody>{a.itens.map((i) => <tr key={i.id} className="border-t">{i.cols.map((v, j) => <td key={j} className="px-2 py-1 whitespace-nowrap">{v}</td>)}</tr>)}</tbody>
        </table>
      </div>
      {a.foraDoAlcance && a.foraDoAlcance.length > 0 && (
        <details className="text-[11px] text-muted-foreground"><summary className="cursor-pointer">Fora da alteração ({a.foraDoAlcance.length})</summary><p className="mt-1">{a.foraDoAlcance.join(" · ")}</p></details>
      )}
      {(!estado || estado === "aguardando") && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onConfirmar} className="rounded-md px-3 py-1.5 text-xs font-semibold text-white" style={{ background: "oklch(0.48 0.20 252)" }}>Confirmar ({a.itens.length})</button>
          <button type="button" onClick={onCancelar} className="rounded-md border px-3 py-1.5 text-xs">Cancelar</button>
        </div>
      )}
      {estado === "executando" && <p className="text-xs text-muted-foreground">Gravando…</p>}
      {estado === "cancelado" && <p className="text-xs text-muted-foreground">Cancelado. Nada foi gravado.</p>}
      {estado === "feito" && <p className="text-xs font-medium text-emerald-700">{resultado}</p>}
    </div>
  );
}

// ── Conversa guardada no navegador ──
const MAX_MSGS = 80;
function lerConversa(chave: string): Mensagem[] | null {
  try {
    const x = JSON.parse(localStorage.getItem(chave) ?? "null");
    if (!Array.isArray(x) || !x.length) return null;
    // prévias que estavam "lançando/executando" voltam como aguardando (o envio não foi concluído nesta tela)
    return (x as Mensagem[]).map((m) => (m.de === "previa" && m.estado === "lancando" ? { ...m, estado: "aguardando" } : m.de === "julia" && (m as any).estado === "executando" ? { ...m, estado: "aguardando" } : m)) as Mensagem[];
  } catch { return null; }
}
function guardarConversa(chave: string, msgs: Mensagem[]) {
  try {
    let lista = msgs.slice(-MAX_MSGS).map((m) => (m.de === "julia" && m.r.planilha ? { ...m, r: { ...m.r, planilha: { ...m.r.planilha, linhas: m.r.planilha.linhas.slice(0, 300) } } } : m));
    let json = JSON.stringify(lista);
    while (json.length > 1_500_000 && lista.length > 2) { lista = lista.slice(Math.ceil(lista.length / 4)); json = JSON.stringify(lista); }
    localStorage.setItem(chave, json);
  } catch { /* navegador sem espaço: segue sem guardar */ }
}
/** O que a Júlia precisa lembrar: a última pergunta, a última pessoa e o último resultado com conteúdo. */
function contextoDa(msgs: Mensagem[]) {
  let ultimaPergunta: string | undefined; let pessoa: { id: number; nome: string } | undefined; let ultima: any;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i];
    if (!ultimaPergunta && m.de === "eu" && !m.texto.startsWith("📎")) ultimaPergunta = m.texto.slice(0, 500);
    if (m.de === "julia") {
      if (!pessoa && m.r.sobre) pessoa = m.r.sobre;
      if (!ultima && (m.r.tabela || m.r.linhas?.length || m.r.planilha || (m.r.texto && m.r.titulo))) {
        const tab = m.r.tabela ?? (m.r.planilha ? { colunas: m.r.planilha.colunas, linhas: m.r.planilha.linhas.map((l) => l.map((c) => (c == null ? "" : String(c)))) } : undefined);
        ultima = {
          titulo: (m.r.titulo ?? m.r.planilha?.titulo)?.slice(0, 300),
          texto: m.r.texto?.slice(0, 4000),
          linhas: m.r.linhas?.slice(0, 80).map((l) => ({ rotulo: String(l.rotulo).slice(0, 200), valor: String(l.valor).slice(0, 2000) })),
          tabela: tab ? { colunas: tab.colunas.slice(0, 30).map((c) => String(c).slice(0, 120)), linhas: tab.linhas.slice(0, 400).map((l) => l.slice(0, 30).map((c) => String(c).slice(0, 300))) } : undefined,
        };
      }
    }
    if (ultimaPergunta && pessoa && ultima) break;
  }
  return { ultimaPergunta, pessoa, ultima };
}

/** Júlia — assistente do próprio sistema (sem IA externa). Administradores: tudo; usuários: só consultas. */
export function JuliaChat() {
  const auth = useSystemAuth() as { isAdmin?: boolean; isLoggedIn?: boolean; user?: { id?: number } | null };
  const { isAdmin, isLoggedIn } = auth;
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  // A conversa fica guardada neste navegador (por usuário) e volta quando a Júlia é aberta de novo
  const chaveConversa = `julia_conversa_${auth.user?.id ?? "x"}`;
  const [msgs, setMsgs] = useState<Mensagem[]>(() => lerConversa(chaveConversa) ?? [{ de: "julia", r: isAdmin === false ? BOAS_VINDAS_USUARIO : BOAS_VINDAS }]);
  useEffect(() => { const salva = lerConversa(chaveConversa); if (salva) setMsgs(salva); }, [chaveConversa]);
  useEffect(() => { guardarConversa(chaveConversa, msgs); }, [chaveConversa, msgs]);
  const limparConversa = () => { try { localStorage.removeItem(chaveConversa); } catch { /* sem armazenamento */ } setMsgs([{ de: "julia", r: isAdmin ? BOAS_VINDAS : BOAS_VINDAS_USUARIO }]); };
  useEffect(() => { setMsgs((m) => (m.length === 1 && m[0].de === "julia" ? [{ de: "julia", r: isAdmin ? BOAS_VINDAS : BOAS_VINDAS_USUARIO }] : m)); }, [isAdmin]);
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const utils = trpc.useUtils();
  const analisar = trpc.juliaFerias.analisar.useMutation();
  const lancar = trpc.juliaFerias.lancar.useMutation();
  const conferirFatura = trpc.juliaFaturas.conferir.useMutation();
  const executar = trpc.juliaAcao.executar.useMutation();
  const marcar = (idx: number, mud: Partial<{ estado: "aguardando" | "executando" | "feito" | "cancelado"; resultado: string }>) =>
    setMsgs((ms) => ms.map((x, k) => (k === idx && x.de === "julia" ? { ...x, ...mud } : x)));
  const confirmarAcao = async (idx: number) => {
    const m = msgs[idx];
    if (!m || m.de !== "julia" || !m.r.acao) return;
    marcar(idx, { estado: "executando" });
    try {
      const r = await executar.mutateAsync({ tipo: m.r.acao.tipo, itens: m.r.acao.itens.map((i) => ({ id: i.id, dados: i.dados })) });
      utils.invalidate();
      marcar(idx, { estado: "feito", resultado: `✓ Feito: ${r.ok} alteração(ões) gravada(s)${r.erros.length ? ` · ${r.erros.length} com erro` : ""}.` });
    } catch (e) {
      marcar(idx, { estado: "aguardando" });
      setMsgs((ms) => [...ms, { de: "julia", r: { texto: `Não consegui gravar: ${e instanceof Error ? e.message : "erro"}` } }]);
    }
  };
  const baixar = async (r: Resposta) => {
    try {
      if (r.planilha) await baixarPlanilhaJulia(r.planilha);
      if (r.ficha) await baixarFichaJulia(r.ficha.colaboradorId, r.ficha.formato);
      if (r.cards?.length) {
        const { baixarBlob, gerarCardAniversario, nomeArquivoCard } = await import("@/lib/cardAniversario");
        const { obterFotoAniversario } = await import("@/lib/fotosLocais");
        const semFoto: string[] = [];
        for (const c of r.cards) {
          const foto = await obterFotoAniversario((id) => utils.aniversarioFotos.obter.fetch({ colaboradorId: id }, { retry: false }), c.colaboradorId);
          if (!foto) { semFoto.push(c.nome.split(" ")[0].charAt(0) + c.nome.split(" ")[0].slice(1).toLowerCase()); continue; }
          baixarBlob(await gerarCardAniversario({ nome: c.nome, dia: c.dia, mes: c.mes, foto }), nomeArquivoCard(c.nome, c.dia, c.mes));
          if (r.cards.length > 1) await new Promise((ok) => setTimeout(ok, 600));
        }
        if (semFoto.length) {
          setMsgs((m) => [...m, { de: "julia", r: { texto: `Ainda sem foto: ${semFoto.join(", ")}. Envie em Relações → Aniversários (botão “Foto” ou “Enviar fotos do mês”).` } }]);
        }
      }
    } catch (e) {
      setMsgs((m) => [...m, { de: "julia", r: { texto: `Não consegui baixar: ${e instanceof Error ? e.message : "erro"}` } }]);
    }
  };
  const perguntar = trpc.julia.useMutation({
    onSuccess: (r) => {
      const resp = r as Resposta;
      setMsgs((m) => [...m, { de: "julia", r: resp }, ...(resp.previaFerias?.length ? [{ de: "previa" as const, arquivo: "pedido no chat", itens: resp.previaFerias as ItemFerias[], estado: "aguardando" as const }] : [])]);
      void baixar(resp);
    },
    onError: (e) => setMsgs((m) => [...m, { de: "julia", r: { texto: `Não consegui responder: ${e.message}` } }]),
  });
  useEffect(() => { fimRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, perguntar.isPending, lendo]);
  useEffect(() => { if (aberto) setTimeout(() => inputRef.current?.focus(), 50); }, [aberto]);
  if (!isLoggedIn) return null;

  const anexar = async (arq: File) => {
    setMsgs((m) => [...m, { de: "eu", texto: `📎 ${arq.name}` }]);
    setLendo(true);
    if (/\.pdf$/i.test(arq.name)) {
      try {
        if (arq.size > 8 * 1024 * 1024) throw new Error("PDF muito grande (máx. 8 MB).");
        const buf = new Uint8Array(await arq.arrayBuffer());
        let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, Array.from(buf.subarray(i, i + 0x8000)));
        const r = (await conferirFatura.mutateAsync({ nome: arq.name, base64: btoa(bin) })) as Resposta;
        setMsgs((m) => [...m, { de: "julia", r }]);
      } catch (e) {
        setMsgs((m) => [...m, { de: "julia", r: { texto: e instanceof Error ? e.message : "Não consegui ler o PDF." } }]);
      } finally { setLendo(false); }
      return;
    }
    try {
      const texto = await lerDocumentoFerias(arq);
      const itens = (await analisar.mutateAsync({ texto })) as ItemFerias[];
      if (!itens.length) setMsgs((m) => [...m, { de: "julia", r: { texto: "Não encontrei férias nesse documento. O modelo esperado é: NOME – dd/mm/aaaa a dd/mm/aaaa | N dias | observação (com “EMPRESA: X” separando as empresas). No Excel, colunas Nome, Saída, Fim/Dias e Observação." } }]);
      else setMsgs((m) => [...m, { de: "previa", arquivo: arq.name, itens, estado: "aguardando" }]);
    } catch (e) {
      setMsgs((m) => [...m, { de: "julia", r: { texto: e instanceof Error ? e.message : "Não consegui ler o documento." } }]);
    } finally { setLendo(false); }
  };

  const confirmar = async (idx: number) => {
    const m = msgs[idx];
    if (!m || m.de !== "previa") return;
    const itens = m.itens.filter((i) => (i.status === "ok" || i.status === "aviso") && i.colaboradorId && i.dataSaida && i.dataFim && i.dataRetorno);
    setMsgs((ms) => ms.map((x, k) => (k === idx && x.de === "previa" ? { ...x, estado: "lancando" } : x)));
    try {
      const r = await lancar.mutateAsync({ itens: itens.map((i) => ({
        colaboradorId: i.colaboradorId!, empresaId: i.empresaId ?? null, setorId: i.setorId ?? null,
        dataSaida: i.dataSaida!, dataFim: i.dataFim!, dataRetorno: i.dataRetorno!, diasGozados: i.diasGozados ?? 0,
        venda10: i.venda10 ?? "NAO", diasVendidos: i.diasVendidos ?? 0, periodoRef: i.periodoRef,
      })) });
      const ok = r.filter((x) => x.ok).length, falhas = r.filter((x) => !x.ok);
      utils.invalidate();
      setMsgs((ms) => ms.map((x, k) => (k === idx && x.de === "previa" ? { ...x, estado: "feito", resultado: `✓ ${ok} férias lançadas${falhas.length ? ` · ${falhas.length} não lançadas (${falhas.map((f) => f.mensagem).join("; ")})` : ""}. Os saldos já foram recalculados.` } : x)));
    } catch (e) {
      setMsgs((ms) => ms.map((x, k) => (k === idx && x.de === "previa" ? { ...x, estado: "aguardando" } : x)));
      setMsgs((ms) => [...ms, { de: "julia", r: { texto: `Não consegui lançar: ${e instanceof Error ? e.message : "erro"}` } }]);
    }
  };

  const ditado = useDitado(setTexto);
  const enviar = (p?: string) => {
    if (ditado.ouvindo) ditado.parar();
    const q = (p ?? texto).trim();
    if (!q || perguntar.isPending) return;
    setMsgs((m) => [...m, { de: "eu", texto: q }]);
    setTexto("");
    perguntar.mutate({ pergunta: q, contexto: contextoDa(msgs) });
  };

  return (
    <>
      {!aberto && (
        <button type="button" onClick={() => setAberto(true)} aria-label="Abrir a Júlia, assistente do sistema"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white shadow-lg transition-transform hover:scale-105"
          style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.42 0.18 280))", marginBottom: "env(safe-area-inset-bottom, 0px)" }}>
          <Sparkles className="h-4 w-4" /> Júlia
        </button>
      )}
      {aberto && (
        <section role="dialog" aria-label="Júlia, assistente do sistema"
          className="fixed bottom-4 right-4 z-[60] flex h-[min(640px,calc(100dvh-6rem))] w-[min(480px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
          <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254), oklch(0.22 0.08 270))" }}>
            <div className="flex h-9 w-9 items-center justify-center rounded-full" style={{ background: "oklch(0.48 0.20 252)" }}><Bot className="h-5 w-5" /></div>
            <div className="flex-1">
              <p className="text-sm font-bold leading-none">Júlia</p>
              <p className="mt-1 text-[11px] opacity-70">Assistente do sistema · lembra da conversa</p>
            </div>
            {msgs.length > 1 && <button type="button" onClick={() => { if (window.confirm("Apagar a conversa com a Júlia?")) limparConversa(); }} title="Limpar conversa"
              className="rounded px-2 py-1 text-[11px] opacity-80 hover:bg-white/10 hover:opacity-100">Limpar</button>}
            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="rounded p-1 opacity-80 hover:opacity-100"><X className="h-4 w-4" /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto bg-muted/30 p-3 text-sm">
            {msgs.map((m, i) => m.de === "eu" ? (
              <div key={i} className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 text-white" style={{ background: "oklch(0.48 0.20 252)" }}>{m.texto}</div>
            ) : m.de === "previa" ? (
              <div key={i} className="max-w-full rounded-2xl rounded-bl-sm border bg-card px-3 py-2.5 text-foreground/90">
                <PreviaFerias m={m} onConfirmar={() => void confirmar(i)}
                  onCancelar={() => setMsgs((ms) => ms.map((x, k) => (k === i && x.de === "previa" ? { ...x, estado: "cancelado" } : x)))} />
              </div>
            ) : (
              <div key={i} className="max-w-[95%] rounded-2xl rounded-bl-sm border bg-card px-3 py-2.5 text-foreground/90">
                <RespostaJulia r={m.r} onSugestao={enviar} />
                {m.r.link && (
                  <a href={m.r.link.url} target="_blank" rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700">{m.r.link.rotulo} ↗</a>
                )}
                {(m.r.planilha || m.r.ficha) && (
                  <button type="button" onClick={() => void baixar(m.r)} className="mt-2 rounded-md border px-2.5 py-1 text-[11px] hover:bg-muted">⬇ Baixar de novo</button>
                )}
                {m.r.acao && <AcaoPrevia a={m.r.acao} estado={m.estado} resultado={m.resultado}
                  onConfirmar={() => void confirmarAcao(i)} onCancelar={() => marcar(i, { estado: "cancelado" })} />}
              </div>
            ))}
            {perguntar.isPending && <div className="w-fit rounded-2xl border bg-card px-3 py-2 text-muted-foreground">Júlia está procurando…</div>}
            {lendo && <div className="w-fit rounded-2xl border bg-card px-3 py-2 text-muted-foreground">Júlia está lendo o documento e conferindo cada férias…</div>}
            <div ref={fimRef} />
          </div>
          {(ditado.ouvindo || ditado.erro) && (
            <div role="status" className={`border-t px-3 py-1.5 text-xs ${ditado.erro ? "text-amber-700 dark:text-amber-300" : "text-red-600 dark:text-red-400"}`}>
              {ditado.erro ?? "● Ouvindo… fale normalmente. Toque no quadrado para parar e depois em enviar."}
            </div>
          )}
          <form className="flex items-center gap-2 border-t p-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            <input ref={arquivoRef} type="file" accept=".docx,.xlsx,.xls,.csv,.doc,.pdf" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void anexar(f); }} />
            {isAdmin && <button type="button" onClick={() => arquivoRef.current?.click()} disabled={lendo} aria-label="Anexar Word/Excel de férias ou PDF de fatura"
              title="Anexar Word/Excel de férias ou PDF de fatura (AMIL, OdontoPrev, Zurich)" className="flex h-9 w-9 items-center justify-center rounded-full border text-muted-foreground hover:bg-muted disabled:opacity-40">
              <Paperclip className="h-4 w-4" />
            </button>}
            <input ref={inputRef} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500}
              placeholder={ditado.ouvindo ? "Pode falar… vou escrevendo aqui" : "Pergunte algo… ex.: plano do Igor Santos"} aria-label="Pergunta para a Júlia"
              className="flex-1 rounded-full border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30" />
            {ditado.suportado && (
              <button type="button" onClick={() => (ditado.ouvindo ? ditado.parar() : ditado.iniciar(texto))}
                aria-label={ditado.ouvindo ? "Parar de ouvir" : "Falar com a Júlia"} aria-pressed={ditado.ouvindo}
                title={ditado.ouvindo ? "Parar de ouvir" : "Falar: toque e fale, a Júlia vai escrevendo"}
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors ${ditado.ouvindo ? "border-red-500 bg-red-500 text-white" : "text-muted-foreground hover:bg-muted"}`}>
                {ditado.ouvindo && <span className="absolute inset-0 animate-ping rounded-full bg-red-500/40" aria-hidden />}
                {ditado.ouvindo ? <Square className="relative h-3.5 w-3.5 fill-current" /> : <Mic className="h-4 w-4" />}
              </button>
            )}
            <button type="submit" disabled={!texto.trim() || perguntar.isPending} aria-label="Enviar"
              className="flex h-9 w-9 items-center justify-center rounded-full text-white disabled:opacity-40" style={{ background: "oklch(0.48 0.20 252)" }}>
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
