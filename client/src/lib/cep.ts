// Busca o endereço pelo CEP (ViaCEP; se falhar, BrasilAPI). O número da casa o CEP não traz.
export type EnderecoCep = { logradouro: string; complemento: string; bairro: string; cidade: string; uf: string; pais: string };

const comTempo = async (url: string, ms = 6000) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { signal: ctl.signal, referrerPolicy: "no-referrer" }); } finally { clearTimeout(t); }
};

/** null = CEP não existe; lança erro se nenhum serviço respondeu. */
export async function buscarCep(cep: string): Promise<EnderecoCep | null> {
  const d = cep.replace(/\D/g, "");
  if (d.length !== 8) return null;
  let respondeu = false;
  try {
    const r = await comTempo(`https://viacep.com.br/ws/${d}/json/`);
    if (r.ok) {
      respondeu = true;
      const j = await r.json();
      if (!j.erro) return { logradouro: j.logradouro ?? "", complemento: j.complemento ?? "", bairro: j.bairro ?? "", cidade: j.localidade ?? "", uf: j.uf ?? "", pais: "Brasil" };
    }
  } catch { /* tenta o outro */ }
  try {
    const r = await comTempo(`https://brasilapi.com.br/api/cep/v1/${d}`);
    if (r.status === 404) return null;
    if (r.ok) {
      const j = await r.json();
      return { logradouro: j.street ?? "", complemento: "", bairro: j.neighborhood ?? "", cidade: j.city ?? "", uf: j.state ?? "", pais: "Brasil" };
    }
  } catch { /* nenhum respondeu */ }
  if (respondeu) return null;
  throw new Error("Não consegui consultar o CEP agora.");
}
