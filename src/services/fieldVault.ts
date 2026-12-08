import Dexie, { type Table } from 'dexie';

type SealedValue = { iv: Uint8Array<ArrayBuffer>; ciphertext: ArrayBuffer };

class FieldVault extends Dexie {
  keys!: Table<CryptoKey, string>;
  values!: Table<SealedValue, string>;

  constructor() {
    super('EcowaveFieldAccess');
    this.version(1).stores({ keys: '', values: '' });
  }
}

const vault = new FieldVault();

async function deviceKey(): Promise<CryptoKey> {
  const existing = await vault.keys.get('device');
  if (existing) return existing;
  const candidate = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return vault.transaction('rw', vault.keys, async () => {
    const chosen = await vault.keys.get('device');
    if (chosen) return chosen;
    await vault.keys.add(candidate, 'device');
    return candidate;
  });
}

export const fieldVault = {
  async get<T>(name: string): Promise<T | null> {
    const value = await vault.values.get(name);
    if (!value) return null;
    const decoded = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: value.iv, additionalData: new TextEncoder().encode(name) },
      await deviceKey(), value.ciphertext,
    );
    return JSON.parse(new TextDecoder().decode(decoded)) as T;
  },
  async put<T>(name: string, data: T, current: () => boolean): Promise<void> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(name) },
      await deviceKey(), new TextEncoder().encode(JSON.stringify(data)),
    );
    await vault.transaction('rw', vault.values, async () => {
      if (current()) await vault.values.put({ iv, ciphertext }, name);
    });
  },
  async remove(name: string, current: () => boolean): Promise<void> {
    await vault.transaction('rw', vault.values, async () => {
      if (current()) await vault.values.delete(name);
    });
  },
};
