import { useEffect, useState, useSyncExternalStore } from 'react';
import { TeamSession } from '../services/teamAccess';
import { fieldProvider } from '../services/fieldProvider';
import App from '../App';
import './TeamAccess.css';

const session = new TeamSession(fieldProvider);
const tick = 60_000;

export default function TeamAccess() {
  const view = useSyncExternalStore(session.subscribe, session.snapshot);
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [concealed, setConcealed] = useState(document.visibilityState === 'hidden');
  useEffect(() => {
    void session.start();
    const reconnect = () => { if (!document.hidden) void session.recheck(true); };
    function visibility() {
      setConcealed(document.hidden);
      if (document.hidden) void session.checkpoint(); else reconnect();
    }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', reconnect);
    window.addEventListener('pageshow', reconnect);
    window.addEventListener('storage', session.handleStorage);
    const timer = setInterval(() => {
      if (!document.hidden && session.snapshot().status === 'open') void session.recheck();
    }, tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', reconnect);
      window.removeEventListener('pageshow', reconnect);
      window.removeEventListener('storage', session.handleStorage);
    };
  }, []);

  // Retain a mounted editor while revalidating an existing session, without exposing the draft.
  const actor = view.account;
  const protectedView = view.status !== 'open' || concealed;
  const guard = (event: React.SyntheticEvent) => {
    if (session.interruptIfExpired() || document.hidden) { event.preventDefault(); event.stopPropagation(); }
  };
  return <>
    {actor && <div hidden={protectedView} inert={protectedView} onClickCapture={guard} onKeyDownCapture={guard}
        onPointerDownCapture={guard}>
      <App key={actor.id} ownerId={actor.id} account={actor} onSignOut={() => { void session.signOut(); }}
        verifyLegacyAdmin={actor.isAdmin ? () => session.verifyAdmin(actor.id) : undefined}
        accessValid={() => !document.hidden && session.accessValid(actor.id)} />
    </div>}
    {view.status === 'open' && !concealed && !view.online &&
      <p className="field-offline" role="status">Acesso offline disponível até {new Date(view.deadline).toLocaleString('pt-BR',
        { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.</p>}
    {protectedView && <main className="field-access">
      <div className="field-access-panel">
        <div className="field-brand"><img src="./favicon.svg" alt="" /><div><strong>Ecowave</strong><span>Vistorias</span></div></div>
        {view.status === 'checking' || concealed ? <p role="status">Validando acesso da equipe…</p> : <>
          <h1>Acesso da equipe</h1>
          <form onSubmit={event => {
            event.preventDefault();
            const password = senha; setSenha('');
            void session.login(usuario, password);
          }}>
            <label htmlFor="field-user">Usuário</label>
            <input id="field-user" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username"
              required value={usuario} onChange={e => setUsuario(e.target.value)} />
            <label htmlFor="field-password">Senha</label>
            <input id="field-password" type="password" autoComplete="current-password" required value={senha}
              onChange={e => setSenha(e.target.value)} />
            {view.message && <p role="alert">{view.message}</p>}
            <button type="submit">Entrar</button>
          </form>
          <p>Valide o acesso com internet para trabalhar até 24 horas sem sinal.</p>
          {session.canRetry() && <button className="secondary" onClick={() => { void session.recheck(true); }}>Validar novamente</button>}
        </>}
      </div>
    </main>}
  </>;
}
