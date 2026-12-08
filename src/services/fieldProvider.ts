import { FieldFailure, type FieldProvider } from './teamAccess';
import { offlineWindow, type FieldGrant } from './fieldLease';

const base = (import.meta.env.VITE_PORTAL_SUPABASE_URL ?? '').replace(/\/$/, '');
const apikey = import.meta.env.VITE_PORTAL_SUPABASE_PUBLISHABLE_KEY as string | undefined;

async function rpc(method: string, args: Record<string, string>): Promise<unknown> {
  if (!base || !apikey) throw new FieldFailure('configuration', 'O endereço de acesso da equipe não está configurado.');
  // A real fetch is essential here; the service worker never caches the authorization endpoint.
  if (!navigator.onLine) throw new FieldFailure('unavailable', 'O aparelho está sem conexão.');
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8000);
  try {
    const response = await fetch(base + '/rest/v1/rpc/' + method, {
      method: 'POST', headers: { apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify(args), signal: abort.signal, cache: 'no-store', credentials: 'omit',
      redirect: 'error', referrerPolicy: 'no-referrer',
    });
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new FieldFailure('denied', 'Acesso não autorizado. Consulte o responsável pela equipe.');
      }
      if (response.status >= 500 || response.status === 408 || response.status === 429) {
        throw new FieldFailure('unavailable', 'A validação online está indisponível. Tente novamente.');
      }
      throw new FieldFailure('configuration', 'Não foi possível confirmar o acesso da equipe neste serviço.');
    }
    if (response.status === 204) return null;
    return await response.json();
  } catch (err) {
    if (err instanceof FieldFailure) throw err;
    if (err instanceof SyntaxError) throw new FieldFailure('configuration', 'O serviço de acesso devolveu uma resposta inválida.');
    throw new FieldFailure('unavailable', 'Conecte o aparelho à internet para validar o acesso à equipe.');
  } finally {
    clearTimeout(timer);
  }
}

function grant(data: unknown, token?: string): FieldGrant {
  if (!data || typeof data !== 'object') throw new FieldFailure('configuration', 'O serviço devolveu uma autorização inválida.');
  const value = data as Record<string, unknown>;
  if (value.autorizado === false) throw new FieldFailure('denied',
    token ? 'Seu acesso à equipe foi encerrado. Consulte o responsável.' : 'Acesso não autorizado. Confira o usuário e a senha.');
  const credential = token ?? value.token;
  if (value.autorizado !== true || typeof value.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.id)
      || typeof value.usuario !== 'string' || !value.usuario.trim() || typeof value.administrador !== 'boolean'
      || typeof value.verificado_em !== 'string' || !Number.isFinite(Date.parse(value.verificado_em))
      || typeof credential !== 'string' || !credential) {
    throw new FieldFailure('configuration', 'O serviço devolveu uma autorização incompleta.');
  }
  return { identity: { id: value.id.toLowerCase(), usuario: value.usuario, isAdmin: value.administrador },
    token: credential, validFor: Math.min(offlineWindow, Date.parse(value.verificado_em) + offlineWindow - Date.now()) };
}

export const fieldProvider: FieldProvider = {
  async login(usuario, senha) { return grant(await rpc('vistorias_login', { p_usuario: usuario.trim().toLowerCase(), p_senha: senha })); },
  async validate(token) { return grant(await rpc('vistorias_validar_sessao', { p_token: token }), token); },
  async logout(token) { await rpc('vistorias_encerrar_sessao', { p_token: token }); },
};
