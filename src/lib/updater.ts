import { unifiedFetch } from './platform';

const RELEASES_API = 'https://api.github.com/repos/mahechazzz/yarbiz-ai/releases/latest';

export interface ReleaseAssetInfo {
  name: string;
  size: number;
  downloadUrl: string;
  version: string;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  notes: string;
  setupExe?: ReleaseAssetInfo;
  portableExe?: ReleaseAssetInfo;
  androidApk?: ReleaseAssetInfo;
}

export function getAppVersion(): string {
  try {
    // Injected by Vite define
    if (typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__) {
      return __APP_VERSION__;
    }
  } catch {}
  return '1.2.0';
}

export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function parseVersionFromText(text: string): string {
  const m = text.match(/(\d+\.\d+\.\d+)/);
  return m ? m[1] : '0.0.0';
}

function pickHighest(assets: ReleaseAssetInfo[]): ReleaseAssetInfo | undefined {
  if (!assets.length) return undefined;
  return [...assets].sort((a, b) => compareVersions(b.version, a.version))[0];
}

export async function checkForUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = getAppVersion();
  const res = await unifiedFetch(RELEASES_API, {
    method: 'GET',
    headers: { Accept: 'application/vnd.github+json' },
    timeoutMs: 15000,
  });

  if (!res.ok) {
    throw new Error(`No se pudo consultar GitHub Releases (HTTP ${res.status}).`);
  }

  const data = JSON.parse(res.body) as {
    name?: string;
    tag_name?: string;
    html_url?: string;
    body?: string;
    assets?: { name: string; size: number; browser_download_url: string }[];
  };

  const assets = (data.assets || []).map<ReleaseAssetInfo>((a) => ({
    name: a.name,
    size: a.size,
    downloadUrl: a.browser_download_url,
    version: parseVersionFromText(a.name),
  }));

  const setupExe = pickHighest(assets.filter((a) => /setup\.exe$/i.test(a.name)));
  const portableExe = pickHighest(assets.filter((a) => /portable\.exe$/i.test(a.name)));
  const androidApk = pickHighest(assets.filter((a) => /\.apk$/i.test(a.name)));

  const candidateVersions = [
    parseVersionFromText(data.name || ''),
    parseVersionFromText(data.tag_name || ''),
    setupExe?.version || '0.0.0',
    portableExe?.version || '0.0.0',
    androidApk?.version || '0.0.0',
  ];

  const latestVersion = candidateVersions.sort((a, b) => compareVersions(b, a))[0] || currentVersion;

  return {
    currentVersion,
    latestVersion,
    hasUpdate: compareVersions(latestVersion, currentVersion) > 0,
    releaseUrl: data.html_url || 'https://github.com/mahechazzz/yarbiz-ai/releases/latest',
    notes: data.body || '',
    setupExe,
    portableExe,
    androidApk,
  };
}
