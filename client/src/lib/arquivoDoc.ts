// Prepara foto/PDF para envio: reduz a foto (lado maior 1600 px, JPEG) para caber no limite do servidor.
export async function prepararArquivo(f: File): Promise<string> {
  if (f.type === "application/pdf") {
    if (f.size > 1_000_000) throw new Error("PDF grande demais (até 1 MB). Tire uma foto do documento.");
    return await new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => erro(new Error("Não consegui ler o arquivo.")); r.readAsDataURL(f); });
  }
  if (!f.type.startsWith("image/")) throw new Error("Envie uma foto ou PDF.");
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error("Não consegui abrir a foto.")); i.src = url; });
    for (const [lado, q] of [[1600, 0.8], [1280, 0.7], [1000, 0.6]] as const) {
      const k = Math.min(1, lado / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      const dado = c.toDataURL("image/jpeg", q);
      if (dado.length < 1_400_000) return dado;
    }
    throw new Error("Foto grande demais. Tente de novo mais de perto.");
  } finally { URL.revokeObjectURL(url); }
}

/** Abre (ou baixa) um arquivo guardado como data URL. */
export function abrirDataUrl(dataUrl: string, nome: string, baixar = false) {
  const [cab, b64] = dataUrl.split(",");
  const mime = cab.slice(5, cab.indexOf(";"));
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([u8], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  if (baixar) a.download = nome; else { a.target = "_blank"; a.rel = "noopener"; }
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
