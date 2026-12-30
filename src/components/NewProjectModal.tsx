import { useState } from 'react';
import { FolderOpen, FolderPlus, LayoutTemplate, Plus, Sparkles, X } from 'lucide-react';
import { isElectron } from '../lib/platform';

export type ProjectTemplate = 'empty' | 'web' | 'dashboard';

interface NewProjectModalProps {
  workspaceDir: string;
  onChangeWorkspace: () => Promise<void>;
  onOpenExistingFolder: () => Promise<void>;
  onCreate: (data: { name: string; description: string; template: ProjectTemplate }) => void;
  onClose: () => void;
}

export function NewProjectModal({
  workspaceDir,
  onChangeWorkspace,
  onOpenExistingFolder,
  onCreate,
  onClose,
}: NewProjectModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [template, setTemplate] = useState<ProjectTemplate>('web');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) {
      setError('Escribe un nombre para el proyecto.');
      return;
    }
    onCreate({ name: clean, description: description.trim(), template });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <FolderPlus className="h-5 w-5 text-cyan-400" />
            <h2 className="text-base font-semibold text-white">Nuevo proyecto</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-panel hover:text-white"
            title="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-4">
          {isElectron() && (
            <div className="space-y-2 rounded-xl border border-border bg-canvas p-3">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                Carpeta en tu PC
              </div>
              <div className="truncate font-mono text-[11px] text-cyan-300" title={workspaceDir}>
                {workspaceDir || 'Documentos/YarbizProjects'}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onChangeWorkspace}
                  className="flex items-center gap-1.5 rounded-lg border border-border bg-panel px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-indigo-500"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-indigo-400" />
                  Cambiar carpeta base
                </button>
                <button
                  type="button"
                  onClick={onOpenExistingFolder}
                  className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Abrir carpeta existente
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Nombre del proyecto
            </label>
            <input
              autoFocus
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="Ej: Mi Tienda Online"
              className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            {error && <p className="mt-1 text-[11px] text-red-400">{error}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Descripción <span className="text-slate-500">(opcional)</span>
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej: App web responsive con modo oscuro"
              className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <span className="mb-1.5 block text-xs font-medium text-slate-300">Plantilla inicial</span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'web' as const, label: 'Web HTML', icon: LayoutTemplate },
                { id: 'dashboard' as const, label: 'Dashboard', icon: Sparkles },
                { id: 'empty' as const, label: 'Vacío', icon: Plus },
              ].map((t) => {
                const Icon = t.icon;
                const active = template === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTemplate(t.id)}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-[11px] font-medium transition ${
                      active
                        ? 'border-indigo-500 bg-indigo-500/15 text-indigo-200'
                        : 'border-border bg-canvas text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-slate-300 hover:bg-panel"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Crear proyecto
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
