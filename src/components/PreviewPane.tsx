import { useEffect, useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Github,
  Monitor,
  RefreshCw,
  Smartphone,
  Tablet,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { PreviewConsoleEntry, Project } from '../types';
import { buildPreviewHtml } from '../lib/preview';
import { createZipBlob } from '../lib/zip';
import { downloadBlob, openExternalUrl } from '../lib/platform';

interface PreviewPaneProps {
  project: Project;
  refreshKey: number;
  consoleEntries: PreviewConsoleEntry[];
  onClearConsole: () => void;
  onAddConsoleEntry: (entry: PreviewConsoleEntry) => void;
  onOpenGitHub: () => void;
  onFixErrors: () => void;
}

export function PreviewPane({
  project,
  refreshKey,
  consoleEntries,
  onClearConsole,
  onAddConsoleEntry,
  onOpenGitHub,
  onFixErrors,
}: PreviewPaneProps) {
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [showConsole, setShowConsole] = useState(false);
  const [manualTick, setManualTick] = useState(0);

  const srcDoc = useMemo(
    () => buildPreviewHtml(project.files),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [project.files, refreshKey, manualTick]
  );

  useEffect(() => {
    const handler = (ev: MessageEvent) => {
      if (ev.data && ev.data.__yarbizConsole) {
        onAddConsoleEntry({
          level: ev.data.level || 'log',
          message: String(ev.data.message || ''),
          timestamp: Date.now(),
        });
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [onAddConsoleEntry]);

  const errorCount = consoleEntries.filter((e) => e.level === 'error').length;

  const handleDownloadZip = () => {
    const map: Record<string, string> = {};
    for (const [k, v] of Object.entries(project.files)) map[k] = v.content;
    if (Object.keys(map).length === 0) return;
    downloadBlob(createZipBlob(map), `${project.slug || 'yarbiz-app'}.zip`);
  };

  const handleOpenInTab = () => {
    const blob = new Blob([srcDoc], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const frameWidth =
    viewport === 'mobile' ? 'max-w-[390px]' : viewport === 'tablet' ? 'max-w-[768px]' : 'w-full';

  return (
    <div className="flex h-full flex-col bg-[#080b12]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-3 py-2">
        <div className="flex items-center gap-1 rounded-lg bg-canvas p-0.5 border border-border">
          <button
            onClick={() => setViewport('desktop')}
            className={`rounded-md p-1.5 ${viewport === 'desktop' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
            title="Escritorio"
          >
            <Monitor className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setViewport('tablet')}
            className={`rounded-md p-1.5 ${viewport === 'tablet' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
            title="Tablet"
          >
            <Tablet className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setViewport('mobile')}
            className={`rounded-md p-1.5 ${viewport === 'mobile' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'}`}
            title="Celular"
          >
            <Smartphone className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {project.githubPagesUrl && (
            <button
              onClick={() => openExternalUrl(project.githubPagesUrl!)}
              className="hidden sm:flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
              title="Abrir GitHub Pages en vivo"
            >
              <ExternalLink className="h-3 w-3" /> En vivo
            </button>
          )}
          <button
            onClick={() => setManualTick((t) => t + 1)}
            className="rounded-lg border border-border bg-panel p-1.5 text-slate-300 hover:text-white"
            title="Recargar vista previa"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleOpenInTab}
            className="rounded-lg border border-border bg-panel p-1.5 text-slate-300 hover:text-white"
            title="Abrir HTML en nueva ventana"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleDownloadZip}
            disabled={Object.keys(project.files).length === 0}
            className="rounded-lg border border-border bg-panel p-1.5 text-slate-300 hover:text-white disabled:opacity-40"
            title="Descargar proyecto (.zip)"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onOpenGitHub}
            className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-500"
            title="Subir a GitHub y publicar Pages"
          >
            <Github className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Publicar</span>
          </button>
        </div>
      </div>

      {/* Sandboxed iframe */}
      <div className="flex flex-1 items-stretch justify-center overflow-auto p-2 sm:p-3">
        <div
          className={`flex h-full ${frameWidth} flex-col overflow-hidden rounded-xl border border-border bg-white shadow-2xl transition-all duration-200`}
        >
          <iframe
            key={`${project.id}-${refreshKey}-${manualTick}`}
            title="Yarbiz Live Preview"
            sandbox="allow-scripts allow-forms allow-modals allow-popups allow-downloads"
            srcDoc={srcDoc}
            className="h-full w-full border-0 bg-white"
          />
        </div>
      </div>

      {/* Console toggle + panel */}
      <div className="border-t border-border bg-surface">
        <div className="flex items-center justify-between px-3 py-1.5 text-[11px]">
          <button
            onClick={() => setShowConsole((v) => !v)}
            className="flex items-center gap-1.5 text-slate-300 hover:text-white"
          >
            <Terminal className="h-3.5 w-3.5 text-cyan-400" />
            Consola ({consoleEntries.length})
            {errorCount > 0 && (
              <span className="rounded bg-red-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-red-300">
                {errorCount} err
              </span>
            )}
          </button>
          <div className="flex items-center gap-2">
            {errorCount > 0 && (
              <button
                onClick={onFixErrors}
                className="flex items-center gap-1 text-amber-300 hover:text-amber-200"
              >
                <Wrench className="h-3 w-3" /> Arreglar con IA
              </button>
            )}
            <button
              onClick={onClearConsole}
              className="text-slate-500 hover:text-slate-300"
              title="Limpiar consola"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {showConsole && (
          <div className="max-h-36 overflow-y-auto border-t border-border bg-[#070a10] p-2 font-mono text-[11px] space-y-1">
            {consoleEntries.length === 0 ? (
              <div className="text-slate-500">Sin logs todavía.</div>
            ) : (
              consoleEntries.map((e, idx) => (
                <div
                  key={`${e.timestamp}-${idx}`}
                  className={
                    e.level === 'error'
                      ? 'text-red-300'
                      : e.level === 'warn'
                      ? 'text-amber-300'
                      : 'text-slate-300'
                  }
                >
                  <span className="mr-2 text-slate-600">[{e.level}]</span>
                  {e.message}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
