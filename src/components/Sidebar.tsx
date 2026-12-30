import {
  ArrowDownCircle,
  Cloud,
  FolderOpen,
  FolderPlus,
  Github,
  MessageSquarePlus,
  Plus,
  Settings,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { Conversation, Project } from '../types';
import { getPlatformLabel, isElectron } from '../lib/platform';

interface SidebarProps {
  conversations: Conversation[];
  projects: Project[];
  activeConversationId: string;
  activeProjectId: string;
  workspaceDir: string;
  appVersion: string;
  hasUpdate: boolean;
  githubUsername?: string;
  lastSyncAt?: number;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onDeleteConversation: (id: string) => void;
  onSelectProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onNewProject: () => void;
  onPickWorkspace: () => void;
  onOpenExistingFolder: () => void;
  onOpenUpdates: () => void;
  onOpenSettings: () => void;
  onOpenSync: () => void;
  onOpenGitHub: () => void;
}

export function Sidebar({
  conversations,
  projects,
  activeConversationId,
  activeProjectId,
  workspaceDir,
  appVersion,
  hasUpdate,
  githubUsername,
  lastSyncAt,
  isOpenMobile,
  onCloseMobile,
  onSelectConversation,
  onNewConversation,
  onDeleteConversation,
  onSelectProject,
  onDeleteProject,
  onNewProject,
  onPickWorkspace,
  onOpenExistingFolder,
  onOpenUpdates,
  onOpenSettings,
  onOpenSync,
  onOpenGitHub,
}: SidebarProps) {
  const platform = getPlatformLabel();

  const shortWorkspace = workspaceDir
    ? workspaceDir.split(/[/\\]/).slice(-2).join('/')
    : 'Elegir carpeta…';

  const content = (
    <div className="flex h-full w-72 flex-col border-r border-border bg-surface text-slate-200">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-border px-4 py-3.5 safe-top">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-400 text-sm font-black text-white shadow-lg shadow-indigo-500/20">
            Y
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">Yarbiz AI</div>
            <div className="text-[11px] text-slate-400">{platform} · Multi-IA</div>
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-panel hover:text-white lg:hidden"
          title="Cerrar menú"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary actions */}
      <div className="p-3 space-y-2">
        <button
          onClick={() => {
            onNewConversation();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-500 active:scale-[0.99]"
        >
          <MessageSquarePlus className="h-4 w-4" />
          Nuevo chat
        </button>

        {isElectron() && (
          <div className="rounded-xl border border-border bg-canvas p-2 space-y-1.5">
            <button
              onClick={onPickWorkspace}
              className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left text-[11px] text-cyan-300 hover:bg-panel"
              title={workspaceDir || 'Seleccionar carpeta donde se guardan tus proyectos'}
            >
              <FolderOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-mono">{shortWorkspace}</span>
            </button>
            <div className="flex gap-1">
              <button
                onClick={onPickWorkspace}
                className="flex-1 rounded-md border border-border bg-panel px-2 py-1 text-[10px] font-medium text-slate-300 hover:border-indigo-500 hover:text-white"
              >
                Cambiar carpeta
              </button>
              <button
                onClick={onOpenExistingFolder}
                className="flex-1 rounded-md border border-cyan-500/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-medium text-cyan-200 hover:bg-cyan-500/20"
              >
                Abrir existente
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Projects */}
      <div className="px-3 pb-2">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Proyectos ({projects.length})
          </span>
          <button
            onClick={() => {
              onNewProject();
              onCloseMobile();
            }}
            className="flex items-center gap-1 rounded-md bg-panel px-1.5 py-0.5 text-[10px] font-medium text-cyan-300 hover:bg-indigo-600 hover:text-white"
            title="Crear nuevo proyecto"
          >
            <FolderPlus className="h-3 w-3" /> Nuevo
          </button>
        </div>
        <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
          {projects.map((p) => {
            const active = p.id === activeProjectId;
            const fileCount = Object.keys(p.files).length;
            return (
              <div
                key={p.id}
                className={`group flex items-center rounded-lg px-2 py-1.5 text-xs transition ${
                  active
                    ? 'bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-500/40'
                    : 'text-slate-300 hover:bg-panel'
                }`}
              >
                <button
                  onClick={() => {
                    onSelectProject(p.id);
                    onCloseMobile();
                  }}
                  className="flex min-w-0 flex-1 flex-col text-left"
                >
                  <span className="truncate font-medium">{p.name}</span>
                  {p.localPath && (
                    <span className="truncate font-mono text-[9px] text-slate-500">
                      {p.localPath}
                    </span>
                  )}
                </button>
                <span className="ml-1.5 shrink-0 rounded bg-canvas/70 px-1.5 py-0.5 text-[10px] text-slate-400">
                  {fileCount}
                </span>
                {projects.length > 1 && (
                  <button
                    onClick={() => onDeleteProject(p.id)}
                    className="ml-1 hidden rounded p-0.5 text-slate-500 hover:bg-red-500/15 hover:text-red-400 group-hover:block"
                    title="Quitar proyecto de la lista"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Conversations */}
      <div className="flex-1 overflow-y-auto px-3 py-2">
        <div className="mb-1.5 flex items-center justify-between px-1">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Historial
          </span>
          <button
            onClick={onNewConversation}
            className="rounded p-0.5 text-slate-400 hover:bg-panel hover:text-white"
            title="Nuevo chat"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="space-y-1">
          {conversations.map((c) => {
            const active = c.id === activeConversationId;
            return (
              <div
                key={c.id}
                className={`group flex items-center rounded-lg px-2.5 py-2 text-xs transition ${
                  active
                    ? 'bg-panel text-white ring-1 ring-border'
                    : 'text-slate-400 hover:bg-panel/60 hover:text-slate-200'
                }`}
              >
                <button
                  onClick={() => {
                    onSelectConversation(c.id);
                    onCloseMobile();
                  }}
                  className="flex-1 truncate text-left"
                >
                  {c.title || 'Nuevo chat'}
                </button>
                {conversations.length > 1 && (
                  <button
                    onClick={() => onDeleteConversation(c.id)}
                    className="ml-1 hidden rounded p-1 text-slate-500 hover:bg-red-500/15 hover:text-red-400 group-hover:block"
                    title="Eliminar chat"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer tools */}
      <div className="space-y-1 border-t border-border p-3 safe-bottom">
        <button
          onClick={() => {
            onOpenGitHub();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-slate-300 hover:bg-panel hover:text-white"
        >
          <Github className="h-4 w-4 text-slate-400" />
          <span className="flex-1 truncate text-left">
            {githubUsername ? `GitHub: @${githubUsername}` : 'Conectar GitHub'}
          </span>
        </button>

        <button
          onClick={() => {
            onOpenSync();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-slate-300 hover:bg-panel hover:text-white"
        >
          {lastSyncAt ? (
            <Cloud className="h-4 w-4 text-emerald-400" />
          ) : (
            <Smartphone className="h-4 w-4 text-cyan-400" />
          )}
          <span className="flex-1 truncate text-left">Cuenta y Emparejar QR</span>
        </button>

        <button
          onClick={() => {
            onOpenUpdates();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-slate-300 hover:bg-panel hover:text-white"
        >
          <ArrowDownCircle className={`h-4 w-4 ${hasUpdate ? 'text-emerald-400' : 'text-slate-400'}`} />
          <span className="flex-1 truncate text-left">
            {hasUpdate ? 'Actualización disponible' : `Actualizaciones (v${appVersion})`}
          </span>
          {hasUpdate && <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />}
        </button>

        <button
          onClick={() => {
            onOpenSettings();
            onCloseMobile();
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs text-slate-300 hover:bg-panel hover:text-white"
        >
          <Settings className="h-4 w-4 text-indigo-400" />
          <span className="flex-1 truncate text-left">Ajustes & Rotación de IAs</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{content}</div>
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
