import { useEffect, useState } from 'react';
import {
  Copy,
  Download,
  FileCode2,
  FilePlus,
  FolderOpen,
  Save,
  Trash2,
} from 'lucide-react';
import type { Project } from '../types';
import { copyToClipboard, downloadBlob, isElectron } from '../lib/platform';

interface CodeEditorProps {
  project: Project;
  onUpdateFile: (path: string, content: string) => void;
  onDeleteFile: (path: string) => void;
  onRunPreview: () => void;
}

export function CodeEditor({ project, onUpdateFile, onDeleteFile, onRunPreview }: CodeEditorProps) {
  const filePaths = Object.keys(project.files).sort();
  const [selected, setSelected] = useState<string>(filePaths[0] || '');
  const [draft, setDraft] = useState<string>('');
  const [dirty, setDirty] = useState(false);
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');

  useEffect(() => {
    if (!selected || !project.files[selected]) {
      setSelected(filePaths[0] || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, filePaths.join('|')]);

  useEffect(() => {
    if (selected && project.files[selected]) {
      setDraft(project.files[selected].content);
      setDirty(false);
    } else {
      setDraft('');
      setDirty(false);
    }
  }, [selected, project.files]);

  const handleSave = () => {
    if (!selected) return;
    onUpdateFile(selected, draft);
    setDirty(false);
    onRunPreview();
  };

  const handleCreateFileSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const clean = newFileName.trim().replace(/^\/+/, '').replace(/\\/g, '/');
    if (!clean) {
      setCreatingFile(false);
      return;
    }
    onUpdateFile(clean, '');
    setSelected(clean);
    setNewFileName('');
    setCreatingFile(false);
  };

  const handleDownloadCurrent = () => {
    if (!selected) return;
    const blob = new Blob([draft], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, selected.split('/').pop() || 'archivo.txt');
  };

  const handleOpenFolder = () => {
    if (isElectron() && window.yarbizDesktop?.openWorkspace) {
      window.yarbizDesktop.openWorkspace(project.localPath || project.slug);
    }
  };

  return (
    <div className="flex h-full flex-col sm:flex-row bg-canvas">
      {/* File explorer */}
      <div className="w-full sm:w-52 shrink-0 border-b sm:border-b-0 sm:border-r border-border bg-surface flex flex-col max-h-44 sm:max-h-none">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Archivos ({filePaths.length})
          </span>
          <div className="flex items-center gap-1">
            {isElectron() && (
              <button
                onClick={handleOpenFolder}
                className="rounded p-1 text-slate-400 hover:bg-panel hover:text-white"
                title="Abrir carpeta en PC"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              onClick={() => {
                setCreatingFile((v) => !v);
                setNewFileName('');
              }}
              className="rounded p-1 text-slate-400 hover:bg-panel hover:text-cyan-300"
              title="Nuevo archivo"
            >
              <FilePlus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        {creatingFile && (
          <form onSubmit={handleCreateFileSubmit} className="border-b border-border p-1.5">
            <input
              autoFocus
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setCreatingFile(false);
                  setNewFileName('');
                }
              }}
              placeholder="styles.css o js/app.js"
              className="w-full rounded-md border border-indigo-500/70 bg-canvas px-2 py-1 font-mono text-[11px] text-white placeholder:text-slate-500 focus:outline-none"
            />
          </form>
        )}
        <div className="flex-1 overflow-y-auto p-1.5 space-y-0.5">
          {filePaths.length === 0 ? (
            <div className="p-3 text-[11px] text-slate-500">
              Pide al agente que genere una app o crea un archivo manualmente.
            </div>
          ) : (
            filePaths.map((p) => (
              <div
                key={p}
                className={`group flex items-center rounded-lg px-2 py-1.5 text-xs ${
                  selected === p
                    ? 'bg-indigo-500/15 text-indigo-200'
                    : 'text-slate-300 hover:bg-panel'
                }`}
              >
                <button
                  onClick={() => setSelected(p)}
                  className="flex flex-1 items-center gap-1.5 truncate text-left font-mono text-[11px]"
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                  <span className="truncate">{p}</span>
                </button>
                <button
                  onClick={() => onDeleteFile(p)}
                  className="ml-1 hidden rounded p-0.5 text-slate-500 hover:text-red-400 group-hover:block"
                  title="Eliminar"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Editor pane */}
      <div className="flex flex-1 flex-col min-w-0">
        {selected ? (
          <>
            <div className="flex items-center justify-between gap-2 border-b border-border bg-panel/60 px-3 py-1.5">
              <div className="flex items-center gap-2 truncate font-mono text-xs text-slate-200">
                <span className="truncate">{selected}</span>
                {dirty && <span className="h-2 w-2 rounded-full bg-amber-400" title="Sin guardar" />}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => copyToClipboard(draft)}
                  className="rounded p-1 text-slate-400 hover:bg-panel hover:text-white"
                  title="Copiar código"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={handleDownloadCurrent}
                  className="rounded p-1 text-slate-400 hover:bg-panel hover:text-white"
                  title="Descargar archivo"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={handleSave}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium ${
                    dirty
                      ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                      : 'bg-panel text-slate-300 hover:text-white'
                  }`}
                >
                  <Save className="h-3 w-3" /> Guardar
                </button>
              </div>
            </div>
            <textarea
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                setDirty(true);
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                  e.preventDefault();
                  handleSave();
                }
              }}
              spellCheck={false}
              className="flex-1 w-full resize-none bg-[#070a10] p-3 font-mono text-xs leading-relaxed text-slate-200 focus:outline-none"
            />
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-xs text-slate-500">
            Selecciona o crea un archivo para ver y editar su código.
          </div>
        )}
      </div>
    </div>
  );
}
