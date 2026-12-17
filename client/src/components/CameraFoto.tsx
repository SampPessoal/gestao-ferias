// Tira a foto 3x4 na hora pela câmera (sem escolher da galeria). Recorta em 3x4 e devolve JPEG (data URL).
// Sem câmera liberada, cai para a câmera do celular (input com capture).
import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, RefreshCw, X } from "lucide-react";

export function CameraFoto({ aberto, onFechar, onFoto, titulo = "Foto 3x4", aviso }: {
  aberto: boolean; onFechar: () => void; onFoto: (dataUrl: string) => void | Promise<void>; titulo?: string; aviso?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pronta, setPronta] = useState(false);
  const [foto, setFoto] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const parar = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; setPronta(false); };
  const ligar = async () => {
    setErro(null); setFoto(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("sem suporte");
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
      stream.current = s;
      if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => {}); }
      setPronta(true);
    } catch (e) {
      const nome = (e as { name?: string }).name;
      setErro(nome === "NotAllowedError" ? "A câmera foi bloqueada. Libere a câmera para este site (no cadeado ao lado do endereço) e tente de novo." : "Não consegui abrir a câmera aqui.");
    }
  };
  useEffect(() => { if (aberto) void ligar(); else { parar(); setFoto(null); } return parar; }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps

  const recortar3x4 = (src: CanvasImageSource, w: number, h: number, espelhar: boolean) => {
    const alvo = 3 / 4;
    let cw = w, ch = h;
    if (w / h > alvo) cw = h * alvo; else ch = w / alvo;
    const c = document.createElement("canvas"); c.width = 600; c.height = 800;
    const g = c.getContext("2d")!;
    if (espelhar) { g.translate(600, 0); g.scale(-1, 1); }
    g.drawImage(src, (w - cw) / 2, (h - ch) / 2, cw, ch, 0, 0, 600, 800);
    return c.toDataURL("image/jpeg", 0.88);
  };
  const tirar = () => {
    const v = video.current; if (!v || !v.videoWidth) return;
    setFoto(recortar3x4(v, v.videoWidth, v.videoHeight, true));
  };
  const doCelular = async (f: File | undefined) => {
    if (!f) return;
    const url = URL.createObjectURL(f);
    try {
      const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
      setFoto(recortar3x4(img, img.width, img.height, false));
    } catch { setErro("Não consegui abrir a foto."); } finally { URL.revokeObjectURL(url); }
  };
  const usar = async () => {
    if (!foto) return;
    setSalvando(true);
    try { await onFoto(foto); parar(); onFechar(); } finally { setSalvando(false); }
  };

  if (!aberto) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-2xl bg-white text-slate-900 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <p className="font-semibold">{titulo}</p>
          <button aria-label="Fechar" className="p-1 rounded hover:bg-slate-100" onClick={() => { parar(); onFechar(); }}><X className="w-5 h-5" /></button>
        </div>
        <div className="p-4 space-y-3">
          {aviso && <p className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2 text-xs text-blue-900">{aviso}</p>}
          <div className="relative mx-auto w-full max-w-[300px] aspect-[3/4] rounded-xl overflow-hidden bg-slate-900">
            {foto ? <img src={foto} alt="Prévia da foto" className="w-full h-full object-cover" /> : (
              <>
                <video ref={video} playsInline muted className="w-full h-full object-cover -scale-x-100" />
                {pronta && <div className="pointer-events-none absolute inset-[12%_18%_18%_18%] rounded-[50%] border-2 border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,0.25)]" />}
                {!pronta && !erro && <div className="absolute inset-0 flex items-center justify-center"><Loader2 className="w-7 h-7 animate-spin text-white" /></div>}
              </>
            )}
          </div>
          {erro && !foto && <p className="text-sm text-amber-700 text-center">{erro}</p>}
          {!foto && pronta && <p className="text-xs text-slate-500 text-center">Rosto dentro do círculo, de frente, num lugar claro.</p>}
          <div className="flex gap-2">
            {foto ? (
              <>
                <button className="flex-1 h-11 rounded-lg border inline-flex items-center justify-center gap-1.5 text-sm" onClick={() => { setFoto(null); if (!stream.current) void ligar(); }}><RefreshCw className="w-4 h-4" /> Tirar outra</button>
                <button className="flex-[2] h-11 rounded-lg bg-emerald-600 text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-60" disabled={salvando} onClick={usar}>
                  {salvando ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Usar esta foto
                </button>
              </>
            ) : pronta ? (
              <button className="w-full h-12 rounded-lg bg-blue-600 text-white font-medium inline-flex items-center justify-center gap-2" onClick={tirar}><Camera className="w-5 h-5" /> Tirar foto</button>
            ) : erro ? (
              <div className="w-full space-y-2">
                <button className="w-full h-11 rounded-lg border text-sm" onClick={() => void ligar()}>Tentar de novo</button>
                <label className="w-full h-11 rounded-lg bg-blue-600 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer">
                  <Camera className="w-4 h-4" /> Abrir a câmera do celular
                  <input type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => { void doCelular(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
