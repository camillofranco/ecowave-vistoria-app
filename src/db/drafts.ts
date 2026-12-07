import { db, type DraftSnapshot, type Vistoria } from './database';

/** One serialized writer per app instance. Boundaries invalidate queued old work. */
export class DraftWriter {
  private tail: Promise<unknown> = Promise.resolve();
  private epoch = 0;
  private revision = 0;
  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const result = this.tail.catch(() => undefined).then(work);
    this.tail = result.catch(() => undefined);
    return result;
  }
  write(snapshot: DraftSnapshot): Promise<boolean> {
    const epoch = this.epoch;
    const revision = ++this.revision;
    const copy = structuredClone(snapshot);
    return this.enqueue(async () => {
      if (epoch !== this.epoch || revision !== this.revision) return false;
      await db.rascunhos.put(copy);
      return epoch === this.epoch && revision === this.revision;
    });
  }
  discard(): Promise<void> {
    ++this.epoch;
    ++this.revision;
    return this.enqueue(async () => { await db.rascunhos.delete('active'); });
  }
  finalize(record: Vistoria): Promise<Vistoria> {
    ++this.epoch;
    ++this.revision;
    const copy = structuredClone(record);
    return this.enqueue(() => db.transaction('rw', db.vistorias, db.rascunhos, async () => {
      const existing = !copy.id && copy.inspection_uid ? await db.vistorias.filter(item => item.inspection_uid === copy.inspection_uid).first() : undefined;
      const id = await db.vistorias.put(existing ? { ...copy, id: existing.id } : copy);
      const saved = await db.vistorias.get(id);
      if (!saved) throw new Error('Não foi possível confirmar a gravação.');
      await db.rascunhos.delete('active');
      return saved;
    }));
  }
}
