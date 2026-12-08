import { fieldVault } from './fieldVault';
import { grantAt, leaseValid, type FieldGrant, type FieldIdentity, type SavedAccess } from './fieldLease';

export interface FieldProvider {
  login(usuario: string, password: string): Promise<FieldGrant>;
  validate(token: string): Promise<FieldGrant>;
  logout(token: string): Promise<void>;
}

export class FieldFailure extends Error {
  readonly kind: 'denied' | 'unavailable' | 'configuration';
  constructor(kind: FieldFailure['kind'], message: string) {
    super(message);
    this.kind = kind;
  }
}

type Status = 'checking' | 'locked' | 'open';
interface AccessView {
  status: Status;
  account: FieldIdentity | null;
  online: boolean;
  deadline: number;
  message: string;
}
const initialView: AccessView = { status: 'checking', account: null, online: false, deadline: 0, message: '' };
const cacheName = 'field-session-v1';
const logoutSignal = 'ecowave.field.logout';

export class TeamSession {
  private view: AccessView = initialView;
  private readonly listeners = new Set<() => void>();
  private saved: SavedAccess | null = null;
  private pending = Promise.resolve();
  private generation = 0;
  private checking: Promise<void> | null = null;
  private initialized = false;
  private originTime = 0;
  private elapsedAtOrigin = 0;
  private expiryTimer?: ReturnType<typeof setTimeout>;

  private readonly provider: FieldProvider;
  constructor(provider: FieldProvider) { this.provider = provider; }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  snapshot = () => this.view;

  private emit(status: Status, message = '', online = false) {
    this.view = { status, message, online, account: status === 'open' ? this.saved?.identity ?? null : status === 'checking' ? this.view.account : null,
      deadline: status === 'open' ? this.saved?.deadline ?? 0 : 0 };
    this.listeners.forEach(listener => listener());
  }

  private enqueue(operation: () => Promise<void>) {
    const run = this.pending.then(operation, operation);
    this.pending = run.catch(() => undefined);
    return run;
  }

  private startClock(saved: SavedAccess) {
    this.originTime = performance.now();
    this.elapsedAtOrigin = Math.max(Date.now() - saved.checkedAt, saved.consumed + Math.max(0, Date.now() - saved.lastSeen));
  }

  private elapsed() { return this.elapsedAtOrigin + Math.max(0, performance.now() - this.originTime); }

  private valid() {
    return leaseValid(this.saved, Date.now(), this.elapsed()) && this.saved.epoch === localStorage.getItem(logoutSignal);
  }

  private store(saved: SavedAccess) {
    const generation = this.generation;
    return this.enqueue(() => fieldVault.put(cacheName, saved, () =>
      generation === this.generation && saved.epoch === localStorage.getItem(logoutSignal)));
  }

  async checkpoint() {
    if (!this.saved || this.view.status !== 'open') return;
    if (!this.valid()) { await this.expire(); return; }
    const saved = { ...this.saved, lastSeen: Date.now(), consumed: this.elapsed() };
    this.saved = saved;
    await this.store(saved);
  }

  accessValid = (id: string): boolean => this.view.status === 'open' && this.saved?.identity.id === id && this.valid();

  private scheduleExpiry() {
    clearTimeout(this.expiryTimer);
    if (!this.saved) return;
    const remaining = Math.min(this.saved.deadline - Date.now(), this.saved.deadline - this.saved.checkedAt - this.elapsed());
    this.expiryTimer = setTimeout(() => { if (!this.valid()) void this.expire(); else this.scheduleExpiry(); }, Math.max(1, remaining));
  }

  private expire() {
    clearTimeout(this.expiryTimer);
    this.emit('locked', 'As 24 horas de acesso sem internet terminaram. Conecte-se para validar seu acesso.');
    // Keep the credential for a future online validation, but invalidate this offline window durably.
    if (!this.saved) return Promise.resolve();
    const saved = { ...this.saved, deadline: this.saved.checkedAt };
    this.saved = saved;
    return this.store(saved);
  }

  private async accept(grant: FieldGrant, epoch: number, stamp: string | null) {
    if (this.generation !== epoch) return;
    if (!stamp || stamp !== localStorage.getItem(logoutSignal)) return;
    const saved = grantAt(grant, Date.now(), stamp);
    await this.store(saved);
    if (this.generation !== epoch || stamp !== localStorage.getItem(logoutSignal)) return;
    this.saved = saved;
    this.startClock(saved);
    this.emit('open', '', true);
    this.scheduleExpiry();
  }

  private async clear(message: string, broadcast: boolean) {
    this.generation++;
    this.checking = null;
    clearTimeout(this.expiryTimer);
    this.saved = null;
    this.emit('locked', message);
    if (!broadcast) return;
    const stamp = crypto.randomUUID();
    localStorage.setItem(logoutSignal, stamp);
    await this.enqueue(() => fieldVault.remove(cacheName, () => localStorage.getItem(logoutSignal) === stamp));
  }

  async start() {
    if (this.initialized) return;
    this.initialized = true;
    const epoch = this.generation;
    try {
      const saved = await fieldVault.get<SavedAccess>(cacheName);
      if (epoch !== this.generation) return;
      if (saved && saved.epoch === localStorage.getItem(logoutSignal)) { this.saved = saved; this.startClock(saved); }
      await this.recheck(true);
    } catch {
      if (epoch === this.generation) this.emit('locked', 'Não foi possível ler o acesso protegido neste aparelho. Entre novamente.');
    }
  }

  canRetry() { return this.saved !== null; }

  async login(usuario: string, password: string) {
    const clearing = this.clear('', true);
    const epoch = this.generation;
    try {
      const stamp = localStorage.getItem(logoutSignal);
      await clearing;
      if (this.generation !== epoch || stamp !== localStorage.getItem(logoutSignal)) return;
      this.emit('checking');
      await this.accept(await this.provider.login(usuario.trim(), password), epoch, stamp);
    }
    catch (err) {
      if (this.generation === epoch) this.emit('locked', err instanceof FieldFailure ? err.message : 'Não foi possível entrar. Tente novamente.');
    }
  }

  async signOut() {
    const token = this.saved?.token;
    const clearing = this.clear('', true);
    if (token) void this.provider.logout(token).catch(() => undefined);
    await clearing;
  }

  handleStorage = (event: StorageEvent) => {
    if ((event.key === logoutSignal || event.key === null) && this.saved?.epoch !== localStorage.getItem(logoutSignal)) {
      void this.clear('A sessão deste aparelho foi encerrada.', false);
    }
  };

  async recheck(hideWhileChecking = false) {
    const source = this.saved;
    if (!source) { this.emit('locked'); return; }
    if (hideWhileChecking || !this.valid()) this.emit('checking');
    if (this.checking) return this.checking;
    const epoch = this.generation;
    const run = (async () => {
      try {
        const grant = await this.provider.validate(source.token);
        if (epoch !== this.generation) return;
        if (grant.identity.id !== source.identity.id) {
          await this.clear('A conta foi alterada. Entre novamente.', true);
          return;
        }
        await this.accept(grant, epoch, source.epoch);
      } catch (err) {
        if (epoch !== this.generation) return;
        if (err instanceof FieldFailure && err.kind === 'unavailable') {
          if (this.valid() && this.saved) {
            const updated = { ...this.saved, lastSeen: Date.now(), consumed: this.elapsed() };
            this.saved = updated;
            await this.store(updated);
            if (this.generation !== epoch || !this.valid()) return;
            this.emit('open', '', false);
            this.scheduleExpiry();
          } else await this.expire();
        } else {
          await this.clear(err instanceof FieldFailure ? err.message : 'Não foi possível confirmar a autorização da equipe.', true);
        }
      }
    })();
    this.checking = run;
    try { await run; } finally { if (this.checking === run) this.checking = null; }
  }

  async verifyAdmin(id: string): Promise<boolean> {
    if (!this.accessValid(id) || !this.saved?.identity.isAdmin) return false;
    await this.recheck();
    return this.accessValid(id) && this.view.online && this.saved?.identity.isAdmin === true;
  }

  interruptIfExpired() {
    if (this.view.status === 'open' && !this.valid()) { void this.expire(); return true; }
    return this.view.status !== 'open';
  }
}
