// Zorya › Importar folha: recebe do site do Zorya (app.usezorya.ai) a folha de ponto lida com a sessão do RH
// (abonos, observações, feriados, folgas, ausências) e guarda no sistema. A API oficial do Zorya não traz isso.
// A página do Zorya abre esta página e envia os dados por mensagem (postMessage); só aceitamos dessa origem.
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Quadro } from "@/components/PontoUI";
import { CheckCircle2, Loader2, ShieldCheck } from "lucide-react";

const ORIGEM_ZORYA = "https://app.usezorya.ai";
type Pessoa = { idfuncionario: string; nome?: string; desde: string; ate: string; dias: Record<string, unknown> };

export default function ZoryaImportarFolha() {
  const status = trpc.zoryaFolha.status.useQuery();
  const importar = trpc.zoryaFolha.importar.useMutation();
  const [log, setLog] = useState<string[]>([]);
  const [tot, setTot] = useState({ pessoas: 0, dias: 0, fim: false });
  const fila = useRef(Promise.resolve());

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
            Esta página só aceita dados enviados pelo site do Zorya.</p>
          <p className="text-muted-foreground">Guardado hoje: <strong>{status.data?.pessoas ?? 0}</strong> colaborador(es)
            {status.data?.atualizadoEm ? <> · última importação em {new Date(status.data.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Bahia" })}</> : null}</p>
        </div>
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
