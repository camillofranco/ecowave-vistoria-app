import Dexie from 'dexie';
import type { DraftSnapshot, Vistoria } from './database';

export interface InspectionWorkspaceProps {
  ownerId: string;
  verifyLegacyAdmin?: () => Promise<boolean>;
  account?: { id: string; usuario: string; isAdmin: boolean };
  onSignOut?: () => void;
  accessValid?: () => boolean;
}

export type ArchivedVisit = Partial<Pick<Vistoria, 'id' | 'condominio' | 'bloco' | 'unidade' | 'tecnico' | 'data' | 'tipo_vistoria'>>;
export interface LegacyIndex {
  visits: ArchivedVisit[];
  draft?: ArchivedVisit;
}

function summary(record: Partial<Vistoria>): ArchivedVisit {
  const {id, condominio, bloco, unidade, tecnico, data, tipo_vistoria} = record;
  return {id, condominio, bloco, unidade, tecnico, data, tipo_vistoria};
}

async function readOriginal<T>(isAdmin: () => Promise<boolean>, run: (original: Dexie) => Promise<T>, empty: T) {
  if (!await isAdmin()) throw new Error('O acesso ao acervo anterior exige confirmação de administrador com internet.');
  if (!await Dexie.exists('EcowaveDatabase')) return empty;
  // Opening without declaring any schema reads the installed version; no upgrade or migration runs.
  const original = new Dexie('EcowaveDatabase');
  try {
    await original.open();
    return await run(original);
  } finally {
    original.close();
  }
}

export async function legacyIndex(isAdmin: () => Promise<boolean>): Promise<LegacyIndex> {
  return readOriginal<LegacyIndex>(isAdmin, async original => {
    const visits: ArchivedVisit[] = [];
    await original.table<Vistoria>('vistorias').reverse().each(record => {
      visits.push(summary(record));
    });
    const drafts = original.tables.find(t => t.name === 'rascunhos');
    const active = drafts && await original.table<DraftSnapshot>('rascunhos').get('active');
    return { visits, draft: active && summary(active.vistoria) };
  }, { visits: [] });
}

export function legacyVisit(isAdmin: () => Promise<boolean>, id: number) {
  return readOriginal(isAdmin, original => original.table<Vistoria>('vistorias').get(id), undefined);
}
