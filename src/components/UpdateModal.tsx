import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AppSettings, Conversation, Project } from '../types';
import { checkForUpdates, getAppVersion, type UpdateCheckResult } from '../lib/updater';
import { buildSyncPayload, syncPushToCloud } from '../lib/sync';
import { downloadBlob, isElectron, openExternalUrl } from '../lib/platform';

interface UpdateModalProps {
  settings: AppSettings;
  conversations: Conversation[];
  projects: Project[];
  userDataDir?: string;
  initialResult?: UpdateCheckResult | null;
  onUpdateResult: (res: UpdateCheckResult) => void;
  onClose: () => void;
}

export function UpdateModal({
  settings,
  conversations,
  projects,
  userDataDir,
  initialResult,
  onUpdateResult,
  onClose,
}: UpdateModalProps) {
  const currentVersion = getAppVersion();
  const [result, setResult] = useState<UpdateCheckResult | null>(initialResult || null);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('');
  const [backingUp, setBackingUp] = useState(false);

  const runCheck = async () => {
    setChecking(true);
    setStatus('Buscando nueva versión en GitHub Releases…');
    try {
      const res = await checkForUpdates();
      setResult(res);
      onUpdateResult(res);
      setStatus(
        res.hasUpdate
          ? `¡Nueva versión disponible: v${res.latestVersion}!`
          : `Ya tienes la última versión (v${currentVersion}).`
      );
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    if (!result) runCheck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isElectron() || !window.yarbizDesktop?.onUpdateProgress) return;
    return window.yarbizDesktop.onUpdateProgress((p) => {
      setProgress(p.percent || 0);
    });
  }, []);

  const handleLocalBackup = () => {
    const payload = buildSyncPayload(settings, conversations, projects);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `yarbiz-backup-v${currentVersion}-${new Date().toISOString().slice(0, 10)}.json`);
    setStatus('Respaldo local JSON guardado en Descargas.');
  };

  const handleCloudBackup = async () => {
    setBackingUp(true);
    setStatus('Subiendo respaldo cifrado AES-256 a tu GitHub…');
    try {
      await syncPushToCloud(settings, conversations, projects);
      setStatus('Respaldo cifrado guardado en tu cuenta de GitHub.');
    } catch (err) {
      setStatus(`Error en respaldo: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBackingUp(false);
    }
  };

  const handleDesktopUpdate = async (assetUrl: string, filename: string) => {
    if (!isElectron() || !window.yarbizDesktop?.downloadAndInstallUpdate) {
      openExternalUrl(assetUrl);
      return;
    }
    setDownloading(true);
    setProgress(0);
    setStatus(`Descargando ${filename}… (tus datos en %APPDATA% no se borran)`);
    const res = await window.yarbizDesktop.downloadAndInstallUpdate(assetUrl, filename);
    if (!res.ok) {
      setStatus(`Error: ${res.error}`);
      setDownloading(false);
    } else {
      setStatus('Instalador abierto. La app se cerrará para actualizar sin perder tus datos.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <RefreshCw className={`h-5 w-5 text-cyan-400 ${checking ? 'animate-spin' : ''}`} />
            <div>
              <h2 className="text-base font-semibold text-white">Actualizaciones seguras</h2>
              <p className="text-[11px] text-slate-400">Versión instalada: v{currentVersion}</p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-panel hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {status && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200">
              {status}
            </div>
          )}

          {/* Data safety box */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Tus datos se conservan al actualizar
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              En <b>Windows PC</b> tus chats, proyectos, API keys (DPAPI) y carpeta elegida viven aparte del programa:
              {userDataDir && (
                <span className="mt-1 block truncate rounded bg-canvas px-2 py-1 font-mono text-[10px] text-cyan-300" title={userDataDir}>
                  {userDataDir}
                </span>
              )}
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Para máxima seguridad (especialmente en <b>Android</b>), haz un respaldo en 1 clic antes de actualizar:
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleLocalBackup}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-emerald-500"
              >
                <Download className="h-3.5 w-3.5 text-emerald-400" />
                Respaldo local (.json)
              </button>
              <button
                onClick={handleCloudBackup}
                disabled={backingUp || !settings.github.token}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-cyan-500 disabled:opacity-40"
              >
                {backingUp ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5 text-cyan-400" />}
                Respaldo en GitHub
              </button>
            </div>
          </div>

          {/* Version status & download buttons */}
          <div className="rounded-xl border border-border bg-canvas p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs">
                <div className="text-slate-400">Última versión en GitHub</div>
                <div className="mt-0.5 text-base font-bold text-white">
                  {result ? `v${result.latestVersion}` : '—'}
                </div>
              </div>
              <button
                onClick={runCheck}
                disabled={checking || downloading}
                className="flex items-center gap-1.5 rounded-lg border border-border bg-panel px-3 py-1.5 text-xs text-slate-200 hover:border-indigo-500 disabled:opacity-40"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                Buscar
              </button>
            </div>

            {result && !result.hasUpdate && (
              <div className="flex items-center gap-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                Estás al día.
              </div>
            )}

            {downloading && (
              <div className="space-y-1.5">
                <div className="h-2 w-full overflow-hidden rounded-full bg-panel">
                  <div
                    className="h-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-150"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="text-right font-mono text-[10px] text-cyan-300">{progress}%</div>
              </div>
            )}

            {result && (result.setupExe || result.portableExe || result.androidApk) && (
              <div className="space-y-2 pt-1">
                {isElectron() ? (
                  <>
                    {result.setupExe && (
                      <button
                        onClick={() => handleDesktopUpdate(result.setupExe!.downloadUrl, result.setupExe!.name)}
                        disabled={downloading}
                        className="flex w-full items-center justify-between rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                      >
                        <span className="flex items-center gap-2">
                          <Download className="h-4 w-4" />
                          Actualizar ahora (Instalador v{result.setupExe.version})
                        </span>
                        <span className="font-mono text-[10px] opacity-80">
                          {(result.setupExe.size / 1024 / 1024).toFixed(1)} MB
                        </span>
                      </button>
                    )}
                    {result.portableExe && (
                      <button
                        onClick={() => openExternalUrl(result.portableExe!.downloadUrl)}
                        className="flex w-full items-center justify-between rounded-xl border border-border bg-panel px-3.5 py-2 text-xs text-slate-200 hover:border-cyan-500"
                      >
                        <span>Descargar Portable v{result.portableExe.version} (.exe)</span>
                        <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
                      </button>
                    )}
                  </>
                ) : (
                  result.androidApk && (
                    <button
                      onClick={() => openExternalUrl(result.androidApk!.downloadUrl)}
                      className="flex w-full items-center justify-between rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500"
                    >
                      <span className="flex items-center gap-2">
                        <Download className="h-4 w-4" />
                        Descargar Android APK v{result.androidApk.version}
                      </span>
                      <span className="font-mono text-[10px] opacity-80">
                        {(result.androidApk.size / 1024 / 1024).toFixed(1)} MB
                      </span>
                    </button>
                  )
                )}
              </div>
            )}

            {result?.releaseUrl && (
              <button
                onClick={() => openExternalUrl(result.releaseUrl)}
                className="flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                Ver página de Releases en GitHub
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
