// Configurações (administradores): integração da Júlia com a IA do Gemini.
import { useEffect, useState } from "react";
import { CheckCircle2, ExternalLink, KeyRound, Loader2, Settings, ShieldCheck, Sparkles, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function Configuracoes() {
  const utils = trpc.useUtils();
  const { data: st, isLoading } = trpc.ia.status.useQuery();
  const [token, setToken] = useState("");
  const [modelo, setModelo] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [modelos, setModelos] = useState<string[]>([]);
  useEffect(() => { if (st) { setModelo(st.modelo); setAtivo(st.configurado ? st.ativo : true); } }, [st]);

  const testar = trpc.ia.testar.useMutation({
    onSuccess: (r) => { setModelos(r.modelos); toast.success(`Conectado! O Gemini respondeu: "${r.resposta.slice(0, 60)}"`); },
    onError: (e) => toast.error(e.message),
  });
  const salvar = trpc.ia.salvar.useMutation({
    onSuccess: () => { toast.success("Configuração salva."); setToken(""); utils.ia.status.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const remover = trpc.ia.remover.useMutation({
    onSuccess: () => { toast.success("Token removido."); setToken(""); setModelos([]); utils.ia.status.invalidate(); },
    onError: (e) => toast.error(e.message),
  });
  const opcoes = Array.from(new Set([modelo, st?.modeloPadrao ?? "", ...modelos].filter(Boolean)));

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <Settings className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Assistente Júlia</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>Parâmetros do sistema (só administradores)</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 items-start">
      <div className="xl:col-span-2 rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-violet-100 dark:bg-violet-950"><Sparkles className="w-4 h-4 text-violet-600" /></div>
          <div className="flex-1">
            <p className="text-sm font-semibold">Inteligência artificial da Júlia (Google Gemini)</p>
            <p className="text-xs text-muted-foreground">Quando a Júlia não souber responder, ela pergunta ao Gemini. Também dá para começar a pergunta com "Gemini," para ir direto.</p>
          </div>
          {st && (st.configurado
            ? <span className={`text-xs font-semibold px-2 py-1 rounded-full ${st.ativo ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{st.ativo ? "Ligada" : "Desligada"}</span>
            : <span className="text-xs font-semibold px-2 py-1 rounded-full bg-amber-100 text-amber-800">Não configurada</span>)}
        </div>

        {isLoading || !st ? <div className="p-5 space-y-3">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div> : (
          <div className="p-5 space-y-4">
            {!st.tabela && st.origem !== "ambiente" && (
              <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">
                Para salvar o token por esta tela, o Juaci precisa criar a tabela de configurações no banco (migração 20261204_configuracao.sql). Dá para testar o token antes disso.
              </p>
            )}
            {st.configurado && (
              <div className="flex flex-wrap items-center gap-2 text-sm rounded-lg bg-muted/40 px-3 py-2">
                <KeyRound className="w-4 h-4 text-muted-foreground" />
                <span>Token guardado: <strong className="font-mono">{st.final}</strong></span>
                <span className="text-xs text-muted-foreground">
                  {st.origem === "ambiente" ? "(vem da variável GEMINI_API_KEY do Railway)" : st.atualizadoEm ? `· salvo em ${new Date(st.atualizadoEm).toLocaleString("pt-BR", { timeZone: "America/Bahia" })}${st.atualizadoPor ? ` por ${st.atualizadoPor}` : ""}` : ""}
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="token-gemini" className="text-sm font-medium">{st.configurado ? "Trocar o token" : "Token (chave de API do Gemini)"}</label>
              <Input id="token-gemini" type="password" autoComplete="off" spellCheck={false} placeholder={st.configurado ? "Deixe em branco para manter o atual" : "Cole aqui a chave (começa com AIza...)"}
                value={token} onChange={(e) => setToken(e.target.value)} className="font-mono" />
              <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline">
                Gerar uma chave no Google AI Studio <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Modelo</label>
                <Select value={modelo} onValueChange={setModelo}>
                  <SelectTrigger><SelectValue placeholder="Escolha o modelo" /></SelectTrigger>
                  <SelectContent>{opcoes.map((m) => <SelectItem key={m} value={m}>{m}{m === st.modeloPadrao ? " (recomendado)" : ""}</SelectItem>)}</SelectContent>
                </Select>
                <p className="text-[11px] text-muted-foreground">Clique em "Testar" para ver todos os modelos que a sua chave pode usar.</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Usar na Júlia</label>
                <label className="flex items-center gap-2.5 rounded-lg border px-3 py-2 cursor-pointer">
                  <input type="checkbox" className="h-4 w-4 accent-violet-600" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
                  <span className="text-sm">{ativo ? "Ligada: a Júlia pergunta ao Gemini" : "Desligada"}</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="outline" className="gap-1.5" disabled={testar.isPending || (!token && !st.configurado)} onClick={() => testar.mutate({ token: token || undefined, modelo })}>
                {testar.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />} Testar
              </Button>
              <Button className="gap-1.5 bg-violet-600 hover:bg-violet-500 text-white" disabled={salvar.isPending || (!token && st.origem !== "tela") || !modelo} onClick={() => salvar.mutate({ token: token || undefined, modelo, ativo })}>
                {salvar.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Salvar
              </Button>
              {st.origem === "tela" && (
                <Button variant="ghost" className="gap-1.5 text-red-600 hover:text-red-700 hover:bg-red-50 ml-auto" disabled={remover.isPending} onClick={() => remover.mutate()}>
                  <Trash2 className="w-4 h-4" /> Remover token
                </Button>
              )}
            </div>

          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-blue-100 dark:bg-blue-950"><Sparkles className="w-4 h-4 text-blue-600" /></div>
            <p className="text-sm font-semibold">Como funciona</p>
          </div>
          <ol className="p-5 space-y-3 text-sm">
            {[
              ["Gere a chave", "No Google AI Studio, entre com uma conta Google e clique em \"Create API key\"."],
              ["Teste", "Cole a chave aqui e clique em Testar para ver se o Gemini responde."],
              ["Salve", "Escolha o modelo, deixe \"Usar na Júlia\" marcado e clique em Salvar."],
              ["Pergunte à Júlia", "Quando ela não souber, pergunta ao Gemini. Comece com \"Gemini,\" para ir direto."],
            ].map(([t, d], i) => (
              <li key={t} className="flex gap-3">
                <span className="w-6 h-6 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300 text-xs font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                <div><p className="font-medium leading-tight">{t}</p><p className="text-xs text-muted-foreground mt-0.5">{d}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center bg-emerald-100 dark:bg-emerald-950"><ShieldCheck className="w-4 h-4 text-emerald-600" /></div>
            <p className="text-sm font-semibold">Privacidade (LGPD)</p>
          </div>
          <div className="p-5 space-y-2 text-xs text-muted-foreground">
            <p>O token fica guardado cifrado no servidor; a tela só mostra os 4 últimos caracteres.</p>
            <p>Ao Gemini vão só a explicação das páginas e regras do sistema e números gerais (quantos colaboradores por empresa e setor, quantas pendências).</p>
            <p>Nomes, CPF e outros dados pessoais <strong className="text-foreground">não são enviados</strong>; perguntas sobre uma pessoa continuam com a própria Júlia.</p>
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
