import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { TeamSession, FieldFailure, type FieldProvider } from '../src/services/teamAccess';
import { fieldVault } from '../src/services/fieldVault';
import { offlineWindow } from '../src/services/fieldLease';

const initial = new Date('2026-12-08T11:00:00Z').getTime();
const fieldUser = { id: '11111111-1111-4111-8111-111111111111', usuario: 'campo-teste', isAdmin: false };
const offline = new FieldFailure('unavailable', 'Sem internet.');
const denied = new FieldFailure('denied', 'Acesso suspenso.');
const grant = { identity: fieldUser, token: 'fixture-opaque-access', validFor: offlineWindow };
let sessions: TeamSession[];

function startSession(provider: FieldProvider) {
  const session = new TeamSession(provider);
  sessions.push(session);
  return session;
}
function mockProvider() {
  return { login: vi.fn<FieldProvider['login']>().mockResolvedValue(grant),
    validate: vi.fn<FieldProvider['validate']>().mockResolvedValue(grant),
    logout: vi.fn<FieldProvider['logout']>().mockResolvedValue(undefined) };
}
beforeEach(async () => {
  vi.stubGlobal('crypto', webcrypto);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(initial);
  localStorage.clear();
  await fieldVault.remove('field-session-v1', () => true);
  sessions = [];
});
afterEach(async () => {
  await Promise.all(sessions.map(session => session.signOut()));
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('acesso individual de campo', () => {
  it('nega a primeira entrada sem autorização online', async () => {
    const provider = mockProvider();
    provider.login.mockRejectedValueOnce(offline).mockRejectedValueOnce(denied);
    const session = startSession(provider);
    await session.start();
    expect(session.snapshot().status).toBe('locked');
    await session.login('alguem', 'fixture-password');
    expect(session.snapshot().message).toBe('Sem internet.');
    await session.login('alguem', 'fixture-password');
    expect(session.snapshot().message).toBe('Acesso suspenso.');
    expect(session.canRetry()).toBe(false);
  });

  it('protege o token persistido e encerra a sessão ao sair', async () => {
    const provider = mockProvider();
    const session = startSession(provider);
    await session.login('campo-teste', 'fixture-password');
    expect(session.accessValid(fieldUser.id)).toBe(true);
    expect(session.snapshot().online).toBe(true);
    expect(JSON.stringify(localStorage)).not.toContain(grant.token);
    expect(JSON.stringify(localStorage)).not.toContain('fixture-password');
    const stored = await fieldVault.get<{ token: string; password?: string }>('field-session-v1');
    expect(stored?.token).toBe(grant.token);
    expect(stored).not.toHaveProperty('password');
    await session.signOut();
    expect(provider.logout).toHaveBeenCalledWith(grant.token);
    const reopened = startSession(provider);
    await reopened.start();
    expect(reopened.snapshot().status).toBe('locked');
    expect(provider.validate).not.toHaveBeenCalled();
  });

  it('reabrir durante a janela offline não renova o limite de 24h', async () => {
    const provider = mockProvider();
    const session = startSession(provider);
    await session.login('campo-teste', 'fixture-password');
    provider.validate.mockRejectedValue(offline);
    vi.setSystemTime(initial + offlineWindow - 5_000);
    const reopened = startSession(provider);
    await reopened.start();
    expect(reopened.snapshot()).toMatchObject({ online: false, deadline: initial + offlineWindow, status: 'open' });
    vi.setSystemTime(initial + offlineWindow);
    expect(reopened.interruptIfExpired()).toBe(true);
    expect(reopened.accessValid(fieldUser.id)).toBe(false);
    await reopened.recheck();
    expect(reopened.snapshot().status).toBe('locked');
    const expired = startSession(provider);
    await expired.start();
    expect(expired.snapshot().status).toBe('locked');
    provider.validate.mockResolvedValue(grant);
    await expired.recheck();
    expect(expired.snapshot()).toMatchObject({ online: true, deadline: initial + 2 * offlineWindow, status: 'open' });
  });

  it('nega acesso ao receber revogação mesmo dentro das 24h', async () => {
    const provider = mockProvider();
    const session = startSession(provider);
    await session.login('campo-teste', 'fixture-password');
    provider.validate.mockRejectedValueOnce(denied).mockRejectedValue(offline);
    await session.recheck();
    expect(session.snapshot()).toMatchObject({ status: 'locked', account: null, message: denied.message });
    const reopened = startSession(provider);
    await reopened.start();
    expect(reopened.snapshot().status).toBe('locked');
    expect(reopened.canRetry()).toBe(false);
  });

  it('bloqueia regressão do relógio ao reabrir sem rede e requer autorização online', async () => {
    const provider = mockProvider();
    const session = startSession(provider);
    await session.login('campo-teste', 'fixture-password');
    vi.setSystemTime(initial + 120_000);
    await session.checkpoint();
    vi.setSystemTime(initial + 60_000);
    provider.validate.mockRejectedValue(offline);
    const reopened = startSession(provider);
    await reopened.start();
    expect(reopened.snapshot().status).toBe('locked');
  });

  it('exige autorização online atualizada para o acervo administrativo', async () => {
    const provider = mockProvider();
    const session = startSession(provider);
    const admin = { ...grant, identity: { ...fieldUser, isAdmin: true } };
    provider.login.mockResolvedValue(admin);
    await session.login('responsavel', 'fixture-password');
    provider.validate.mockResolvedValueOnce(admin);
    expect(await session.verifyAdmin(fieldUser.id)).toBe(true);
    provider.validate.mockRejectedValueOnce(offline);
    expect(await session.verifyAdmin(fieldUser.id)).toBe(false);
    provider.validate.mockResolvedValueOnce(grant);
    expect(await session.verifyAdmin(fieldUser.id)).toBe(false);
  });

  it('ignora uma resposta online atrasada após logout', async () => {
    const provider = mockProvider();
    const session = startSession(provider);
    await session.login('campo-teste', 'fixture-password');
    let resolve!: (result: typeof grant) => void;
    provider.validate.mockReturnValue(new Promise(done => { resolve = done; }));
    const outstanding = session.recheck();
    await session.signOut();
    resolve(grant);
    await outstanding;
    expect(session.snapshot().status).toBe('locked');
    expect(await fieldVault.get('field-session-v1')).toBeNull();
  });

  it('preserva a sessão mais recente quando outra aba processa a saída', async () => {
    const provider = mockProvider();
    const first = startSession(provider);
    await first.login('campo-teste', 'fixture-password');
    const second = startSession(provider);
    await second.login('campo-teste', 'fixture-password');
    first.handleStorage(new StorageEvent('storage', { key: 'ecowave.field.logout' }));
    expect(first.snapshot().status).toBe('locked');
    const reopened = startSession(provider);
    await reopened.start();
    expect(reopened.accessValid(fieldUser.id)).toBe(true);
  });
});
