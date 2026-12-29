// Painel "Por que o VR/VT mudou?" na tela de Custos do mês.
import { useState } from "react";
import { ChevronDown, ChevronRight, HelpCircle, TrendingDown, TrendingUp, Users } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { PrivacyValue } from "@/components/PrivacyValue";
import { blocoDe, causasOrdenadas, EXPLICA_CAUSA, fraseResumo, gruposPara, ROTULO_CAUSA, tituloGrupo, type Campo, type Explicacao, type Grupo } from "@/lib/custosExplicacao";

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const sinal = (v: number) => `${v < 0 ? "−" : "+"}${brl(Math.abs(v))}`;

function CartaoGrupo({ g, campo, mes, mesAnt, aberto: abertoIni }: { g: Grupo; campo: Campo; mes: string; mesAnt: string; aberto: boolean }) {
  const [aberto, setAberto] = useState(abertoIni);
  const [verPessoas, setVerPessoas] = useState<string | null>(null);
  const b = blocoDe(g, campo);
  const dif = b.atual - b.anterior;
  const causas = causasOrdenadas(b);
  const maior = Math.max(1, ...causas.map(([, c]) => Math.abs(c.valor)));
  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <button type="button" onClick={() => setAberto((x) => !x)} className="w-full flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-muted/30">
        {aberto ? <ChevronDown className="w-4 h-4 text-muted-foreground" /> : <ChevronRight className="w-4 h-4 text-muted-foreground" />}
        <span className="font-semibold text-sm flex-1 min-w-[160px]">{tituloGrupo(g)}</span>
        <span className="text-xs text-muted-foreground"><Users className="inline w-3.5 h-3.5 mr-1" />{g.pessoasAtual} pessoas{g.pessoasAnterior !== g.pessoasAtual && <> (eram {g.pessoasAnterior})</>}</span>
        <span className="text-sm tabular-nums"><span className="text-muted-foreground text-xs mr-1">{mesAnt}</span><PrivacyValue value={brl(b.anterior)} iconSize={9} /></span>
        <span className="text-sm tabular-nums font-semibold"><span className="text-muted-foreground text-xs font-normal mr-1">{mes}</span><PrivacyValue value={brl(b.atual)} iconSize={9} /></span>
        {Math.abs(dif) >= 0.01 && (
          <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${dif < 0 ? "bg-emerald-500/10 text-emerald-700" : "bg-red-500/10 text-red-600"}`}>
            {dif < 0 ? <TrendingDown className="w-3.5 h-3.5" /> : <TrendingUp className="w-3.5 h-3.5" />}<PrivacyValue value={sinal(dif)} iconSize={9} />
          </span>
        )}
      </button>
      {aberto && (
        <div className="border-t px-4 py-3 space-y-3">
          <p className="text-sm leading-relaxed text-foreground/90">{fraseResumo(g, campo, mes, mesAnt)}</p>
          {causas.length === 0 ? <p className="text-xs text-muted-foreground">Nada mudou em relação a {mesAnt}.</p> : (
            <ul className="space-y-2">
              {causas.map(([k, c]) => (
                <li key={k} className="rounded-lg bg-muted/30 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-sm font-medium w-[210px]">{ROTULO_CAUSA[k]}</span>
                    <div className="flex-1 min-w-[120px] h-2 rounded-full bg-muted overflow-hidden">
                      <div className={`h-full rounded-full ${c.valor < 0 ? "bg-emerald-500" : "bg-red-500"}`} style={{ width: `${Math.max(3, (Math.abs(c.valor) / maior) * 100)}%` }} />
                    </div>
                    <span className={`w-[120px] text-right text-sm font-semibold tabular-nums ${c.valor < 0 ? "text-emerald-700" : "text-red-600"}`}><PrivacyValue value={sinal(c.valor)} iconSize={9} /></span>
                    <button type="button" onClick={() => setVerPessoas((x) => (x === k ? null : k))} className="text-xs text-blue-700 hover:underline w-[110px] text-right">
                      {c.pessoas.length} pessoa{c.pessoas.length === 1 ? "" : "s"} {verPessoas === k ? "▴" : "▾"}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{EXPLICA_CAUSA[k]}</p>
                  {verPessoas === k && (
                    <table className="w-full text-xs mt-2">
                      <tbody>
                        {c.pessoas.map((p, i) => (
                          <tr key={i} className="border-t border-border/50">
                            <td className="py-1 pr-2 font-medium">{p.nome}</td>
                            <td className="py-1 pr-2 text-muted-foreground hidden sm:table-cell">{p.setor}</td>
                            <td className="py-1 pr-2 text-muted-foreground">{p.detalhe}</td>
                            <td className={`py-1 text-right tabular-nums font-semibold ${p.valor < 0 ? "text-emerald-700" : "text-red-600"}`}><PrivacyValue value={sinal(p.valor)} iconSize={8} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export function ExplicacaoCustos({ dados, carregando, empresa, visao, mes, mesAnt }: {
  dados?: Explicacao; carregando: boolean; empresa: string; visao: "empresa" | "tipo" | "setor"; mes: string; mesAnt: string;
}) {
  const [campo, setCampo] = useState<Campo>("vr");
  const grupos = gruposPara(dados, empresa, visao);
  return (
    <div className="rounded-2xl border bg-card shadow-sm">
      <div className="flex flex-wrap items-center gap-3 px-5 py-3.5 border-b">
        <HelpCircle className="w-5 h-5 text-blue-600" />
        <div className="flex-1 min-w-[220px]">
          <h2 className="font-semibold text-sm">Por que o {campo === "vr" ? "VR" : campo === "vt" ? "VT" : "VR + VT"} mudou de {mesAnt} para {mes}?</h2>
          <p className="text-[11px] text-muted-foreground">Compara pessoa por pessoa a Planilha VR/VT dos dois meses. Verde = gastou menos; vermelho = gastou mais. Clique em "pessoas" para ver quem.</p>
        </div>
        <div className="inline-flex rounded-lg bg-muted p-0.5">
          {([["vr", "VR"], ["vt", "VT"], ["ambos", "VR + VT"]] as const).map(([v, r]) => (
            <button key={v} type="button" onClick={() => setCampo(v)} className={`px-3 py-1 rounded-md text-xs font-semibold ${campo === v ? "bg-card shadow text-foreground" : "text-muted-foreground"}`}>{r}</button>
          ))}
        </div>
      </div>
      <div className="p-4 space-y-2">
        {carregando ? <Skeleton className="h-28 rounded-xl" /> : grupos.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-6">Sem dados de VR/VT para comparar.</p>
        ) : grupos.map((g, i) => <CartaoGrupo key={g.chave + campo} g={g} campo={campo} mes={mes} mesAnt={mesAnt} aberto={visao !== "setor" ? i === 0 || grupos.length <= 3 : false} />)}
      </div>
    </div>
  );
}
