// Fotos dos aniversariantes guardadas NESTE navegador (IndexedDB).
// Usado enquanto o banco do sistema ainda não tem a tabela das fotos; quando tiver, a página
// passa as fotos daqui para o sistema sozinha.

type Registro = { id: number; foto: string; em: string };
const BANCO = "gf-cards-aniversario";
const LOJA = "fotos";

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(BANCO, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(LOJA)) r.result.createObjectStore(LOJA, { keyPath: "id" }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error ?? new Error("Não consegui abrir as fotos guardadas neste navegador"));
  });
}

async function comLoja<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((ok, erro) => {
      const req = fn(db.transaction(LOJA, modo).objectStore(LOJA));
      req.onsuccess = () => ok(req.result);
      req.onerror = () => erro(req.error ?? new Error("Falha nas fotos guardadas"));
    });
  } finally { db.close(); }
}

export async function guardarFotoLocal(id: number, foto: string) {
  await comLoja("readwrite", (s) => s.put({ id, foto, em: new Date().toISOString() } satisfies Registro));
}
export async function fotoLocal(id: number): Promise<string | null> {
  try { return ((await comLoja("readonly", (s) => s.get(id))) as Registro | undefined)?.foto ?? null; } catch { return null; }
}
/** { id: data do envio } das fotos guardadas aqui */
export async function listarFotosLocais(): Promise<Record<string, string>> {
  try {
    const todos = (await comLoja("readonly", (s) => s.getAll())) as Registro[];
    return Object.fromEntries(todos.map((r) => [String(r.id), r.em]));
  } catch { return {}; }
}
export async function apagarFotoLocal(id: number) {
  try { await comLoja("readwrite", (s) => s.delete(id)); } catch { /* nada */ }
}

/** Foto do sistema; se o sistema ainda não guarda fotos (ou não tem a dela), a deste navegador. */
export async function obterFotoAniversario(
  buscarNoSistema: (id: number) => Promise<{ foto: string | null }>, id: number,
): Promise<string | null> {
  try { const { foto } = await buscarNoSistema(id); if (foto) return foto; } catch { /* sistema sem a tabela das fotos */ }
  return fotoLocal(id);
}
