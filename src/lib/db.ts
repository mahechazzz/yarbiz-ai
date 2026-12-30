import type { AppSettings, Conversation, Project } from '../types';
import { createDefaultSettings, DEFAULT_PROVIDERS } from './providers';
import { loadSecretBundle, saveSecretBundle } from './platform';

const DB_NAME = 'yarbiz_ai_db';
const DB_VERSION = 1;
const STORE_KV = 'kv';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly');
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(`yarbiz_idb_${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      const req = tx.objectStore(STORE_KV).put(value, key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      localStorage.setItem(`yarbiz_idb_${key}`, JSON.stringify(value));
    } catch {}
  }
}

export async function loadSettings(): Promise<AppSettings> {
  const defaults = createDefaultSettings();
  const saved = await idbGet<Partial<AppSettings>>('settings');
  const rawSecrets = await loadSecretBundle();
  let secrets: { apiKeys?: Record<string, string>; githubToken?: string; passphrase?: string } = {};
  if (rawSecrets) {
    try {
      secrets = JSON.parse(rawSecrets);
    } catch {}
  }

  const mergedProviders = (saved?.providers?.length ? saved.providers : defaults.providers).map((p) => {
    const def = DEFAULT_PROVIDERS.find((d) => d.id === p.id);
    return {
      ...def,
      ...p,
      apiKey: secrets.apiKeys?.[p.id] ?? p.apiKey ?? '',
      models: p.models?.length ? p.models : def?.models || [],
      health: p.health || { status: 'unknown' as const, successCount: 0, errorCount: 0 },
    };
  });

  // Ensure any new default provider is included
  for (const def of DEFAULT_PROVIDERS) {
    if (!mergedProviders.some((p) => p.id === def.id)) {
      mergedProviders.push({
        ...def,
        apiKey: secrets.apiKeys?.[def.id] ?? '',
        health: def.health || { status: 'unknown' as const, successCount: 0, errorCount: 0 },
      });
    }
  }

  return {
    ...defaults,
    ...saved,
    providers: mergedProviders,
    rotation: { ...defaults.rotation, ...(saved?.rotation || {}) },
    github: {
      ...defaults.github,
      ...(saved?.github || {}),
      token: secrets.githubToken ?? saved?.github?.token ?? '',
    },
    account: {
      ...defaults.account,
      ...(saved?.account || {}),
      passphrase: secrets.passphrase ?? saved?.account?.passphrase ?? '',
    },
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  // Store sensitive credentials separately (DPAPI-encrypted on Electron Windows!)
  const apiKeys: Record<string, string> = {};
  for (const p of settings.providers) {
    if (p.apiKey) apiKeys[p.id] = p.apiKey;
  }
  await saveSecretBundle(
    JSON.stringify({
      apiKeys,
      githubToken: settings.github.token || '',
      passphrase: settings.account.passphrase || '',
    })
  );

  // Store non-secret settings cleanly in IndexedDB
  const sanitized: AppSettings = {
    ...settings,
    providers: settings.providers.map((p) => ({ ...p, apiKey: '' })),
    github: { ...settings.github, token: '' },
    account: { ...settings.account, passphrase: '' },
  };
  await idbSet('settings', sanitized);
}

export async function loadConversations(): Promise<Conversation[]> {
  return (await idbGet<Conversation[]>('conversations')) || [];
}

export async function saveConversations(conversations: Conversation[]): Promise<void> {
  await idbSet('conversations', conversations);
}

export async function loadProjects(): Promise<Project[]> {
  return (await idbGet<Project[]>('projects')) || [];
}

export async function saveProjects(projects: Project[]): Promise<void> {
  await idbSet('projects', projects);
}
