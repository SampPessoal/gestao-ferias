import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertTriangle, CornerDownLeft } from "lucide-react";
import { lerPlanejamento } from "@shared/planejamento";
import { calcFim, calcRetorno, problemaSaida, textoPlanejamento } from "@shared/feriasCalc";

const br = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const diaSem = (iso: string) => SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const diffDias = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

/**
 * Um planejamento de férias igual ao lançamento da Relação de Férias:
 * escolhe a saída no calendário e os dias (ou o último dia), e o sistema mostra fim e retorno.
 * Grava no mesmo texto de sempre: "dd/mm/aaaa a dd/mm/aaaa".
 */
export function PlanejamentoCampo({ label, valor, onChange, venda, onVenda }: {
  label: string;
  valor: string;
  onChange: (texto: string) => void;
  venda: boolean;
  onVenda: (v: boolean) => void;
}) {
  const lido = lerPlanejamento(valor);
  const [saida, setSaida] = useState(lido?.inicio ?? "");
  const [dias, setDias] = useState(lido ? String(lido.dias) : "");
  const nDias = Number(dias) || 0;
  const fim = calcFim(saida, nDias);
  const retorno = calcRetorno(fim);
  const aviso = saida ? problemaSaida(saida) : null;
  const id = label.toLowerCase().replace(/\s+/g, "-");

  function aplicar(s: string, d: number) {
    setSaida(s);
    setDias(d ? String(d) : "");
    onChange(s && d >= 1 && d <= 60 ? textoPlanejamento(s, d) : "");
  }

  return (
    <div className="space-y-1.5 rounded-xl border border-border/60 p-2.5">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground uppercase tracking-wide">{label}</Label>
        {valor && (
          <button type="button" onClick={() => aplicar("", 0)} className="text-[11px] text-muted-foreground underline hover:text-foreground">Limpar</button>
        )}
      </div>
      {valor && !lido && <p className="text-[11px] text-muted-foreground">Hoje está escrito: “{valor}”. Escolha as datas para trocar.</p>}
      <div className="grid grid-cols-[minmax(0,1fr)_64px] gap-2">
        <div>
          <Label htmlFor={`${id}-saida`} className="text-[11px] text-muted-foreground">Saída</Label>
          <Input id={`${id}-saida`} type="date" className="h-8 text-sm" value={saida}
            onClick={e => (e.currentTarget as any).showPicker?.()}
            onChange={e => aplicar(e.target.value, nDias || 30)} />
        </div>
        <div>
          <Label htmlFor={`${id}-dias`} className="text-[11px] text-muted-foreground">Dias</Label>
          <Input id={`${id}-dias`} type="number" min={1} max={60} className="h-8 text-sm" value={dias} placeholder="30"
            onChange={e => aplicar(saida, Math.min(60, Math.max(0, Number(e.target.value) || 0)))} />
        </div>
        <div className="col-span-2">
          <Label htmlFor={`${id}-fim`} className="text-[11px] text-muted-foreground">Último dia (ou escolha aqui e os dias se ajustam)</Label>
          <Input id={`${id}-fim`} type="date" className="h-8 text-sm w-[calc(100%-72px)]" value={fim} min={saida || undefined}
            onClick={e => (e.currentTarget as any).showPicker?.()}
            onChange={e => { const v = e.target.value; if (saida && v && v >= saida) aplicar(saida, diffDias(saida, v) + 1); }} />
        </div>
      </div>

      {saida && nDias > 0 && (
        <div className="rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs text-blue-900 dark:bg-blue-950 dark:text-blue-100">
          <div><strong>{br(saida)}</strong> ({diaSem(saida)}) a <strong>{br(fim)}</strong> ({diaSem(fim)}) · <strong>{nDias} {nDias === 1 ? "dia" : "dias"}</strong></div>
          {retorno && (
            <div className="mt-0.5 flex items-center gap-1"><CornerDownLeft className="h-3 w-3" aria-hidden /> Retorno: <strong>{br(retorno)}</strong> ({diaSem(retorno)})</div>
          )}
        </div>
      )}
      {aviso && (
        <div className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {aviso}
        </div>
      )}

      {valor && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Venda de 10 dias?</span>
          <div role="group" aria-label={`Venda de 10 dias no ${label.toLowerCase()}`} className="inline-flex overflow-hidden rounded-md border border-border">
            {[false, true].map(v => (
              <button key={String(v)} type="button" aria-pressed={venda === v} onClick={() => onVenda(v)}
                className={`h-7 px-3 text-xs font-semibold transition-colors ${venda === v ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900" : "bg-background text-foreground hover:bg-muted"}`}>
                {v ? "Sim" : "Não"}
              </button>
            ))}
          </div>
          {venda && nDias > 0 && (
            <span className="text-xs font-semibold text-orange-800 dark:text-orange-300">= {nDias} + 10 vendidos = {nDias + 10} dias</span>
          )}
        </div>
      )}
    </div>
  );
}
