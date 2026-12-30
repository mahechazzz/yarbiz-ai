import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FolderGit2,
  Github,
  Globe,
  Loader2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { AppSettings, Project } from '../types';
import {
  createGitHubRepo,
  enableGitHubPages,
  getGitHubUser,
  listGitHubRepos,
  listRepoFiles,
  pushFilesToRepo,
  readRepoFile,
  type GitHubRepoSummary,
} from '../lib/github';
import { openExternalUrl } from '../lib/platform';

interface GitHubModalProps {
  settings: AppSettings;
  project: Project;
  onUpdateSettings: (next: AppSettings) => void;
  onUpdateProject: (next: Project) => void;
  onClose: () => void;
}

export function GitHubModal({
  settings,
  project,
  onUpdateSettings,
  onUpdateProject,
  onClose,
}: GitHubModalProps) {
  const [token, setToken] = useState(settings.github.token);
  const [repoName, setRepoName] = useState(project.githubRepo?.split('/')[1] || project.slug || 'yarbiz-app');
  const [isPrivate, setIsPrivate] = useState(settings.github.defaultRepoVisibility === 'private');
  const [enablePages, setEnablePages] = useState(true);
  const [commitMsg, setCommitMsg] = useState(`Deploy ${project.name} desde Yarbiz AI`);
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const handleConnect = async () => {
    setBusy(true);
    setStatus('Verificando token con GitHub…');
    try {
      const user = await getGitHubUser(token);
      const list = await listGitHubRepos(token, 20);
      setRepos(list);
      onUpdateSettings({
        ...settings,
        github: {
          ...settings.github,
          token: token.trim(),
          username: user.login,
        },
      });
      setStatus(`Conectado como @${user.login} (${list.length} repos visibles).`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAndDeploy = async () => {
    setBusy(true);
    try {
      if (!token.trim()) throw new Error('Ingresa tu token de GitHub primero.');
      const user = await getGitHubUser(token);
      const targetFullName = `${user.login}/${repoName.trim().replace(/[^a-zA-Z0-9._-]/g, '-')}`;

      setStatus(`Verificando/creando repositorio ${targetFullName}…`);
      let branch = project.githubBranch || 'main';
      if (project.githubRepo !== targetFullName) {
        try {
          const created = await createGitHubRepo(token, {
            name: repoName.trim().replace(/[^a-zA-Z0-9._-]/g, '-'),
            description: project.description || 'Creado y publicado con Yarbiz AI',
            isPrivate,
            autoInit: true,
          });
          branch = created.default_branch;
        } catch {
          // Repo might already exist, try pushing directly!
        }
      }

      const filesMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(project.files)) filesMap[k] = v.content;
      if (Object.keys(filesMap).length === 0) {
        throw new Error('Este proyecto no tiene archivos todavía. Genera una app primero.');
      }

      setStatus(`Subiendo ${Object.keys(filesMap).length} archivo(s) a ${targetFullName}…`);
      const pushed = await pushFilesToRepo(token, targetFullName, filesMap, commitMsg, branch);

      let pagesUrl = project.githubPagesUrl;
      if (enablePages && !isPrivate) {
        setStatus('Activando GitHub Pages…');
        try {
          const pages = await enableGitHubPages(token, targetFullName, pushed.branch);
          pagesUrl = pages.htmlUrl;
        } catch (err) {
          setStatus(`Archivos subidos a ${pushed.url} (nota Pages: ${err instanceof Error ? err.message : ''})`);
        }
      }

      onUpdateProject({
        ...project,
        githubRepo: targetFullName,
        githubBranch: pushed.branch,
        githubPagesUrl: pagesUrl,
        updatedAt: Date.now(),
      });
      onUpdateSettings({
        ...settings,
        github: { ...settings.github, token: token.trim(), username: user.login },
      });
      setStatus(`¡Publicado! Repo: ${pushed.url}${pagesUrl ? ` · Pages: ${pagesUrl}` : ''}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleImportRepo = async (fullName: string, defaultBranch: string) => {
    setBusy(true);
    setStatus(`Importando archivos de ${fullName}…`);
    try {
      const files = await listRepoFiles(token, fullName, defaultBranch);
      const webFiles = files
        .filter((f) => /\.(html?|css|js|ts|tsx|jsx|json|md|svg)$/i.test(f) && !f.includes('node_modules'))
        .slice(0, 15);
      const imported: Project['files'] = { ...project.files };
      for (const fp of webFiles) {
        try {
          const content = await readRepoFile(token, fullName, fp);
          imported[fp] = { path: fp, content, updatedAt: Date.now() };
        } catch {}
      }
      onUpdateProject({
        ...project,
        files: imported,
        githubRepo: fullName,
        githubBranch: defaultBranch,
        updatedAt: Date.now(),
      });
      setStatus(`Importados ${webFiles.length} archivo(s) desde ${fullName}.`);
    } catch (err) {
      setStatus(`Error importando: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Github className="h-5 w-5 text-white" />
            <div>
              <h2 className="text-base font-semibold text-white">GitHub Repos & Deploy</h2>
              <p className="text-[11px] text-slate-400">
                Crea repositorios, sube tus apps y activa GitHub Pages en un clic.
              </p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-panel hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {status && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200 break-all">
              {status}
            </div>
          )}

          {/* Token connection */}
          <div className="rounded-xl border border-border bg-canvas p-4 space-y-2.5">
            <label className="block text-xs font-medium text-slate-300">
              GitHub Personal Access Token (permisos <code>repo</code> y <code>gist</code>)
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="ghp_..."
                className="flex-1 rounded-lg border border-border bg-surface px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
              />
              <button
                onClick={handleConnect}
                disabled={busy || !token.trim()}
                className="flex items-center gap-1.5 rounded-lg bg-panel border border-border px-3 py-2 text-xs font-medium text-white hover:border-indigo-500 disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                Conectar
              </button>
            </div>
            {settings.github.username && (
              <div className="text-[11px] text-emerald-300">
                Sesión activa: @{settings.github.username}
              </div>
            )}
          </div>

          {/* Deploy active project */}
          <div className="rounded-xl border border-border bg-canvas p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <UploadCloud className="h-4 w-4 text-cyan-400" />
              Publicar proyecto actual ({Object.keys(project.files).length} archivos)
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="mb-1 block text-slate-400">Nombre del repositorio</span>
                <input
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
              <label className="text-xs">
                <span className="mb-1 block text-slate-400">Mensaje de commit</span>
                <input
                  value={commitMsg}
                  onChange={(e) => setCommitMsg(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="h-4 w-4 accent-indigo-600"
                />
                Repositorio privado
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={enablePages}
                  onChange={(e) => setEnablePages(e.target.checked)}
                  disabled={isPrivate}
                  className="h-4 w-4 accent-indigo-600"
                />
                Activar GitHub Pages (URL pública)
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleCreateAndDeploy}
                disabled={busy || !token.trim() || !repoName.trim()}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-40"
              >
                <Globe className="h-3.5 w-3.5" />
                Subir y publicar
              </button>
              {project.githubRepo && (
                <button
                  onClick={() => openExternalUrl(`https://github.com/${project.githubRepo}`)}
                  className="flex items-center gap-1 rounded-xl border border-border bg-panel px-3 py-2 text-xs text-slate-200 hover:text-white"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Ver repo
                </button>
              )}
              {project.githubPagesUrl && (
                <button
                  onClick={() => openExternalUrl(project.githubPagesUrl!)}
                  className="flex items-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300 hover:bg-emerald-500/20"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Abrir app en vivo
                </button>
              )}
            </div>
          </div>

          {/* Existing repos list */}
          {repos.length > 0 && (
            <div className="rounded-xl border border-border bg-canvas p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <FolderGit2 className="h-4 w-4 text-indigo-400" />
                Importar desde tus repositorios
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {repos.map((r) => (
                  <div
                    key={r.full_name}
                    className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-mono text-slate-100">{r.full_name}</div>
                      <div className="text-[10px] text-slate-500">{r.private ? 'Privado' : 'Público'} · {r.default_branch}</div>
                    </div>
                    <button
                      onClick={() => handleImportRepo(r.full_name, r.default_branch)}
                      disabled={busy}
                      className="ml-2 shrink-0 rounded-lg bg-panel border border-border px-2.5 py-1 text-[11px] text-cyan-300 hover:border-cyan-500"
                    >
                      Importar
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
