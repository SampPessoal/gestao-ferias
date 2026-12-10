// Zorya › Importar folha: recebe do site do Zorya (app.usezorya.ai) a folha de ponto lida com a sessão do RH
// (abonos, observações, feriados, folgas, ausências) e guarda no sistema. A API oficial do Zorya não traz isso.
// A página do Zorya abre esta página e envia os dados por mensagem (postMessage); só aceitamos dessa origem.
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Quadro } from "@/components/PontoUI";
import { CheckCircle2, CloudDownload, History, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

const ORIGEM_ZORYA = "https://app.usezorya.ai";
type Pessoa = { idfuncionario: string; nome?: string; desde: string; ate: string; dias: Record<string, unknown> };

export default function ZoryaImportarFolha() {
  const status = trpc.zoryaFolha.status.useQuery(undefined, { refetchInterval: (q) => (q.state.data?.progresso?.rodando ? 3000 : false) });
  const sincronizar = trpc.zoryaFolha.sincronizar.useMutation({ onSettled: () => status.refetch() });
  const prog = status.data?.progresso;
  const hojeIso = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
  const menos40 = new Date(Date.now() - 40 * 864e5).toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
  const importar = trpc.zoryaFolha.importar.useMutation();
  const [log, setLog] = useState<string[]>([]);
  const [tot, setTot] = useState({ pessoas: 0, dias: 0, fim: false });
  const fila = useRef(Promise.resolve());
  const [colando, setColando] = useState(false);
  const anotar = (t: string) => setLog((l) => [`${new Date().toLocaleTimeString("pt-BR")} · ${t}`, ...l].slice(0, 200));

  /** Dados copiados no Zorya e colados aqui (Ctrl+V): {"tipo":"zorya-folha","pessoas":[...]} */
  async function colar(texto: string) {
    let dados: { tipo?: string; pessoas?: Pessoa[] };
    try { dados = JSON.parse(texto); } catch { anotar("O texto colado não são dados da folha do Zorya."); return; }
    if (dados?.tipo !== "zorya-folha" || !Array.isArray(dados.pessoas)) { anotar("O texto colado não são dados da folha do Zorya."); return; }
    setColando(true);
    let pessoas = 0, dias = 0;
    try {
      for (let i = 0; i < dados.pessoas.length; i += 25) {
        const r = await importar.mutateAsync({ pessoas: dados.pessoas.slice(i, i + 25) as never });
        pessoas += r.pessoas; dias += r.dias;
        setTot({ pessoas, dias, fim: false });
        anotar(`Gravados ${pessoas} de ${dados.pessoas.length} cadastros do Zorya`);
      }
      setTot({ pessoas, dias, fim: true });
      anotar(`Importação concluída: ${pessoas} cadastros, ${dias} dias com registro no Zorya.`);
      status.refetch();
    } catch (e) { anotar(`Erro: ${(e as Error).message}`); }
    setColando(false);
  }

  useEffect(() => {
    const anota = (t: string) => setLog((l) => [`${new Date().toLocaleTimeString("pt-BR")} · ${t}`, ...l].slice(0, 200));
    const ouvir = (ev: MessageEvent) => {
      if (ev.origin !== ORIGEM_ZORYA) return; // só o site do Zorya
      const m = ev.data as { tipo?: string; lote?: Pessoa[]; ultimo?: boolean; parte?: string };
      if (m?.tipo !== "zorya-folha" || !Array.isArray(m.lote)) return;
      const responder = (x: Record<string, unknown>) => (ev.source as Window | null)?.postMessage({ tipo: "gestao-rh-ok", ...x }, ORIGEM_ZORYA);
      fila.current = fila.current.then(async () => {
        try {
          let pessoas = 0, dias = 0;
          for (let i = 0; i < m.lote!.length; i += 40) {
            const r = await importar.mutateAsync({ pessoas: m.lote!.slice(i, i + 40) as never });
            pessoas += r.pessoas; dias += r.dias;
          }
          setTot((t) => ({ pessoas: t.pessoas + pessoas, dias: t.dias + dias, fim: !!m.ultimo }));
          anota(`${m.parte ?? "lote"}: ${pessoas} pessoa(s), ${dias} dia(s) com registro no Zorya`);
          responder({ parte: m.parte, pessoas, dias });
          if (m.ultimo) { anota("Importação concluída."); status.refetch(); }
        } catch (e) {
          anota(`Erro em ${m.parte ?? "lote"}: ${(e as Error).message}`);
          responder({ parte: m.parte, erro: (e as Error).message });
        }
      });
    };
    window.addEventListener("message", ouvir);
    if (window.opener) { try { window.opener.postMessage({ tipo: "gestao-rh-pronto" }, ORIGEM_ZORYA); } catch { /* sem acesso */ } }
    return () => window.removeEventListener("message", ouvir);
  }, []);

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="rounded-xl border bg-card px-5 py-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-600 mt-0.5" />
        <div className="text-sm space-y-1">
          <p className="font-semibold">Importar folha do Zorya</p>
          <p className="text-muted-foreground">Recebe do Zorya o que o RH registrou em cada dia (abono do dia ou de horas, observação, feriado, folga, ausência).
            Com isso, o relatório <strong>Pontos a corrigir</strong> deixa de acusar dias que já estão resolvidos no Zorya e mostra o motivo.
            Os dados vêm da API oficial do Zorya (atualização automática diária); colar dados copiados do Zorya fica como alternativa.</p>
          <p className="text-muted-foreground">Guardado hoje: <strong>{status.data?.pessoas ?? 0}</strong> colaborador(es)
            {status.data?.atualizadoEm ? <> · última importação em {new Date(status.data.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Bahia" })}</> : null}</p>
        </div>
      </div>
      <div className="rounded-xl border bg-card px-5 py-4 space-y-3">
        <div>
          <p className="text-sm font-medium">Atualizar pela API do Zorya (automático)</p>
          <p className="text-xs text-muted-foreground">O sistema já atualiza sozinho todo dia os últimos 40 dias, pela mesma chave das marcações (Dias da folha de ponto).
            Use os botões para atualizar agora.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="gap-1.5" disabled={!!prog?.rodando || sincronizar.isPending} onClick={() => sincronizar.mutate({ inicio: menos40, fim: hojeIso })}>
            <CloudDownload className="w-4 h-4" />Atualizar últimos 40 dias
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5" disabled={!!prog?.rodando || sincronizar.isPending} onClick={() => sincronizar.mutate({ inicio: "2017-10-01", fim: hojeIso })}>
            <History className="w-4 h-4" />Puxar histórico completo (desde 10/2017)
          </Button>
        </div>
        {prog && (prog.rodando || prog.terminouEm) && (
          <div className="text-xs rounded-md border bg-muted/30 px-3 py-2 space-y-1.5">
            <p className="flex items-center gap-1.5">
              {prog.rodando ? <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" /> : prog.erro ? null : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
              {prog.rodando ? "Buscando no Zorya…" : prog.erro ? <span className="text-red-600">Erro: {prog.erro}</span> : "Atualizado"}
              <span className="text-muted-foreground"> · {prog.inicio.split("-").reverse().join("/")} a {prog.fim.split("-").reverse().join("/")} · {prog.feitos} de {prog.total} meses · {prog.dias} dias com anotação
                {prog.origem === "automatica" ? " · automática" : ""}{prog.terminouEm && !prog.rodando ? ` · ${new Date(prog.terminouEm).toLocaleString("pt-BR", { timeZone: "America/Bahia" })}` : ""}</span>
            </p>
            {prog.rodando && prog.total > 0 && <div className="h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-blue-600 transition-all" style={{ width: `${Math.round((prog.feitos / prog.total) * 100)}%` }} /></div>}
          </div>
        )}
      </div>
      <div className="rounded-xl border bg-card px-5 py-4 space-y-2">
        <p className="text-sm font-medium">Colar dados copiados do Zorya (alternativa manual)</p>
        <textarea
          aria-label="Colar dados do Zorya"
          placeholder={colando ? "Gravando…" : "Clique aqui e cole (Ctrl+V) os dados copiados no Zorya"}
          disabled={colando}
          className="w-full h-24 rounded-md border bg-muted/30 px-3 py-2 text-xs font-mono"
          value=""
          onChange={() => {}}
          onPaste={(e) => { e.preventDefault(); colar(e.clipboardData.getData("text")); }}
        />
      </div>
      <Quadro titulo={<span className="inline-flex items-center gap-2">{tot.fim ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <Loader2 className="w-4 h-4 animate-spin text-blue-600" />}
        {tot.fim ? "Importação concluída" : "Aguardando dados do Zorya…"}</span>}
        extra={<span className="tabular-nums">{tot.pessoas} pessoa(s) · {tot.dias} dia(s)</span>}>
        <div className="max-h-[50vh] overflow-y-auto px-4 py-3 font-mono text-xs space-y-1">
          {log.length ? log.map((l, i) => <p key={i}>{l}</p>) : <p className="text-muted-foreground">Nada recebido ainda.</p>}
        </div>
      </Quadro>
    </div>
  );
}
