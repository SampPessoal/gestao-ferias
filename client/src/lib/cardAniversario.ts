// Gera o card de aniversário no modelo do RH (Conecta+): muda só a data, o nome e a foto.
// Tudo é desenhado no navegador; a arte e a fonte vêm de cardAniversarioArte.ts (carregado sob demanda).

const AZUL = "#004AAD";
const ESCALA = 1.2; // modelo tem 900×1600; o card sai em 1080×1920 (tamanho de status/stories)
const LARGURA = 900 * ESCALA;
const ALTURA = 1600 * ESCALA;
// Moldura da foto no modelo (centro, tamanho e inclinação medidos no card original)
const FOTO = { cx: 449, cy: 714, w: 479, h: 486, graus: -2, raio: 22 };

const PARTICULAS = new Set(["de", "da", "do", "dos", "das", "e"]);
/** "SILVIA UCHOA LINS" → "Silvia Uchoa Lins"; partículas (de, da, dos…) ficam minúsculas. */
export function nomeDoCard(nome: string): string {
  return nome.trim().split(/\s+/).map((p, i) => {
    const l = p.toLocaleLowerCase("pt-BR");
    return i > 0 && PARTICULAS.has(l) ? l : l.charAt(0).toLocaleUpperCase("pt-BR") + l.slice(1);
  }).join(" ");
}

/** Divide o nome em 2 linhas (1 se for curto), equilibrando a largura das duas. */
export function linhasDoNome(nome: string, medir: (s: string) => number): string[] {
  const p = nome.split(" ");
  if (p.length === 1) return [nome];
  let melhor: string[] = [p[0], p.slice(1).join(" ")];
  let pior = Infinity;
  for (let i = 1; i < p.length; i++) {
    // não deixa partícula sozinha no fim da 1ª linha ("Maria da" / "Hora")
    if (PARTICULAS.has(p[i - 1])) continue;
    const a = p.slice(0, i).join(" "), b = p.slice(i).join(" ");
    const m = Math.max(medir(a), medir(b));
    if (m < pior) { pior = m; melhor = [a, b]; }
  }
  return melhor;
}

let arte: Promise<{ fundo: HTMLImageElement }> | null = null;
function carregarArte() {
  if (!arte) {
    arte = (async () => {
      const { FUNDO_JPG, FONTE_LEXEND_700 } = await import("./cardAniversarioArte");
      // A fonte vai como bytes (não como endereço "data:"), porque a política de segurança do site só aceita fontes do próprio site
      const bytes = Uint8Array.from(atob(FONTE_LEXEND_700.slice(FONTE_LEXEND_700.indexOf(",") + 1)), (c) => c.charCodeAt(0));
      const fonte = new FontFace("LexendCard", bytes.buffer, { weight: "700" });
      await fonte.load();
      document.fonts.add(fonte);
      const fundo = await carregarImagem(FUNDO_JPG);
      return { fundo };
    })().catch((e) => { arte = null; throw e; });
  }
  return arte;
}

export function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, erro) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => erro(new Error("Não consegui abrir a imagem"));
    img.src = src;
  });
}

function caminhoArredondado(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export type DadosCard = { nome: string; dia: number; mes: number; foto: string | null };

/** Desenha o card e devolve o canvas pronto. */
export async function desenharCard(d: DadosCard): Promise<HTMLCanvasElement> {
  const { fundo } = await carregarArte();
  const cv = document.createElement("canvas");
  cv.width = LARGURA; cv.height = ALTURA;
  const ctx = cv.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(fundo, 0, 0, LARGURA, ALTURA);
  ctx.scale(ESCALA, ESCALA); // daqui pra baixo, tudo nas medidas do modelo (900×1600)

  // Foto: preenche a moldura inclinada, cortando o excesso (rosto mais para o alto)
  if (d.foto) {
    const img = await carregarImagem(d.foto);
    ctx.save();
    ctx.translate(FOTO.cx, FOTO.cy);
    ctx.rotate((FOTO.graus * Math.PI) / 180);
    caminhoArredondado(ctx, -FOTO.w / 2, -FOTO.h / 2, FOTO.w, FOTO.h, FOTO.raio);
    ctx.clip();
    const k = Math.max(FOTO.w / img.width, FOTO.h / img.height);
    const w = img.width * k, h = img.height * k;
    ctx.drawImage(img, -w / 2, -FOTO.h / 2 - (h - FOTO.h) * 0.35, w, h);
    ctx.restore();
  }

  ctx.fillStyle = AZUL;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // Data "02/12"
  ctx.font = "700 126px LexendCard";
  ctx.fillText(`${String(d.dia).padStart(2, "0")}/${String(d.mes).padStart(2, "0")}`, 449, 273);

  // Nome em 2 linhas; diminui a letra se o nome for comprido
  const nome = nomeDoCard(d.nome);
  const MAX = 640;
  let tam = 61;
  let linhas: string[] = [];
  for (; tam >= 38; tam -= 1) {
    ctx.font = `700 ${tam}px LexendCard`;
    linhas = linhasDoNome(nome, (s) => ctx.measureText(s).width);
    if (linhas.every((l) => ctx.measureText(l).width <= MAX)) break;
  }
  const altLinha = tam;
  const base2 = 1106; // linha de base da 2ª linha no modelo
  const y0 = linhas.length === 1 ? base2 - altLinha / 2 : base2 - altLinha * (linhas.length - 1);
  linhas.forEach((l, i) => ctx.fillText(l, 463, y0 + i * altLinha));
  return cv;
}

export async function gerarCardAniversario(d: DadosCard): Promise<Blob> {
  const cv = await desenharCard(d);
  return new Promise((ok, erro) => cv.toBlob((b) => (b ? ok(b) : erro(new Error("Falha ao gerar o card"))), "image/jpeg", 0.93));
}

export function nomeArquivoCard(nome: string, dia: number, mes: number) {
  const limpo = nomeDoCard(nome).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return `Card_Aniversario_${String(dia).padStart(2, "0")}-${String(mes).padStart(2, "0")}_${limpo}.jpg`;
}

export function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Reduz a foto enviada (celular manda 4000px) para guardar leve no sistema: JPEG até 900px. */
export async function prepararFoto(arquivo: File): Promise<string> {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await carregarImagem(url);
    const k = Math.min(1, 900 / Math.max(img.width, img.height));
    const cv = document.createElement("canvas");
    cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    const ctx = cv.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL("image/jpeg", 0.88);
  } finally { URL.revokeObjectURL(url); }
}
