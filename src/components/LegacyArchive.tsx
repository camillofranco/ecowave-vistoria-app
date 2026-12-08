import { useEffect, useRef, useState } from 'react';
import { legacyIndex, legacyVisit, type ArchivedVisit, type LegacyIndex } from '../db/accountArchive';
import type { Vistoria } from '../db/database';

function description(visit: ArchivedVisit) {
  return [visit.condominio || 'Condomínio não informado', visit.bloco && 'Bloco ' + visit.bloco,
    visit.unidade && 'Unidade ' + visit.unidade, visit.data, visit.tecnico].filter(Boolean).join(' · ');
}

export default function LegacyArchive({ verifyAdmin, preview }: {
  verifyAdmin: () => Promise<boolean>;
  preview: (visit: Vistoria, verify: () => Promise<boolean>) => Promise<void>;
}) {
  const [index, setIndex] = useState<LegacyIndex>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  function close() {
    revision.current += 1;
    setIndex(undefined);
    setError('');
    setBusy(false);
  }
  useEffect(() => {
    const onHide = () => { if (document.hidden) close(); };
    window.addEventListener('offline', close);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      revision.current += 1;
      window.removeEventListener('offline', close);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  useEffect(() => {
    if (!index) return;
    let live = true;
    let checking = false;
    const timer = window.setInterval(async () => {
      if (checking) return;
      checking = true;
      try {
        if (!await verifyAdmin() && live) close();
      } catch {
        if (live) close();
      } finally {
        checking = false;
      }
    }, 60_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [index, verifyAdmin]);

  async function read(id?: number) {
    const start = ++revision.current;
    const allowed = async () => start === revision.current && navigator.onLine && await verifyAdmin() && start === revision.current;
    setBusy(true);
    setError('');
    try {
      if (id == null) {
        const archive = await legacyIndex(allowed);
        if (start === revision.current) setIndex(archive);
      } else {
        const visit = await legacyVisit(allowed, id);
        if (!visit) throw new Error('Vistoria não encontrada.');
        if (start === revision.current) await preview(visit, allowed);
      }
    } catch (reason) {
      if (start === revision.current) {
        setIndex(undefined);
        setError(reason instanceof Error ? reason.message : 'Não foi possível abrir o acervo anterior.');
      }
    } finally {
      if (start === revision.current) setBusy(false);
    }
  }

  return <section className="card" aria-label="Acervo anterior ao login">
    <h3>Acervo anterior ao login</h3>
    {index ? <>
      {index.visits.length === 0 && !index.draft && <p>Nenhuma vistoria anterior neste aparelho.</p>}
      {index.draft && <p><strong>Rascunho anterior</strong><br/>{description(index.draft)}</p>}
      {index.visits.map(visit => <div key={visit.id} className="form-group">
        <span>{description(visit)}</span>
        <button className="secondary" disabled={busy || visit.id == null} onClick={() => void read(visit.id)}>Abrir laudo anterior</button>
      </div>)}
      <button className="secondary" onClick={close}>Fechar acervo anterior</button>
    </> : <button className="secondary" disabled={busy} onClick={() => void read()}>Consultar acervo anterior</button>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
