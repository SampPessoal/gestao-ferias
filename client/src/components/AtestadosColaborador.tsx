// Aba "Atestados" da ficha: os atestados da pessoa, com o horário e o local dos de comparecimento.
import { Stethoscope } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Skeleton } from "@/components/ui/skeleton";

const br = (d: unknown) => { const s = d instanceof Date ? d.toISOString().slice(0, 10) : String(d ?? "").slice(0, 10); return s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—"; };
const TIPO: Record<string, string> = { medico: "Médico", odontologico: "Odontológico", acompanhante: "Acompanhante", outros: "Outros" };

export function AtestadosColaborador({ colaboradorId }: { colaboradorId: number }) {
  const { data, isLoading } = trpc.atestados.list.useQuery({ colaboradorId, pageSize: 200 });
  const lista = (data?.data ?? []).slice().sort((a, b) => String(b.dataInicio).localeCompare(String(a.dataInicio)));
  return (
    <div className="rounded-xl border bg-card shadow-sm px-4 py-3">
      <p className="text-sm font-semibold flex items-center gap-2"><Stethoscope className="w-4 h-4 text-rose-600" /> Atestados ({lista.length})</p>
      {isLoading ? <Skeleton className="h-24 mt-3" /> : !lista.length ? <p className="text-sm text-muted-foreground mt-2">Nenhum atestado registrado.</p> : (
        <ul className="divide-y mt-2">
          {lista.map((a) => {
            const comp = a.tipoAfastamento === "comparecimento";
            const mesmoDia = br(a.dataInicio) === br(a.dataFim);
            return (
              <li key={a.id} className="py-2 text-sm flex flex-wrap gap-x-3 gap-y-0.5">
                <span className="font-medium tabular-nums w-44 shrink-0">{br(a.dataInicio)}{mesmoDia ? "" : ` a ${br(a.dataFim)}`}</span>
                <span className="flex-1 min-w-[200px]">
                  {comp
                    ? <>Comparecimento{a.horas ? <> das <b>{a.horas.inicio}</b> às <b>{a.horas.fim}</b></> : ""}{a.horas?.local ? <> · {a.horas.local}</> : ""}</>
                    : <>Afastamento de {a.diasAfastamento} dia(s)</>}
                  <span className="text-xs text-muted-foreground"> · {TIPO[a.tipo ?? ""] ?? a.tipo}</span>
                  {a.observacao && <span className="block text-xs text-muted-foreground">{a.observacao}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
