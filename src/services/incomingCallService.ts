export interface ChamadaRecebida {
  id: string;
  nome_contacto: string;
  numero: string;
  estado: 'a_tocar' | 'terminada';
  atualizado_em: string;
}

export async function consultarChamadaAtivaSupabase(
  supabaseUrl: string,
  supabaseAnonKey: string,
  canalId: string
): Promise<ChamadaRecebida | null> {
  const baseUrl = supabaseUrl.trim().replace(/\/+$/, '');
  const key = supabaseAnonKey.trim();
  const canal = canalId.trim() || 'motoatlas-principal';

  if (!baseUrl || !key) return null;

  const url = `${baseUrl}/rest/v1/motoatlas_chamadas?id=eq.${encodeURIComponent(
    canal
  )}&select=id,nome_contacto,numero,estado,atualizado_em`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const res = await fetch(url, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return null;

    const rows: ChamadaRecebida[] = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) return null;

    const reg = rows[0];
    if (reg.estado !== 'a_tocar') return null;

    // Ignorar chamadas com mais de 65 segundos (caso o Android perca rede ao desligar)
    const ts = Date.parse(reg.atualizado_em);
    if (Number.isFinite(ts) && Date.now() - ts > 65_000) {
      return null;
    }

    return reg;
  } catch {
    clearTimeout(timeout);
    return null;
  }
}

export async function enviarTesteChamadaSupabase(
  supabaseUrl: string,
  supabaseAnonKey: string,
  canalId: string,
  estado: 'a_tocar' | 'terminada' = 'a_tocar'
): Promise<boolean> {
  const baseUrl = supabaseUrl.trim().replace(/\/+$/, '');
  const key = supabaseAnonKey.trim();
  const canal = canalId.trim() || 'motoatlas-principal';

  if (!baseUrl || !key) return false;

  const url = `${baseUrl}/rest/v1/motoatlas_chamadas?on_conflict=id`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates',
      },
      body: JSON.stringify({
        id: canal,
        nome_contacto: 'Teste Chamada Mota',
        numero: '+351 910 000 000',
        estado,
        atualizado_em: new Date().toISOString(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
