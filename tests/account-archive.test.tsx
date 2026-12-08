import Dexie from 'dexie';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { databaseForAccount, EcowaveDatabase, type DraftSnapshot, type Vistoria } from '../src/db/database';
import { DraftWriter } from '../src/db/drafts';
import { legacyIndex, legacyVisit } from '../src/db/accountArchive';

const first = 'bfd61f93-c5b9-4dc5-a08a-f68ec093a001';
const second = 'bfd61f93-c5b9-4dc5-a08a-f68ec093a002';
const deviceDB = 'EcowaveDatabase';
const opened: EcowaveDatabase[] = [];
function account(id: string) {
  const handle = databaseForAccount(id);
  opened.push(handle);
  return handle;
}
function visit(name: string): Vistoria {
  return {
    condominio: name, bloco: 'A', unidade: '01', data: '2026-12-08', hora: '08:00',
    tipo_vistoria: 'Geral', tecnico: name, responsavel_unidade: '', testes: [], createdAt: 1,
    dados_gerais: { sistema_aquecimento: false, relogio_parado_verificado: false, verificacoes_internas: [] },
    parecer_tecnico: 'Parecer ' + name, assinatura_tecnico: 'assinatura-' + name,
  };
}
function snapshot(vistoria: Vistoria): DraftSnapshot {
  return { key: 'active', vistoria, step: 1, started: true, paused: true, updatedAt: Date.now() };
}
beforeEach(async () => {
  for (const uid of [first, second]) {
    const db = account(uid);
    await db.rascunhos.clear();
    await db.vistorias.clear();
  }
});
afterEach(async () => {
  for (const db of opened.splice(0)) db.close({ disableAutoOpen: false });
  await Dexie.delete(deviceDB);
  vi.restoreAllMocks();
});

it('isolates history and signatures even when a previous account has a finalization queued', async () => {
  const a = account(first);
  const b = account(second);
  const writerA = new DraftWriter(a);
  const writerB = new DraftWriter(b);
  const pending = writerA.finalize(visit('Primeiro técnico'));
  await writerB.write(snapshot(visit('Segundo técnico')));
  await pending;
  expect(await b.vistorias.count()).toBe(0);
  expect((await b.rascunhos.get('active'))?.vistoria.assinatura_tecnico).toBe('assinatura-Segundo técnico');
  expect((await a.vistorias.toArray()).map(v => v.tecnico)).toEqual(['Primeiro técnico']);
  expect(await a.rascunhos.count()).toBe(0);
  expect(await account(first.toUpperCase()).vistorias.count()).toBe(1);
  expect(() => databaseForAccount(deviceDB)).toThrow();
});

it('keeps pre-login visits and draft separate; reading requires a fresh positive admin answer', async () => {
  const old = new EcowaveDatabase(deviceDB);
  const id = await old.vistorias.add(visit('Registro original'));
  await old.rascunhos.put(snapshot(visit('Rascunho anterior')));
  old.close();
  const allowed = vi.fn<() => Promise<boolean>>().mockResolvedValue(false);
  await expect(legacyIndex(allowed)).rejects.toThrow('administrador');
  await expect(legacyVisit(allowed, Number(id))).rejects.toThrow('administrador');
  allowed.mockResolvedValue(true);
  const index = await legacyIndex(allowed);
  expect(index.visits[0].condominio).toBe('Registro original');
  expect(index.draft?.condominio).toBe('Rascunho anterior');
  expect(index.visits[0]).not.toHaveProperty('assinatura_tecnico');
  expect(index.draft).not.toHaveProperty('assinatura_tecnico');
  expect((await legacyVisit(allowed, Number(id)))?.assinatura_tecnico).toBe('assinatura-Registro original');
  expect(await account(second).vistorias.count()).toBe(0);
  expect(await account(first).rascunhos.count()).toBe(0);
  allowed.mockResolvedValue(false);
  await expect(legacyVisit(allowed, Number(id))).rejects.toThrow('administrador');
  const unchanged = new EcowaveDatabase(deviceDB);
  expect(await unchanged.vistorias.count()).toBe(1);
  expect((await unchanged.rascunhos.get('active'))?.vistoria.condominio).toBe('Rascunho anterior');
  unchanged.close();
});

it('can read a pre-draft database without upgrading or creating a missing device database', async () => {
  const admin = async () => true;
  expect(await legacyIndex(admin)).toEqual({ visits: [] });
  expect(await Dexie.exists(deviceDB)).toBe(false);
  const old = new Dexie(deviceDB);
  old.version(4).stores({ vistorias: '++id, data, condominio, tecnico, unidade, createdAt' });
  await old.table('vistorias').add(visit('Antiga'));
  old.close();
  expect((await legacyIndex(admin)).visits[0].condominio).toBe('Antiga');
  const inspect = new Dexie(deviceDB);
  await inspect.open();
  expect(inspect.verno).toBe(4);
  expect(inspect.tables.map(t => t.name)).toEqual(['vistorias']);
  inspect.close();
});
