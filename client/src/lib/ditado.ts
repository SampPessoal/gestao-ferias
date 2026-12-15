import { useEffect, useRef, useState } from "react";

/** Ditado por voz (pt-BR) do próprio navegador: vai escrevendo enquanto a pessoa fala. */
export function useDitado(onTexto: (t: string) => void) {
  const SR: any = typeof window !== "undefined" ? (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition : null;
  const [ouvindo, setOuvindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const rec = useRef<any>(null);
  const cb = useRef(onTexto);
  cb.current = onTexto;

  useEffect(() => () => rec.current?.abort?.(), []);

  function iniciar(textoAntes: string) {
    if (!SR || ouvindo) return;
    setErro(null);
    const r = new SR();
    r.lang = "pt-BR";
    r.continuous = true;
    r.interimResults = true;
    const base = textoAntes.trim() ? textoAntes.trim() + " " : "";
    r.onresult = (e: any) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      cb.current((base + t.trim()).slice(0, 500));
    };
    r.onerror = (e: any) => {
      setErro(e.error === "not-allowed" || e.error === "service-not-allowed" ? "Libere o microfone no navegador (ícone do cadeado ao lado do endereço)."
        : e.error === "no-speech" ? "Não ouvi nada. Toque no microfone e fale de novo." : e.error === "aborted" ? null : "Não consegui ouvir agora. Tente de novo.");
    };
    r.onend = () => { setOuvindo(false); rec.current = null; };
    rec.current = r;
    try { r.start(); setOuvindo(true); } catch { setOuvindo(false); }
  }
  const parar = () => rec.current?.stop?.();

  return { suportado: !!SR, ouvindo, erro, iniciar, parar };
}
