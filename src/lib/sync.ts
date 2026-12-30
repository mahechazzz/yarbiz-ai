import type { AppSettings, Conversation, Project, SyncPayload } from '../types';
import { decryptText, encryptText } from './crypto';
import { findSyncGist, pullEncryptedSyncGist, pushEncryptedSyncGist } from './github';

export function buildSyncPayload(
  settings: AppSettings,
  conversations: Conversation[],
  projects: Project[]
): SyncPayload {
  const payload: SyncPayload = {
    version: 1,
    exportedAt: Date.now(),
    accountUsername: settings.account.username || settings.github.username || 'yarbiz',
    deviceId: settings.account.deviceId,
    deviceName: settings.account.deviceName,
    conversations,
    projects,
    rotation: settings.rotation,
    providersNoKeys: settings.providers.map(({ apiKey: _k, health: _h, ...rest }) => rest),
  };

  if (settings.account.includeApiKeysInSync) {
    const apiKeys: Record<string, string> = {};
    for (const p of settings.providers) {
      if (p.apiKey.trim()) apiKeys[p.id] = p.apiKey.trim();
    }
    payload.apiKeys = apiKeys;
    if (settings.github.token) payload.githubToken = settings.github.token;
    if (settings.github.username) payload.githubUsername = settings.github.username;
  }

  return payload;
}

export function mergeConversations(local: Conversation[], remote: Conversation[]): Conversation[] {
  const map = new Map<string, Conversation>();
  for (const c of local) map.set(c.id, c);
  for (const r of remote) {
    const existing = map.get(r.id);
    if (!existing) {
      map.set(r.id, r);
      continue;
    }
    // Merge messages by ID, preserving chronological order
    const msgMap = new Map<string, Conversation['messages'][number]>();
    for (const m of existing.messages) msgMap.set(m.id, m);
    for (const m of r.messages) msgMap.set(m.id, m);
    const mergedMessages = Array.from(msgMap.values()).sort((a, b) => a.timestamp - b.timestamp);
    map.set(r.id, {
      ...(r.updatedAt >= existing.updatedAt ? r : existing),
      messages: mergedMessages,
      updatedAt: Math.max(existing.updatedAt, r.updatedAt),
    });
  }
  return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function mergeProjects(local: Project[], remote: Project[]): Project[] {
  const map = new Map<string, Project>();
  for (const p of local) map.set(p.id, p);
  for (const r of remote) {
    const existing = map.get(r.id);
    if (!existing) {
      map.set(r.id, r);
      continue;
    }
    const mergedFiles: Project['files'] = { ...existing.files };
    for (const [fp, file] of Object.entries(r.files)) {
      const localFile = mergedFiles[fp];
      if (!localFile || file.updatedAt >= localFile.updatedAt) {
        mergedFiles[fp] = file;
      }
    }
    map.set(r.id, {
      ...(r.updatedAt >= existing.updatedAt ? r : existing),
      files: mergedFiles,
      updatedAt: Math.max(existing.updatedAt, r.updatedAt),
    });
  }
  return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function syncPushToCloud(
  settings: AppSettings,
  conversations: Conversation[],
  projects: Project[]
): Promise<{ gistId: string; syncedAt: number }> {
  const token = settings.github.token.trim();
  const passphrase = settings.account.passphrase;
  if (!token) throw new Error('Conecta tu token de GitHub en Ajustes para sincronizar en la nube.');
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Define una frase secreta (mínimo 4 caracteres) para cifrar tus datos con AES-256.');
  }

  let gistId = settings.github.syncGistId || (await findSyncGist(token)) || undefined;
  const payload = buildSyncPayload(settings, conversations, projects);
  const encrypted = await encryptText(JSON.stringify(payload), passphrase);
  gistId = await pushEncryptedSyncGist(
    token,
    encrypted,
    settings.account.username || settings.github.username,
    gistId
  );
  return { gistId, syncedAt: Date.now() };
}

export async function syncPullFromCloud(
  settings: AppSettings
): Promise<{ payload: SyncPayload; gistId: string }> {
  const token = settings.github.token.trim();
  const passphrase = settings.account.passphrase;
  if (!token) throw new Error('Conecta tu token de GitHub primero.');
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Ingresa la misma frase secreta que usaste en tu otro dispositivo.');
  }

  const gistId = settings.github.syncGistId || (await findSyncGist(token));
  if (!gistId) {
    throw new Error('No se encontró ningún respaldo en tu cuenta de GitHub todavía. Sube primero desde tu PC.');
  }
  const encrypted = await pullEncryptedSyncGist(token, gistId);
  const plaintext = await decryptText(encrypted, passphrase);
  const payload = JSON.parse(plaintext) as SyncPayload;
  return { payload, gistId };
}

// --- Pairing Code / QR Encoding ---

export interface PairingBundle {
  v: 1;
  u: string; // account username
  g: string; // github sync gist id
  t: string; // github token (so phone can pull/push immediately)
  p: string; // sync passphrase
  k?: Record<string, string>; // optional AI api keys
}

export function encodePairingCode(bundle: PairingBundle): string {
  const json = JSON.stringify(bundle);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const b64 = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `YARBIZ1:${b64}`;
}

export function decodePairingCode(code: string): PairingBundle {
  const trimmed = code.trim();
  if (!trimmed.startsWith('YARBIZ1:')) {
    throw new Error('Código de emparejamiento inválido (debe empezar por YARBIZ1:).');
  }
  let b64 = trimmed.slice('YARBIZ1:'.length).replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as PairingBundle;
  if (!parsed || parsed.v !== 1 || !parsed.t || !parsed.p) {
    throw new Error('Datos de emparejamiento incompletos.');
  }
  return parsed;
}
