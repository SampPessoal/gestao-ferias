import { useEffect, useRef, useState } from "react";
import { Bot, Send, X, Sparkles } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useSystemAuth } from "@/hooks/useSystemAuth";

type Resposta = {
  texto: string; titulo?: string;
  linhas?: { rotulo: string; valor: string }[];
  tabela?: { colunas: string[]; linhas: string[][] };
  sugestoes?: string[];
};
type Mensagem = { de: "eu"; texto: string } | { de: "julia"; r: Resposta };

const BOAS_VINDAS: Resposta = {
  texto: "Oi! Eu sou a Júlia, assistente do sistema. Pergunte sobre um colaborador — nascimento, admissão, cargo, plano (com nº do beneficiário e dependentes), benefícios, férias ou folgas — ou peça listas como aniversariantes e férias do mês.",
  sugestoes: ["Data de nascimento do Igor Santos", "Plano do Wellington Wanderley", "Benefícios da Ana Carolina", "Aniversariantes de dezembro", "Quem está de férias em dezembro?"],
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

/** Júlia — assistente do próprio sistema (sem IA externa). Só para administradores. */
export function JuliaChat() {
  const { isAdmin } = useSystemAuth() as { isAdmin?: boolean };
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [msgs, setMsgs] = useState<Mensagem[]>([{ de: "julia", r: BOAS_VINDAS }]);
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const perguntar = trpc.julia.useMutation({
    onSuccess: (r) => setMsgs((m) => [...m, { de: "julia", r: r as Resposta }]),
    onError: (e) => setMsgs((m) => [...m, { de: "julia", r: { texto: `Não consegui responder: ${e.message}` } }]),
  });
  useEffect(() => { fimRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, perguntar.isPending]);
  useEffect(() => { if (aberto) setTimeout(() => inputRef.current?.focus(), 50); }, [aberto]);
  if (!isAdmin) return null;

  const enviar = (p?: string) => {
    const q = (p ?? texto).trim();
    if (!q || perguntar.isPending) return;
    setMsgs((m) => [...m, { de: "eu", texto: q }]);
    setTexto("");
    perguntar.mutate({ pergunta: q });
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
          className="fixed bottom-4 right-4 z-50 flex h-[min(620px,calc(100vh-2rem))] w-[min(440px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border bg-card shadow-2xl">
          <header className="flex items-center gap-3 px-4 py-3 text-white" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254), oklch(0.22 0.08 270))" }}>
            <div className="flex h-9 w-9 items-center justify-center rounded-full" style={{ background: "oklch(0.48 0.20 252)" }}><Bot className="h-5 w-5" /></div>
            <div className="flex-1">
              <p className="text-sm font-bold leading-none">Júlia</p>
              <p className="mt-1 text-[11px] opacity-70">Assistente do sistema · os dados não saem do sistema</p>
            </div>
            <button type="button" onClick={() => setAberto(false)} aria-label="Fechar" className="rounded p-1 opacity-80 hover:opacity-100"><X className="h-4 w-4" /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto bg-muted/30 p-3 text-sm">
            {msgs.map((m, i) => m.de === "eu" ? (
              <div key={i} className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 text-white" style={{ background: "oklch(0.48 0.20 252)" }}>{m.texto}</div>
            ) : (
              <div key={i} className="max-w-[95%] rounded-2xl rounded-bl-sm border bg-card px-3 py-2.5 text-foreground/90">
                <RespostaJulia r={m.r} onSugestao={enviar} />
              </div>
            ))}
            {perguntar.isPending && <div className="w-fit rounded-2xl border bg-card px-3 py-2 text-muted-foreground">Júlia está procurando…</div>}
            <div ref={fimRef} />
          </div>
          <form className="flex items-center gap-2 border-t p-2" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
            <input ref={inputRef} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500}
              placeholder="Pergunte algo… ex.: plano do Igor Santos" aria-label="Pergunta para a Júlia"
              className="flex-1 rounded-full border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30" />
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
