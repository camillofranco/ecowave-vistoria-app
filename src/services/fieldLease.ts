export const offlineWindow = 24 * 60 * 60 * 1000;

export interface FieldIdentity { id: string; usuario: string; isAdmin: boolean }
export interface FieldGrant {
  identity: FieldIdentity;
  token: string;
  validFor: number;
}
export interface SavedAccess {
  identity: FieldIdentity;
  token: string;
  checkedAt: number;
  deadline: number;
  lastSeen: number;
  consumed: number;
  epoch: string;
}

export function grantAt(grant: FieldGrant, now: number, epoch: string): SavedAccess {
  if (!Number.isFinite(grant.validFor) || grant.validFor <= 0) throw new Error('Prazo de acesso inválido.');
  return { identity: grant.identity, token: grant.token, checkedAt: now, lastSeen: now, consumed: 0, epoch,
    deadline: now + Math.min(grant.validFor, offlineWindow) };
}

export function leaseValid(grant: SavedAccess | null, now: number, elapsedSinceCheck = 0): grant is SavedAccess {
  return grant !== null && Number.isFinite(now) && Number.isFinite(grant.lastSeen)
    && Number.isFinite(grant.consumed) && grant.consumed >= 0 && grant.checkedAt <= grant.lastSeen && now >= grant.lastSeen && now < grant.deadline
    && grant.deadline - grant.checkedAt <= offlineWindow && grant.deadline - grant.checkedAt > elapsedSinceCheck;
}
