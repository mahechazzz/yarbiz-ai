import { useEffect, useState } from 'react';
import {
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  Loader2,
  QrCode,
  ShieldCheck,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { AppSettings, Conversation, Project, SyncPayload } from '../types';
import {
  buildSyncPayload,
  decodePairingCode,
  encodePairingCode,
  mergeConversations,
  mergeProjects,
  syncPullFromCloud,
  syncPushToCloud,
} from '../lib/sync';
import { copyToClipboard, downloadBlob } from '../lib/platform';

interface SyncModalProps {
  settings: AppSettings;
  conversations: Conversation[];
  projects: Project[];
  onApplySettings: (next: AppSettings) => void;
  onApplySyncedData: (conversations: Conversation[], projects: Project[], payload?: SyncPayload) => void;
  onClose: () => void;
}

export function SyncModal({
  settings,
  conversations,
  projects,
  onApplySettings,
  onApplySyncedData,
  onClose,
}: SyncModalProps) {
  const [username, setUsername] = useState(settings.account.username || settings.github.username || '');
  const [passphrase, setPassphrase] = useState(settings.account.passphrase || '');
  const [includeKeys, setIncludeKeys] = useState(settings.account.includeApiKeysInSync);
  const [pairInput, setPairInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [pairCode, setPairCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const buildCurrentSettings = (): AppSettings => ({
    ...settings,
    account: {
      ...settings.account,
      username: username.trim(),
      passphrase,
      includeApiKeysInSync: includeKeys,
    },
  });

  useEffect(() => {
    if (settings.github.token && settings.github.syncGistId && passphrase.length >= 4) {
      const apiKeys: Record<string, string> = {};
      if (includeKeys) {
        for (const p of settings.providers) {
          if (p.apiKey.trim()) apiKeys[p.id] = p.apiKey.trim();
        }
      }
      const code = encodePairingCode({
        v: 1,
        u: username || settings.github.username || 'yarbiz',
        g: settings.github.syncGistId,
        t: settings.github.token,
        p: passphrase,
        k: includeKeys ? apiKeys : undefined,
      });
      setPairCode(code);
      QRCode.toDataURL(code, { width: 220, margin: 1, color: { dark: '#0a0d14', light: '#ffffff' } })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(''));
    } else {
      setPairCode('');
      setQrDataUrl('');
    }
  }, [settings.github.token, settings.github.syncGistId, settings.github.username, settings.providers, username, passphrase, includeKeys]);

  const handlePush = async () => {
    setBusy(true);
    setStatus('Cifrando con AES-256 y subiendo a tu GitHub Gist privado…');
    try {
      const nextSettings = buildCurrentSettings();
      const res = await syncPushToCloud(nextSettings, conversations, projects);
      onApplySettings({
        ...nextSettings,
        github: { ...nextSettings.github, syncGistId: res.gistId },
        account: { ...nextSettings.account, lastSyncAt: res.syncedAt },
      });
      setStatus(`Sincronizado en la nube (${new Date(res.syncedAt).toLocaleTimeString('es-ES')}). Ya puedes emparejar tu celular.`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async () => {
    setBusy(true);
    setStatus('Descargando y descifrando historial desde GitHub…');
    try {
      const nextSettings = buildCurrentSettings();
      const { payload, gistId } = await syncPullFromCloud(nextSettings);
      const mergedConv = mergeConversations(conversations, payload.conversations || []);
      const mergedProj = mergeProjects(projects, payload.projects || []);
      const updatedProviders = nextSettings.providers.map((p) => ({
        ...p,
        apiKey: payload.apiKeys?.[p.id] || p.apiKey,
      }));
      onApplySettings({
        ...nextSettings,
        providers: updatedProviders,
        github: {
          ...nextSettings.github,
          syncGistId: gistId,
          token: payload.githubToken || nextSettings.github.token,
          username: payload.githubUsername || nextSettings.github.username,
        },
        account: { ...nextSettings.account, lastSyncAt: Date.now() },
      });
      onApplySyncedData(mergedConv, mergedProj, payload);
      setStatus(`Sincronizado: ${mergedConv.length} chats y ${mergedProj.length} proyectos fusionados.`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handlePairImport = async () => {
    setBusy(true);
    setStatus('Emparejando dispositivo…');
    try {
      const bundle = decodePairingCode(pairInput);
      const nextSettings: AppSettings = {
        ...settings,
        providers: settings.providers.map((p) => ({
          ...p,
          apiKey: bundle.k?.[p.id] || p.apiKey,
        })),
        github: {
          ...settings.github,
          token: bundle.t,
          syncGistId: bundle.g,
        },
        account: {
          ...settings.account,
          username: bundle.u,
          passphrase: bundle.p,
        },
      };
      setUsername(bundle.u);
      setPassphrase(bundle.p);
      const { payload } = await syncPullFromCloud(nextSettings);
      const mergedConv = mergeConversations(conversations, payload.conversations || []);
      const mergedProj = mergeProjects(projects, payload.projects || []);
      onApplySettings({
        ...nextSettings,
        account: { ...nextSettings.account, lastSyncAt: Date.now() },
      });
      onApplySyncedData(mergedConv, mergedProj, payload);
      setPairInput('');
      setStatus('¡Dispositivo emparejado! Historial, proyectos y configuración sincronizados.');
    } catch (err) {
      setStatus(`Error emparejando: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleExportLocal = () => {
    const payload = buildSyncPayload(buildCurrentSettings(), conversations, projects);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    downloadBlob(blob, `yarbiz-backup-${new Date().toISOString().slice(0, 10)}.json`);
    setStatus('Respaldo local JSON descargado.');
  };

  const handleImportLocal = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const payload = JSON.parse(String(reader.result)) as SyncPayload;
        const mergedConv = mergeConversations(conversations, payload.conversations || []);
        const mergedProj = mergeProjects(projects, payload.projects || []);
        onApplySyncedData(mergedConv, mergedProj, payload);
        setStatus(`Backup importado: ${mergedConv.length} chats, ${mergedProj.length} proyectos.`);
      } catch {
        setStatus('Archivo JSON inválido.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-cyan-400" />
            <div>
              <h2 className="text-base font-semibold text-white">Cuenta & Emparejamiento PC ↔ Celular</h2>
              <p className="text-[11px] text-slate-400">
                Sincronización privada cifrada de extremo a extremo (AES-256) usando tu cuenta de GitHub.
              </p>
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

          {/* Account credentials */}
          <div className="rounded-xl border border-border bg-canvas p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Datos de tu cuenta de sincronización
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-xs">
                <span className="mb-1 block text-slate-400">Nombre de cuenta</span>
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej: mahechazzz"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
              <label className="text-xs">
                <span className="mb-1 block text-slate-400">Frase secreta de cifrado (AES-256)</span>
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Mínimo 4 caracteres"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={includeKeys}
                onChange={(e) => setIncludeKeys(e.target.checked)}
                className="h-4 w-4 accent-indigo-600"
              />
              Incluir API keys cifradas al sincronizar / emparejar celular
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handlePush}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
                Subir a la nube
              </button>
              <button
                onClick={handlePull}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-xl border border-border bg-panel px-4 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500 disabled:opacity-40"
              >
                <CloudDownload className="h-3.5 w-3.5 text-cyan-400" />
                Descargar y fusionar
              </button>
            </div>
          </div>

          {/* QR Code Pairing */}
          <div className="rounded-xl border border-border bg-canvas p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <QrCode className="h-4 w-4 text-indigo-400" />
              Emparejar PC ↔ Celular
            </div>

            {qrDataUrl ? (
              <div className="flex flex-col items-center gap-3 sm:flex-row">
                <div className="rounded-xl bg-white p-2 shadow-lg shrink-0">
                  <img src={qrDataUrl} alt="QR Emparejar Yarbiz AI" className="h-40 w-40" />
                </div>
                <div className="space-y-2 text-xs text-slate-300">
                  <p>
                    1. Abre <b>Yarbiz AI</b> en tu celular (o PC).<br />
                    2. Ve a <b>Cuenta y Emparejar QR</b>.<br />
                    3. Pega este código de emparejamiento para sincronizar tu historial, proyectos y ajustes.
                  </p>
                  <button
                    onClick={() => {
                      copyToClipboard(pairCode);
                      setStatus('Código de emparejamiento copiado al portapapeles.');
                    }}
                    className="flex items-center gap-1.5 rounded-lg bg-panel px-3 py-1.5 text-xs font-medium text-cyan-300 border border-border hover:border-cyan-500"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copiar código YARBIZ1
                  </button>
                  <p className="text-[10px] text-amber-300/90">
                    Por seguridad, no compartas este QR/código con otras personas (contiene acceso a tu sync privado).
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Conecta tu token de GitHub, define una frase secreta y pulsa <b>Subir a la nube</b> para generar tu QR y código de emparejamiento.
              </p>
            )}

            <div className="border-t border-border pt-3 space-y-2">
              <span className="block text-[11px] font-medium text-slate-400">
                ¿Tienes un código de tu otro dispositivo? Pégalo aquí:
              </span>
              <div className="flex gap-2">
                <input
                  value={pairInput}
                  onChange={(e) => setPairInput(e.target.value)}
                  placeholder="YARBIZ1:..."
                  className="flex-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-cyan-500"
                />
                <button
                  onClick={handlePairImport}
                  disabled={busy || !pairInput.trim()}
                  className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:opacity-40"
                >
                  Vincular
                </button>
              </div>
            </div>
          </div>

          {/* Local Backup */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-canvas p-3">
            <span className="text-xs text-slate-300">Respaldo manual offline (.json)</span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleExportLocal}
                className="flex items-center gap-1 rounded-lg border border-border bg-panel px-3 py-1.5 text-xs text-slate-200 hover:border-indigo-500"
              >
                <Download className="h-3.5 w-3.5" /> Exportar
              </button>
              <label className="flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-panel px-3 py-1.5 text-xs text-slate-200 hover:border-indigo-500">
                <Upload className="h-3.5 w-3.5" /> Importar
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={(e) => handleImportLocal(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
