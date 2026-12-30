import { unifiedFetch } from './platform';

const API = 'https://api.github.com';

function ghHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64Utf8(b64: string): string {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export interface GitHubUser {
  login: string;
  avatar_url: string;
  name?: string;
  public_repos: number;
}

export interface GitHubRepoSummary {
  name: string;
  full_name: string;
  private: boolean;
  html_url: string;
  default_branch: string;
  description?: string;
  updated_at: string;
  has_pages: boolean;
}

export async function getGitHubUser(token: string): Promise<GitHubUser> {
  if (!token.trim()) throw new Error('Token de GitHub vacío.');
  const res = await unifiedFetch(`${API}/user`, { headers: ghHeaders(token), timeoutMs: 20000 });
  if (!res.ok) throw new Error(`GitHub auth error (${res.status}): ${res.body.slice(0, 180)}`);
  return JSON.parse(res.body) as GitHubUser;
}

export async function listGitHubRepos(token: string, perPage = 30): Promise<GitHubRepoSummary[]> {
  const res = await unifiedFetch(`${API}/user/repos?sort=updated&per_page=${perPage}`, {
    headers: ghHeaders(token),
    timeoutMs: 20000,
  });
  if (!res.ok) throw new Error(`Error listando repos (${res.status}): ${res.body.slice(0, 180)}`);
  return JSON.parse(res.body) as GitHubRepoSummary[];
}

export async function createGitHubRepo(
  token: string,
  options: { name: string; description?: string; isPrivate?: boolean; autoInit?: boolean }
): Promise<GitHubRepoSummary> {
  const res = await unifiedFetch(`${API}/user/repos`, {
    method: 'POST',
    headers: ghHeaders(token),
    body: JSON.stringify({
      name: options.name,
      description: options.description || 'Creado con Yarbiz AI',
      private: Boolean(options.isPrivate),
      auto_init: options.autoInit ?? true,
    }),
    timeoutMs: 30000,
  });
  if (!res.ok) {
    throw new Error(`No se pudo crear el repo (${res.status}): ${res.body.slice(0, 260)}`);
  }
  return JSON.parse(res.body) as GitHubRepoSummary;
}

export async function pushFilesToRepo(
  token: string,
  fullName: string,
  files: Record<string, string>,
  commitMessage = 'Actualización automática desde Yarbiz AI',
  branch?: string
): Promise<{ commitSha: string; branch: string; url: string; fileCount: number }> {
  const headers = ghHeaders(token);
  const entries = Object.entries(files).filter(([p]) => p && !p.startsWith('.git/'));
  if (entries.length === 0) throw new Error('No hay archivos para subir.');

  // Check repo info & default branch
  const repoRes = await unifiedFetch(`${API}/repos/${fullName}`, { headers, timeoutMs: 20000 });
  if (!repoRes.ok) throw new Error(`Repo ${fullName} no accesible (${repoRes.status}).`);
  const repo = JSON.parse(repoRes.body) as { default_branch: string; html_url: string };
  const targetBranch = branch || repo.default_branch || 'main';

  // Try to read latest commit SHA (if repo is empty, initialize first file via contents API!)
  const refRes = await unifiedFetch(`${API}/repos/${fullName}/git/ref/heads/${encodeURIComponent(targetBranch)}`, {
    headers,
    timeoutMs: 20000,
  });

  if (!refRes.ok) {
    // Empty repository: upload files via Contents API sequentially (first creates main branch)
    let lastSha = '';
    for (const [filePath, content] of entries) {
      const cleanPath = filePath.replace(/^\/+/, '');
      const putRes = await unifiedFetch(`${API}/repos/${fullName}/contents/${cleanPath.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({
          message: commitMessage,
          content: toBase64Utf8(content),
          branch: targetBranch,
        }),
        timeoutMs: 30000,
      });
      if (!putRes.ok) {
        throw new Error(`Error subiendo ${cleanPath} (${putRes.status}): ${putRes.body.slice(0, 200)}`);
      }
      const putData = JSON.parse(putRes.body);
      lastSha = putData?.commit?.sha || lastSha;
    }
    return {
      commitSha: lastSha,
      branch: targetBranch,
      url: repo.html_url,
      fileCount: entries.length,
    };
  }

  const refData = JSON.parse(refRes.body) as { object: { sha: string } };
  const parentCommitSha = refData.object.sha;

  // Fetch base tree SHA
  const commitRes = await unifiedFetch(`${API}/repos/${fullName}/git/commits/${parentCommitSha}`, {
    headers,
    timeoutMs: 20000,
  });
  if (!commitRes.ok) throw new Error(`Error leyendo commit base (${commitRes.status}).`);
  const baseCommit = JSON.parse(commitRes.body) as { tree: { sha: string } };

  // Create blobs in parallel (small batches to be gentle with rate limits)
  const treeItems: { path: string; mode: string; type: string; sha: string }[] = [];
  for (const [filePath, content] of entries) {
    const cleanPath = filePath.replace(/^\/+/, '');
    const blobRes = await unifiedFetch(`${API}/repos/${fullName}/git/blobs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ content, encoding: 'utf-8' }),
      timeoutMs: 30000,
    });
    if (!blobRes.ok) throw new Error(`Error creando blob para ${cleanPath} (${blobRes.status})`);
    const blob = JSON.parse(blobRes.body) as { sha: string };
    treeItems.push({ path: cleanPath, mode: '100644', type: 'blob', sha: blob.sha });
  }

  // Create new tree
  const treeRes = await unifiedFetch(`${API}/repos/${fullName}/git/trees`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      base_tree: baseCommit.tree.sha,
      tree: treeItems,
    }),
    timeoutMs: 30000,
  });
  if (!treeRes.ok) throw new Error(`Error creando árbol git (${treeRes.status}): ${treeRes.body.slice(0, 200)}`);
  const newTree = JSON.parse(treeRes.body) as { sha: string };

  // Create commit
  const newCommitRes = await unifiedFetch(`${API}/repos/${fullName}/git/commits`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      message: commitMessage,
      tree: newTree.sha,
      parents: [parentCommitSha],
    }),
    timeoutMs: 30000,
  });
  if (!newCommitRes.ok) throw new Error(`Error creando commit (${newCommitRes.status})`);
  const newCommit = JSON.parse(newCommitRes.body) as { sha: string };

  // Update ref
  const updRes = await unifiedFetch(`${API}/repos/${fullName}/git/refs/heads/${encodeURIComponent(targetBranch)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ sha: newCommit.sha, force: false }),
    timeoutMs: 20000,
  });
  if (!updRes.ok) throw new Error(`Error actualizando rama ${targetBranch} (${updRes.status})`);

  return {
    commitSha: newCommit.sha,
    branch: targetBranch,
    url: repo.html_url,
    fileCount: entries.length,
  };
}

export async function enableGitHubPages(
  token: string,
  fullName: string,
  branch = 'main'
): Promise<{ htmlUrl: string; status: string }> {
  const headers = ghHeaders(token);
  const [owner, repoName] = fullName.split('/');

  // First check if already enabled
  const getRes = await unifiedFetch(`${API}/repos/${fullName}/pages`, { headers, timeoutMs: 20000 });
  if (getRes.ok) {
    const data = JSON.parse(getRes.body);
    return {
      htmlUrl: data.html_url || `https://${owner}.github.io/${repoName}/`,
      status: 'already_enabled',
    };
  }

  const res = await unifiedFetch(`${API}/repos/${fullName}/pages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      source: { branch, path: '/' },
    }),
    timeoutMs: 20000,
  });

  if (res.ok) {
    const data = JSON.parse(res.body);
    return {
      htmlUrl: data.html_url || `https://${owner}.github.io/${repoName}/`,
      status: 'enabled',
    };
  }

  throw new Error(`No se pudo activar GitHub Pages (${res.status}): ${res.body.slice(0, 220)}`);
}

export async function readRepoFile(token: string, fullName: string, filePath: string): Promise<string> {
  const cleanPath = filePath.replace(/^\/+/, '');
  const res = await unifiedFetch(
    `${API}/repos/${fullName}/contents/${cleanPath.split('/').map(encodeURIComponent).join('/')}`,
    { headers: ghHeaders(token), timeoutMs: 20000 }
  );
  if (!res.ok) throw new Error(`Archivo ${cleanPath} no encontrado en ${fullName} (${res.status})`);
  const data = JSON.parse(res.body) as { content?: string; encoding?: string };
  if (data.content && data.encoding === 'base64') {
    return fromBase64Utf8(data.content);
  }
  throw new Error('El archivo no es texto legible o es demasiado grande.');
}

export async function listRepoFiles(token: string, fullName: string, branch?: string): Promise<string[]> {
  const headers = ghHeaders(token);
  const b = branch || 'HEAD';
  const res = await unifiedFetch(`${API}/repos/${fullName}/git/trees/${encodeURIComponent(b)}?recursive=1`, {
    headers,
    timeoutMs: 20000,
  });
  if (!res.ok) throw new Error(`Error leyendo archivos de ${fullName} (${res.status})`);
  const data = JSON.parse(res.body) as { tree?: { path: string; type: string }[] };
  return (data.tree || []).filter((t) => t.type === 'blob').map((t) => t.path).slice(0, 200);
}

// --- Encrypted Private Gist Sync helpers ---

const SYNC_GIST_FILENAME = 'yarbiz-ai-sync.enc.json';
const SYNC_GIST_MARKER = 'Yarbiz AI Encrypted Sync';

export async function findSyncGist(token: string): Promise<string | null> {
  const res = await unifiedFetch(`${API}/gists?per_page=50`, { headers: ghHeaders(token), timeoutMs: 20000 });
  if (!res.ok) return null;
  const gists = JSON.parse(res.body) as { id: string; description?: string; files?: Record<string, unknown> }[];
  const found = gists.find(
    (g) => g.description?.includes(SYNC_GIST_MARKER) || Boolean(g.files && g.files[SYNC_GIST_FILENAME])
  );
  return found?.id || null;
}

export async function pushEncryptedSyncGist(
  token: string,
  encryptedContent: string,
  username: string,
  existingGistId?: string
): Promise<string> {
  const headers = ghHeaders(token);
  const payload = {
    description: `${SYNC_GIST_MARKER} — ${username || 'personal'}`,
    public: false,
    files: {
      [SYNC_GIST_FILENAME]: {
        content: encryptedContent,
      },
    },
  };

  if (existingGistId) {
    const upd = await unifiedFetch(`${API}/gists/${existingGistId}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
      timeoutMs: 30000,
    });
    if (upd.ok) return existingGistId;
  }

  const create = await unifiedFetch(`${API}/gists`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    timeoutMs: 30000,
  });
  if (!create.ok) {
    throw new Error(`No se pudo crear el Gist privado de sincronización (${create.status}): ${create.body.slice(0, 220)}`);
  }
  const data = JSON.parse(create.body) as { id: string };
  return data.id;
}

export async function pullEncryptedSyncGist(token: string, gistId: string): Promise<string> {
  const res = await unifiedFetch(`${API}/gists/${gistId}`, {
    headers: ghHeaders(token),
    timeoutMs: 30000,
  });
  if (!res.ok) throw new Error(`Error descargando sync Gist (${res.status}): ${res.body.slice(0, 200)}`);
  const data = JSON.parse(res.body) as { files?: Record<string, { content?: string }> };
  const file = data.files?.[SYNC_GIST_FILENAME];
  if (!file?.content) throw new Error('El Gist de sincronización no contiene datos de Yarbiz AI.');
  return file.content;
}
