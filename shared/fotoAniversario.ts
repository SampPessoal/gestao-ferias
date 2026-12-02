// Liga o nome do arquivo da foto ("Silvia Uchoa.jpg", "IMG_silvia_lins.jpeg", "silvia-uchoa-lins (1).png")
// ao aniversariante certo do mês.

const PARTICULAS = new Set(["de", "da", "do", "dos", "das", "e"]);
const RUIDO = new Set(["img", "foto", "photo", "image", "imagem", "whatsapp", "wa", "at", "pm", "am", "jpg", "jpeg", "png", "webp", "heic", "aniversario", "card", "copia", "copy"]);

const palavras = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/, "").replace(/[^a-z]+/g, " ").trim().split(" ")
    .filter((p) => p.length > 1 && !PARTICULAS.has(p) && !RUIDO.has(p));

/** Devolve o id da pessoa cujo nome contém todas as palavras do arquivo; null se ninguém ou mais de um. */
export function pessoaDaFoto<T extends { id: number; nome: string }>(arquivo: string, pessoas: T[]): T | null {
  const doArquivo = palavras(arquivo);
  if (!doArquivo.length) return null;
  const casam = pessoas.filter((p) => {
    const nome = palavras(p.nome);
    return doArquivo.every((w) => nome.includes(w));
  });
  if (casam.length === 1) return casam[0];
  // Mais de um com o mesmo primeiro nome: tenta exigir que o arquivo comece pelo primeiro nome
  const pelo1o = casam.filter((p) => palavras(p.nome)[0] === doArquivo[0]);
  return pelo1o.length === 1 ? pelo1o[0] : null;
}
