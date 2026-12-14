// Pendências do mês: o que precisa de atenção do RH, numa tela só.
import { useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, ArrowRight, Mail, Send, Cake, CheckCircle2, ChevronDown, ClipboardCheck, ClipboardList, Gift, Palmtree, Stethoscope, UserX, UserCog, RefreshCw, Fingerprint, Hourglass, ShieldAlert, LogOut } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSystemAuth } from "@/hooks/useSystemAuth";
import { toast } from "sonner";

function ResumoEmail({ aberto, onClose }: { aberto: boolean; onClose: () => void }) {
  const { data, isLoading } = trpc.resumo.previa.useQuery(undefined, { enabled: aberto });
  const enviar = trpc.resumo.enviarAgora.useMutation({
    onSuccess: (r) => r.enviado ? toast.success(`Resumo enviado para ${r.para?.join(", ")}.`) : toast.error(r.motivo ?? "Não foi enviado."),
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2 text-base"><Mail className="w-4 h-4 text-blue-600" /> Resumo semanal por e-mail</DialogTitle></DialogHeader>
        {isLoading || !data ? <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div> : (
          <div className="space-y-3">
            <p className={`text-xs rounded-lg border px-3 py-2 ${data.configurado ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
              {data.configurado
                ? <>Vai sozinho toda segunda-feira de manhã para <strong>{data.para.join(", ")}</strong>.</>
                : <>O envio ainda não está ligado: falta a chave do serviço de e-mail e os e-mails do RH, em Gestão › Avisos automáticos. Enquanto isso, esta é a prévia do que vai chegar.</>}
            </p>
            <p className="text-sm font-semibold">{data.assunto}</p>
            {data.blocos.map((b) => (
              <div key={b.titulo} className="rounded-lg border px-3 py-2">
                <p className="text-sm font-semibold">{b.titulo}</p>
                {b.linhas.length ? <ul className="mt-1 text-xs text-muted-foreground list-disc pl-4 space-y-0.5">{b.linhas.map((l, i) => <li key={i}>{l}</li>)}</ul> : <p className="text-xs text-muted-foreground mt-1">Nada nesta semana.</p>}
              </div>
            ))}
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={onClose}>Fechar</Button>
              <Button size="sm" className="gap-1.5" disabled={!data.configurado || enviar.isPending} onClick={() => enviar.mutate()}>
                <Send className="w-3.5 h-3.5" />{enviar.isPending ? "Enviando..." : "Enviar agora"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const ICONES: Record<string, { icon: typeof Cake; cor: string }> = {
  desligados: { icon: UserX, cor: "#dc2626" },
  exames: { icon: ClipboardList, cor: "#0891b2" },
  ferias: { icon: Palmtree, cor: "#059669" },
  bonus: { icon: Gift, cor: "#d97706" },
  fotos: { icon: Cake, cor: "#db2777" },
  cadastro: { icon: UserCog, cor: "#6366f1" },
  atestados: { icon: Stethoscope, cor: "#7c3aed" },
  ponto: { icon: Fingerprint, cor: "#0284c7" },
  experiencia: { icon: Hourglass, cor: "#ea580c" },
  jornada: { icon: ShieldAlert, cor: "#b91c1c" },
  desligamento: { icon: LogOut, cor: "#9a3412" },
};
// Ordem de importância na tela
const ORDEM = ["desligados", "desligamento", "experiencia", "exames", "ferias", "ponto", "jornada", "bonus", "fotos", "cadastro", "atestados"];

export default function Pendencias() {
  const { data, isLoading, refetch, isFetching } = trpc.pendencias.listar.useQuery(undefined, { staleTime: 60_000 });
  const [abertas, setAbertas] = useState<Record<string, boolean>>({});
  const [resumoAberto, setResumoAberto] = useState(false);
  const { isAdmin } = useSystemAuth();
  const secoes = (data?.secoes ?? []).slice().sort((a, b) => ORDEM.indexOf(a.chave) - ORDEM.indexOf(b.chave));
  const total = secoes.reduce((t, s) => t + s.itens.length, 0);
  const urgentes = secoes.reduce((t, s) => t + s.itens.filter((i) => i.urgente).length, 0);
  const hojeBr = data?.hoje ? `${data.hoje.slice(8, 10)}/${data.hoje.slice(5, 7)}/${data.hoje.slice(0, 4)}` : "";

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex flex-wrap items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <ClipboardCheck className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Pendências</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>
              O que precisa de atenção do RH{hojeBr ? ` · atualizado em ${hojeBr}` : ""}
            </p>
          </div>
          {isAdmin && (
            <Button variant="outline" size="sm" className="gap-1.5 bg-transparent text-white border-white/20 hover:bg-white/10 hover:text-white" onClick={() => setResumoAberto(true)}>
              <Mail className="w-3.5 h-3.5" /> Resumo por e-mail
            </Button>
          )}
          <Button variant="outline" size="sm" className="gap-1.5 bg-transparent text-white border-white/20 hover:bg-white/10 hover:text-white" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} /> Atualizar
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{[...Array(6)].map((_, i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
      ) : (
        <>
          <div className={`rounded-xl border px-4 py-3 flex items-center gap-3 ${total === 0 ? "border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30" : urgentes ? "border-red-200 bg-red-50 dark:bg-red-950/30" : "border-amber-200 bg-amber-50 dark:bg-amber-950/30"}`}>
            {total === 0 ? <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" /> : <AlertTriangle className={`w-5 h-5 shrink-0 ${urgentes ? "text-red-600" : "text-amber-600"}`} />}
            <p className="text-sm">
              {total === 0
                ? <strong>Tudo em ordem. Nenhuma pendência agora.</strong>
                : <><strong>{total} pendência{total > 1 ? "s" : ""}</strong>{urgentes ? <> · <span className="text-red-700 dark:text-red-300 font-semibold">{urgentes} urgente{urgentes > 1 ? "s" : ""}</span></> : null}. Clique em cada quadro para ver os nomes.</>}
            </p>
          </div>

          {!!data?.falhas?.length && (
            <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">
              Não consegui carregar agora: {data.falhas.join(", ")}. Clique em Atualizar daqui a pouco.
            </p>
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
            {secoes.map((s) => {
              const ic = ICONES[s.chave] ?? { icon: ClipboardList, cor: "#64748b" };
              const Icon = ic.icon;
              const nUrg = s.itens.filter((i) => i.urgente).length;
              const aberta = abertas[s.chave] ?? (s.itens.length > 0 && s.itens.length <= 6);
              return (
                <div key={s.chave} className="rounded-xl border bg-card shadow-sm overflow-hidden">
                  <button type="button" aria-expanded={aberta} disabled={!s.itens.length}
                    onClick={() => setAbertas((a) => ({ ...a, [s.chave]: !aberta }))}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/30 disabled:hover:bg-transparent disabled:cursor-default">
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{ background: `${ic.cor}1a` }}>
                      <Icon className="w-4 h-4" style={{ color: ic.cor }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-foreground">{s.titulo}</p>
                      <p className="text-xs text-muted-foreground">{s.descricao}</p>
                    </div>
                    {s.itens.length ? (
                      <span className="flex items-center gap-1.5">
                        {nUrg > 0 && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300">{nUrg} urgente{nUrg > 1 ? "s" : ""}</span>}
                        <span className="text-lg font-bold tabular-nums" style={{ color: ic.cor }}>{s.itens.length}</span>
                        <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${aberta ? "rotate-180" : ""}`} />
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="w-4 h-4" /> em dia</span>
                    )}
                  </button>
                  {aberta && s.itens.length > 0 && (
                    <div className="border-t">
                      <ul className="max-h-80 overflow-y-auto divide-y divide-border/50">
                        {s.itens.map((it, i) => (
                          <li key={`${it.id ?? "x"}-${i}`} className="flex items-center gap-2 px-4 py-2 text-sm">
                            {it.urgente && <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" aria-label="urgente" />}
                            <div className="flex-1 min-w-0">
                              {it.id ? <Link href={`/colaboradores/${it.id}`} className="font-medium text-foreground hover:text-blue-600 hover:underline">{it.nome}</Link> : <span className="font-medium">{it.nome}</span>}
                              <p className="text-xs text-muted-foreground">{it.detalhe}</p>
                            </div>
                          </li>
                        ))}
                      </ul>
                      <Link href={s.link} className="flex items-center justify-end gap-1 px-4 py-2 border-t text-xs font-semibold text-blue-600 hover:bg-muted/30">
                        Abrir a página <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      <ResumoEmail aberto={resumoAberto} onClose={() => setResumoAberto(false)} />
    </div>
  );
}
