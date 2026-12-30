import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

/** Copia um texto para a área de transferência (com plano B para navegadores sem permissão). */
export async function copiarTexto(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = texto;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

/**
 * Mostra o conteúdo com um botãozinho de copiar ao lado.
 * `texto` é o que vai para a área de transferência, exatamente como aparece na tela.
 */
export function Copiavel({ texto, children, className = "", rotulo }: {
  texto: string | number | null | undefined;
  children?: React.ReactNode;
  className?: string;
  rotulo?: string;
}) {
  const [ok, setOk] = useState(false);
  const valor = texto == null ? "" : String(texto).trim();
  if (!valor || valor === "—") return <>{children ?? texto}</>;
  const copiar = async (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (await copiarTexto(valor)) {
      setOk(true);
      toast.success(`${rotulo ? rotulo + " copiado" : "Copiado"}: ${valor.length > 40 ? valor.slice(0, 40) + "…" : valor}`, { duration: 1500 });
      setTimeout(() => setOk(false), 1500);
    } else {
      toast.error("Não foi possível copiar");
    }
  };
  return (
    <span className={`group/copiar inline-flex items-center gap-1 max-w-full ${className}`}>
      <span className="min-w-0">{children ?? valor}</span>
      <button
        type="button"
        onClick={copiar}
        title={`Copiar${rotulo ? " " + rotulo.toLowerCase() : ""}`}
        aria-label={`Copiar${rotulo ? " " + rotulo.toLowerCase() : ""}`}
        className="shrink-0 inline-flex items-center justify-center w-5 h-5 rounded text-muted-foreground/50 hover:text-primary hover:bg-primary/10 opacity-60 group-hover/copiar:opacity-100 focus-visible:opacity-100 transition"
      >
        {ok ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
      </button>
    </span>
  );
}
