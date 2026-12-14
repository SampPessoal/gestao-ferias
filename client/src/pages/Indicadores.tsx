// Painel de indicadores (People Analytics): quadro, rotatividade, absenteísmo, horas extras por setor,
// custo de benefícios por colaborador, tempo de casa e motivos de saída — mês a mês.
import { useState } from "react";
import { BarChart3, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PrivacyValue } from "@/components/PrivacyValue";
import { textoMeses } from "@shared/indicadores";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;
const pct = (n: number) => `${n.toFixed(1).replace(".", ",")}%`;
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const horas = (min: number) => `${Math.round(min / 60).toLocaleString("pt-BR")}h`;
// Uma cor por gráfico (série única): o título nomeia o que é.
const COR = { linha: "#2563eb", barra: "#2563eb", grade: "var(--border)", eixo: "var(--muted-foreground)" };

function Tile({ titulo, valor, nota, carregando }: { titulo: string; valor: React.ReactNode; nota?: string; carregando?: boolean }) {
  return (
    <div className="rounded-xl border bg-card px-4 py-3 shadow-sm">
      <p className="text-xs text-muted-foreground">{titulo}</p>
      <div className="text-2xl font-bold tabular-nums mt-1">{carregando ? <Skeleton className="h-8 w-28" /> : valor}</div>
      {nota && !carregando && <p className="text-[11px] text-muted-foreground mt-0.5">{nota}</p>}
    </div>
  );
}

function Cartao({ titulo, descricao, children }: { titulo: string; descricao?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card shadow-sm px-4 py-3">
      <p className="text-sm font-semibold">{titulo}</p>
      {descricao && <p className="text-xs text-muted-foreground">{descricao}</p>}
      <div className="mt-3">{children}</div>
    </div>
  );
}

function Linha({ dados, chave, formato }: { dados: { rot: string; [k: string]: number | string }[]; chave: string; formato: (n: number) => string }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={dados} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
        <CartesianGrid stroke={COR.grade} strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="rot" tick={{ fontSize: 11, fill: COR.eixo }} tickLine={false} axisLine={false} />
        <YAxis tick={{ fontSize: 11, fill: COR.eixo }} tickLine={false} axisLine={false} width={44} tickFormatter={(v) => formato(Number(v))} />
        <Tooltip formatter={(v) => formato(Number(v))} labelStyle={{ fontWeight: 600 }} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
        <Line type="monotone" dataKey={chave} stroke={COR.linha} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: "var(--card)" }} activeDot={{ r: 6 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export default function Indicadores() {
  const [forcar, setForcar] = useState(false);
  const { data: d, isLoading, isFetching, refetch } = trpc.indicadores.painel.useQuery(forcar ? { atualizar: true } : undefined, { staleTime: 5 * 60_000 });
  const meses = d?.meses ?? [];
  const ultimo = meses.at(-1), anterior = meses.at(-2);
  const serie = meses.map((m) => ({ rot: rotMes(m.mes), ...m }));
  const ano = meses.reduce((t, m) => ({ adm: t.adm + m.admissoes, desl: t.desl + m.desligamentos }), { adm: 0, desl: 0 });
  const quadroMedioAno = meses.length ? meses.reduce((t, m) => t + m.quadro, 0) / meses.length : 0;
  const turnoverAno = quadroMedioAno ? (((ano.adm + ano.desl) / 2) / quadroMedioAno) * 100 : 0;
  const he = d?.horasExtras;
  const iRef = he ? he.meses.length - 2 : 0; // último mês completo
  const maxTempo = Math.max(1, ...(d?.tempoCasa.faixas.map((f) => f.pessoas) ?? [1]));
  const maxMotivo = Math.max(1, ...(d?.motivos.map((f) => f.pessoas) ?? [1]));

  return (
    <div className="space-y-4 animate-fade-in-up">
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg, oklch(0.14 0.07 254) 0%, oklch(0.17 0.015 240) 100%)", border: "1px solid oklch(0.25 0.09 252)" }}>
        <div className="px-6 py-5 flex flex-wrap items-center gap-4">
          <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0" style={{ background: "linear-gradient(135deg, oklch(0.48 0.20 252), oklch(0.45 0.18 255))" }}>
            <BarChart3 className="w-5 h-5 text-white" />
          </div>
          <div className="flex-1 min-w-[220px]">
            <h1 className="text-xl font-bold text-white leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>Indicadores</h1>
            <p className="text-sm mt-1" style={{ color: "oklch(0.70 0.008 240)" }}>Rotatividade, absenteísmo, horas extras, custo e tempo de casa — últimos 12 meses</p>
          </div>
          <Button size="sm" variant="outline" className="bg-white/10 border-white/20 text-white hover:bg-white/20" disabled={isFetching}
            onClick={() => { setForcar(true); setTimeout(() => refetch(), 0); }}>
            <RefreshCw className={`w-4 h-4 mr-1.5 ${isFetching ? "animate-spin" : ""}`} /> Atualizar
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Tile titulo="Colaboradores ativos" carregando={isLoading} valor={ultimo?.quadro ?? "—"}
          nota={ultimo && anterior ? `${ultimo.quadro - anterior.quadro >= 0 ? "+" : ""}${ultimo.quadro - anterior.quadro} desde ${rotMes(anterior.mes)}` : undefined} />
        <Tile titulo="Rotatividade em 12 meses" carregando={isLoading} valor={pct(turnoverAno)} nota={`${ano.adm} admissões · ${ano.desl} desligamentos`} />
        <Tile titulo={`Absenteísmo em ${ultimo ? rotMes(ultimo.mes) : "—"}`} carregando={isLoading} valor={ultimo ? pct(ultimo.absenteismo) : "—"}
          nota={ultimo ? `${ultimo.diasAtestado} dia(s) de atestado · ${ultimo.faltas} falta(s)` : undefined} />
        <Tile titulo="Custo de benefícios por pessoa" carregando={isLoading} valor={d?.custo ? <PrivacyValue value={brl(d.custo.porColaborador)} /> : "—"}
          nota={d?.custo ? `Total do mês: ${brl(d.custo.total)}` : undefined} />
      </div>

      {d?.avisos.length ? <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 text-amber-800 px-3 py-2">{d.avisos.join(" · ")}</p> : null}

      <div className="grid gap-3 lg:grid-cols-2">
        <Cartao titulo="Rotatividade por mês" descricao="((admissões + desligamentos) ÷ 2) ÷ quadro médio do mês">
          {isLoading ? <Skeleton className="h-48" /> : <Linha dados={serie} chave="rotatividade" formato={pct} />}
        </Cartao>
        <Cartao titulo="Absenteísmo por mês" descricao="(dias de atestado + faltas sem justificativa no Zorya) ÷ (quadro × dias úteis)">
          {isLoading ? <Skeleton className="h-48" /> : <Linha dados={serie} chave="absenteismo" formato={pct} />}
        </Cartao>
      </div>

      <Cartao titulo="Mês a mês" descricao="O mês atual conta até hoje">
        {isLoading ? <Skeleton className="h-40" /> : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="text-left font-semibold px-2 py-2">Mês</th>
                  <th className="text-right font-semibold px-2 py-2">Ativos</th>
                  <th className="text-right font-semibold px-2 py-2">Admissões</th>
                  <th className="text-right font-semibold px-2 py-2">Desligamentos</th>
                  <th className="text-right font-semibold px-2 py-2">Rotatividade</th>
                  <th className="text-right font-semibold px-2 py-2">Atestado (dias)</th>
                  <th className="text-right font-semibold px-2 py-2">Faltas</th>
                  <th className="text-right font-semibold px-2 py-2">Absenteísmo</th>
                </tr>
              </thead>
              <tbody>
                {meses.slice().reverse().map((m) => (
                  <tr key={m.mes} className="border-b border-border/40">
                    <td className="px-2 py-1.5 font-medium">{rotMes(m.mes)}</td>
                    <td className="px-2 py-1.5 text-right">{m.quadro}</td>
                    <td className="px-2 py-1.5 text-right">{m.admissoes}</td>
                    <td className="px-2 py-1.5 text-right">{m.desligamentos}</td>
                    <td className="px-2 py-1.5 text-right">{pct(m.rotatividade)}</td>
                    <td className="px-2 py-1.5 text-right">{m.diasAtestado}</td>
                    <td className="px-2 py-1.5 text-right">{m.faltas}</td>
                    <td className="px-2 py-1.5 text-right">{pct(m.absenteismo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>

      <Cartao titulo="Horas extras por setor" descricao={he ? `Pelas batidas do Zorya, acima da jornada + 10 min de tolerância. Ordenado por ${rotMes(he.meses[iRef] ?? he.meses[0])}.` : undefined}>
        {isLoading || !he ? <Skeleton className="h-48" /> : !he.setores.length ? <p className="text-sm text-muted-foreground">Sem horas extras no período.</p> : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="text-left font-semibold px-2 py-2">Setor</th>
                  <th className="text-right font-semibold px-2 py-2">Pessoas</th>
                  {he.meses.map((m, i) => <th key={m} className="text-right font-semibold px-2 py-2">{rotMes(m)}{i === he.meses.length - 1 ? " (até hoje)" : ""}</th>)}
                  <th className="text-right font-semibold px-2 py-2">Média/pessoa ({rotMes(he.meses[iRef] ?? he.meses[0])})</th>
                </tr>
              </thead>
              <tbody>
                {he.setores.slice(0, 20).map((s) => (
                  <tr key={s.setor} className="border-b border-border/40">
                    <td className="px-2 py-1.5 font-medium">{s.setor}</td>
                    <td className="px-2 py-1.5 text-right">{s.pessoas}</td>
                    {s.minutos.map((m, i) => <td key={i} className="px-2 py-1.5 text-right">{horas(m)}</td>)}
                    <td className="px-2 py-1.5 text-right">{horas((s.minutos[iRef] ?? 0) / Math.max(1, s.pessoas))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Cartao>

      <div className="grid gap-3 lg:grid-cols-2">
        <Cartao titulo="Tempo de casa" descricao={d ? `Média: ${textoMeses(d.tempoCasa.mediaMeses)} · ${d.tempoCasa.total} ativos` : undefined}>
          {isLoading || !d ? <Skeleton className="h-40" /> : (
            <ul className="space-y-2">
              {d.tempoCasa.faixas.map((f) => (
                <li key={f.faixa} className="grid grid-cols-[110px_1fr_40px] items-center gap-2 text-sm">
                  <span className="text-muted-foreground">{f.faixa}</span>
                  <span className="h-3 rounded-r bg-muted overflow-hidden"><span className="block h-full rounded-r" style={{ width: `${(f.pessoas / maxTempo) * 100}%`, background: COR.barra }} /></span>
                  <span className="text-right tabular-nums">{f.pessoas}</span>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
        <Cartao titulo="Motivos de saída (12 meses)" descricao="Pelo motivo informado no checklist de desligamento">
          {isLoading || !d ? <Skeleton className="h-40" /> : !d.motivos.length ? <p className="text-sm text-muted-foreground">Nenhum desligamento nos últimos 12 meses.</p> : (
            <ul className="space-y-2">
              {d.motivos.map((f) => (
                <li key={f.motivo} className="grid grid-cols-[170px_1fr_40px] items-center gap-2 text-sm">
                  <span className="text-muted-foreground truncate">{f.motivo}</span>
                  <span className="h-3 rounded-r bg-muted overflow-hidden"><span className="block h-full rounded-r" style={{ width: `${(f.pessoas / maxMotivo) * 100}%`, background: COR.barra }} /></span>
                  <span className="text-right tabular-nums">{f.pessoas}</span>
                </li>
              ))}
            </ul>
          )}
        </Cartao>
      </div>

      <Cartao titulo="Ativos por empresa">
        {isLoading || !d ? <Skeleton className="h-40" /> : (
          <ResponsiveContainer width="100%" height={Math.max(120, d.porEmpresa.length * 36)}>
            <BarChart data={d.porEmpresa} layout="vertical" margin={{ left: 0, right: 30, top: 4, bottom: 4 }}>
              <XAxis type="number" hide />
              <YAxis type="category" dataKey="empresa" width={110} tick={{ fontSize: 12, fill: COR.eixo }} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="ativos" name="Ativos" fill={COR.barra} radius={[0, 4, 4, 0]} barSize={18} label={{ position: "right", fontSize: 12, fill: COR.eixo }} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </Cartao>
    </div>
  );
}
