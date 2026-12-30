// Unified platform abstraction: Electron Desktop (.exe), Capacitor Android (.apk), and Web Browser

import { Clipboard } from '@capacitor/clipboard';
import { Capacitor } from '@capacitor/core';

export const isElectron = () => Boolean(typeof window !== 'undefined' && window.yarbizDesktop?.isElectron);
export const isNativeMobile = () => Capacitor.isNativePlatform();
export const getPlatformLabel = (): 'PC Desktop' | 'Android' | 'Web' => {
  if (isElectron()) return 'PC Desktop';
  if (isNativeMobile()) return 'Android';
  return 'Web';
};

export interface UnifiedFetchResponse {
  ok: boolean;
  status: number;
  statusText: string;
  body: string;
  headers: Record<string, string>;
}

export async function unifiedFetch(
  url: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    timeoutMs?: number;
  } = {}
): Promise<UnifiedFetchResponse> {
  // Prefer Electron main-process fetch to bypass CORS completely on desktop
  if (isElectron() && window.yarbizDesktop?.netFetch) {
    return window.yarbizDesktop.netFetch(url, options);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs || 90000);
  try {
    const res = await fetch(url, {
      method: options.method || 'GET',
      headers: options.headers || {},
      body: options.body,
      signal: controller.signal,
    });
    const body = await res.text();
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => {
      headers[k] = v;
    });
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      body,
      headers,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error de red';
    return {
      ok: false,
      status: 0,
      statusText: msg,
      body: '',
      headers: {},
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function copyToClipboard(text: string): Promise<void> {
  try {
    if (isNativeMobile()) {
      await Clipboard.write({ string: text });
      return;
    }
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!/^https?:\/\//i.test(url)) return;
  if (isElectron() && window.yarbizDesktop?.openExternal) {
    await window.yarbizDesktop.openExternal(url);
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function saveSecretBundle(json: string): Promise<void> {
  if (isElectron() && window.yarbizDesktop?.secretsSave) {
    await window.yarbizDesktop.secretsSave(json);
    return;
  }
  try {
    localStorage.setItem('yarbiz_secrets_v1', json);
  } catch {}
}

export async function loadSecretBundle(): Promise<string | null> {
  if (isElectron() && window.yarbizDesktop?.secretsLoad) {
    const res = await window.yarbizDesktop.secretsLoad();
    if (res) return res;
  }
  try {
    return localStorage.getItem('yarbiz_secrets_v1');
  } catch {
    return null;
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
