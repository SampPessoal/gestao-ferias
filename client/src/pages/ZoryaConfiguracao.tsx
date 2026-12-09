// Zorya › Configuração (administradores): token da API e empregadores (employerId).
import { useEffect, useState } from "react";
import { CheckCircle2, Fingerprint, KeyRound, Loader2, Plus, RefreshCw, ShieldCheck, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

type Emp = { id: string; nome: string };

export default function ZoryaConfiguracao() {
  const utils = trpc.useUtils();
  const { data: st, isLoading } = trpc.zorya.config.useQuery();
  const [token, setToken] = useState("");
  const [emps, setEmps] = useState<Emp[]>([]);
  useEffect(() => { if (st) setEmps(st.empregadores.length ? st.empregadores : [{ id: "", nome: "" }]); }, [st]);

  const validos = emps.map((e) => ({ id: e.id.trim(), nome: e.nome.trim() })).filter((e) => e.id);
  const invalidar = () => { utils.zorya.config.invalidate(); utils.zorya.status.invalidate(); utils.zorya.registros.invalidate(); };

  const testar = trpc.zorya.testar.useMutation({
    onSuccess: (r) => toast.success(`Conectado! Hoje o Zorya tem ${r.registros} marcações de ${r.colaboradores} colaboradores.`),
    onError: (e) => toast.error(e.message),
  });
  const salvar = trpc.zorya.salvar.useMutation({
    onSuccess: () => { toast.success("Configuração salva."); setToken(""); invalidar(); },
    onError: (e) => toast.error(e.message),
  });
  const remover = trpc.zorya.remover.useMutation({
    onSuccess: () => { toast.success("Token removido."); setToken(""); invalidar(); },
    onError: (e) => toast.error(e.message),
  });
  const mudar = (i: number, campo: keyof Emp, v: string) => setEmps((l) => l.map((e, j) => (j === i ? { ...e, [campo]: v } : e)));

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <Fingerprint className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Configuração do Zorya</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>Acesso à API de controle de ponto (só administradores)</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-sky-100 dark:bg-sky-950"><KeyRound className="w-4 h-4 text-sky-600" /></div>
          <div className="flex-1">
            <p className="text-sm font-semibold">Conexão com a API do Zorya</p>
            <p className="text-xs text-muted-foreground">Token de acesso (Bearer) e os empregadores cujos registros de ponto serão consultados.</p>
          </div>
          {st && (st.configurado
            ? <span className="text-xs font-semibold px-2 py-1 rounded-full bg-emerald-100 text-emerald-700">Conectado</span>
            : <span className="text-xs font-semibold px-2 py-1 rounded-full bg-amber-100 text-amber-800">Não configurado</span>)}
        </div>

        {isLoading || !st ? <div className="p-5 space-y-3">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div> : (
          <div className="p-5 space-y-5">
            {!st.tabela && st.origem !== "ambiente" && (
              <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">
                Para salvar por esta tela, é preciso criar a tabela de configurações no banco (migração 20261204_configuracao.sql). Dá para testar o token antes disso.
              </p>
            )}
            {st.configurado && (
              <div className="flex flex-wrap items-center gap-2 text-sm rounded-lg bg-muted/40 px-3 py-2">
                <KeyRound className="w-4 h-4 text-muted-foreground" />
                <span>Token guardado: <strong className="font-mono">{st.final}</strong></span>
                <span className="text-xs text-muted-foreground">
                  {st.origem === "ambiente" ? "(vem da variável ZORYA_API_TOKEN do Railway)" : st.atualizadoEm ? `· salvo em ${new Date(st.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Bahia" })}${st.atualizadoPor ? ` por ${st.atualizadoPor}` : ""}` : ""}
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="token-zorya" className="text-sm font-medium">{st.configurado ? "Trocar o token" : "Token da API do Zorya"}</label>
              <Input id="token-zorya" type="password" autoComplete="off" spellCheck={false}
                placeholder={st.configurado ? "Deixe em branco para manter o atual" : "Cole aqui o token de acesso"}
                value={token} onChange={(e) => setToken(e.target.value)} className="font-mono" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">Empregadores</label>
                <Button variant="ghost" size="sm" className="gap-1 h-7" onClick={() => setEmps((l) => [...l, { id: "", nome: "" }])}><Plus className="w-3.5 h-3.5" />Adicionar</Button>
              </div>
              <p className="text-[11px] text-muted-foreground">O <strong>ID do empregador</strong> é o identificador da empresa no Zorya (parâmetro employerId). O nome é só para aparecer nas telas.</p>
              <div className="space-y-2">
                {emps.map((e, i) => (
                  <div key={i} className="flex gap-2">
                    <Input placeholder="Nome (ex.: Sudoeste)" value={e.nome} onChange={(ev) => mudar(i, "nome", ev.target.value)} className="flex-1" />
                    <Input placeholder="ID do empregador" value={e.id} onChange={(ev) => mudar(i, "id", ev.target.value)} className="flex-1 font-mono" spellCheck={false} />
                    <Button variant="ghost" size="icon" className="text-red-600 hover:text-red-700 shrink-0" title="Remover" onClick={() => setEmps((l) => l.filter((_, j) => j !== i))}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="outline" className="gap-1.5" disabled={testar.isPending || (!token && !st.configurado) || !validos.length}
                onClick={() => testar.mutate({ token: token || undefined, empregadores: validos.map((e) => e.id) })}>
                {testar.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />} Testar
              </Button>
              <Button className="gap-1.5" disabled={salvar.isPending || (!token && !st.configurado)}
                onClick={() => salvar.mutate({ token: token || undefined, empregadores: validos })}>
                {salvar.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Salvar
              </Button>
              {st.origem === "tela" && (
                <Button variant="ghost" className="gap-1.5 text-red-600 hover:text-red-700 hover:bg-red-50 ml-auto" disabled={remover.isPending} onClick={() => remover.mutate()}>
                  <Trash2 className="w-4 h-4" /> Remover token
                </Button>
              )}
            </div>

            <div className="rounded-lg border border-blue-100 bg-blue-50/60 dark:bg-blue-950/20 dark:border-blue-900 px-3 py-2.5 text-xs text-blue-900 dark:text-blue-200 space-y-1">
              <p className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="w-3.5 h-3.5" /> Segurança</p>
              <p>O token fica guardado cifrado no servidor; a tela só mostra os 4 últimos caracteres. As consultas ao Zorya são feitas pelo servidor — o token nunca vai para o navegador.</p>
              <p>Os colaboradores do Zorya são ligados ao cadastro do RH pela matrícula (campo "código" do colaborador).</p>
            </div>
          </div>
        )}
      </div>

      <ZoryaSincronizacao />
      </div>
    </div>
  );
}

const hojeBahia = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Bahia" });
const diasAtras = (n: number) => { const d = new Date(`${hojeBahia()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };

function ZoryaSincronizacao() {
  const utils = trpc.useUtils();
  const { data: st, isLoading } = trpc.zoryaSync.status.useQuery(undefined, { refetchInterval: 60_000 });
  const [inicio, setInicio] = useState(() => diasAtras(7));
  const [fim, setFim] = useState(hojeBahia);
  const sincronizar = trpc.zoryaSync.sincronizar.useMutation({
    onSuccess: (r) => { toast.success(`Sincronizado: ${r.marcacoes} marcações de ${r.colaboradores} colaboradores.`); utils.zoryaSync.status.invalidate(); utils.pendencias.listar.invalidate(); },
    onError: (e) => { toast.error(e.message); utils.zoryaSync.status.invalidate(); },
  });
  const u = st?.ultima;
  const fmt = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Bahia" });

  return (
    <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-emerald-100 dark:bg-emerald-950"><RefreshCw className="w-4 h-4 text-emerald-600" /></div>
        <div className="flex-1">
          <p className="text-sm font-semibold">Sincronização automática</p>
          <p className="text-xs text-muted-foreground">A cada 30 minutos o sistema copia as marcações dos últimos 3 dias; uma vez por dia refaz os últimos 40 dias (pega as solicitações de ajuste aprovadas depois). A cópia alimenta as Pendências e é usada se o Zorya ficar fora do ar.</p>
        </div>
        {st && (st.tabela
          ? <span className={`text-xs font-semibold px-2 py-1 rounded-full ${u && !u.ok ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"}`}>{u && !u.ok ? "Com erro" : "Ativa"}</span>
          : <span className="text-xs font-semibold px-2 py-1 rounded-full bg-amber-100 text-amber-800">Aguardando tabela</span>)}
      </div>
      {isLoading || !st ? <div className="p-5"><Skeleton className="h-16" /></div> : (
        <div className="p-5 space-y-4">
          {!st.tabela ? (
            <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">
              Para guardar as marcações, é preciso criar a tabela "zoryaMarcacao" no banco (migração 20261205_zorya_marcacao.sql). Enquanto isso, a tela de Registros de Ponto continua consultando o Zorya na hora.
            </p>
          ) : (<>
            <div className="grid sm:grid-cols-3 gap-3 text-sm">
              <div className="rounded-lg bg-muted/40 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Última sincronização</p>
                <p className="font-medium">{u ? fmt(u.quando) : "Ainda não rodou"}</p>
                {u && <p className="text-xs text-muted-foreground">{u.origem === "manual" ? `manual${u.por ? ` (${u.por})` : ""}` : "automática"} · {u.inicio.split("-").reverse().join("/")} a {u.fim.split("-").reverse().join("/")}</p>}
              </div>
              <div className="rounded-lg bg-muted/40 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Resultado</p>
                {u ? (u.ok ? <p className="font-medium text-emerald-700">{u.marcacoes} marcações · {u.colaboradores} colaboradores</p> : <p className="font-medium text-red-600 text-xs">{u.erro}</p>) : <p className="text-muted-foreground">—</p>}
              </div>
              <div className="rounded-lg bg-muted/40 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">Guardadas no sistema</p>
                <p className="font-medium">{st.guardadas.toLocaleString("pt-BR")} marcações</p>
                {st.desde && <p className="text-xs text-muted-foreground">desde {st.desde.split("-").reverse().join("/")}</p>}
              </div>
            </div>
            {!st.automatica && <p className="text-xs text-amber-700">A rotina automática está desligada neste servidor (variável ZORYA_SYNC=off).</p>}
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Sincronizar de</label>
                <Input type="date" value={inicio} max={fim} onChange={(e) => setInicio(e.target.value)} className="w-40" />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">até</label>
                <Input type="date" value={fim} min={inicio} onChange={(e) => setFim(e.target.value)} className="w-40" />
              </div>
              <Button variant="outline" className="gap-1.5" disabled={sincronizar.isPending || st.rodando || fim < inicio} onClick={() => sincronizar.mutate({ inicio, fim })}>
                {sincronizar.isPending || st.rodando ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} Sincronizar agora
              </Button>
              <p className="text-[11px] text-muted-foreground basis-full">Use para trazer um período antigo (até 62 dias por vez). O período escolhido é substituído pela versão atual do Zorya.</p>
            </div>
          </>)}
        </div>
      )}
    </div>
  );
}
