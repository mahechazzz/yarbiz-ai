import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Eye,
  Github,
  Menu,
  MessageSquare,
  RefreshCw,
  Settings,
  Smartphone,
} from 'lucide-react';
import type {
  AppSettings,
  ChatMessage,
  Conversation,
  PlanStep,
  PreviewConsoleEntry,
  Project,
  ProviderHealth,
  SyncPayload,
  ToolCallEvent,
} from './types';
import { generateId, slugify } from './lib/crypto';
import { createDefaultSettings } from './lib/providers';
import {
  loadConversations,
  loadProjects,
  loadSettings,
  saveConversations,
  saveProjects,
  saveSettings,
} from './lib/db';
import { runAgentTurn } from './lib/agentEngine';
import { isElectron } from './lib/platform';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { PreviewPane } from './components/PreviewPane';
import { CodeEditor } from './components/CodeEditor';
import { SettingsModal } from './components/SettingsModal';
import { SyncModal } from './components/SyncModal';
import { GitHubModal } from './components/GitHubModal';

function createInitialProject(): Project {
  const now = Date.now();
  return {
    id: generateId('proj'),
    name: 'Mi Primer Proyecto',
    slug: 'mi-primer-proyecto',
    description: 'Workspace principal de Yarbiz AI',
    files: {
      'index.html': {
        path: 'index.html',
        updatedAt: now,
        content: `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Yarbiz AI — Vista Previa</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: radial-gradient(circle at top, #1e1b4b 0%, #0a0d14 60%);
      color: #f1f5f9;
      font-family: system-ui, -apple-system, sans-serif;
      padding: 24px;
    }
    .card {
      max-width: 480px;
      width: 100%;
      background: rgba(17, 22, 34, 0.85);
      border: 1px solid rgba(99, 102, 241, 0.35);
      border-radius: 20px;
      padding: 32px;
      text-align: center;
      box-shadow: 0 24px 60px rgba(0,0,0,0.45);
    }
    .logo {
      width: 56px;
      height: 56px;
      margin: 0 auto 16px;
      border-radius: 16px;
      display: grid;
      place-items: center;
      font-weight: 900;
      font-size: 26px;
      background: linear-gradient(135deg, #6366f1, #22d3ee);
      color: white;
    }
    h1 { font-size: 22px; margin-bottom: 10px; }
    p { font-size: 14px; color: #94a3b8; line-height: 1.6; }
    .pill {
      display: inline-block;
      margin-top: 18px;
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(34, 211, 238, 0.12);
      border: 1px solid rgba(34, 211, 238, 0.35);
      color: #67e8f9;
      font-size: 12px;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="logo">Y</div>
    <h1>Yarbiz AI está listo</h1>
    <p>Pídeme cualquier app, página web, juego o dashboard en el chat y aparecerá aquí en vivo, listo para subir a GitHub Pages.</p>
    <span class="pill">Rotación Multi-IA · PC &amp; Android</span>
  </div>
</body>
</html>`,
      },
    },
    createdAt: now,
    updatedAt: now,
  };
}

function createInitialConversation(projectId: string): Conversation {
  const now = Date.now();
  return {
    id: generateId('conv'),
    title: 'Nuevo chat',
    projectId,
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
}

export default function App() {
  const [hydrated, setHydrated] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(() => createDefaultSettings());
  const [projects, setProjects] = useState<Project[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [activeConversationId, setActiveConversationId] = useState<string>('');

  // UI state
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [desktopRightTab, setDesktopRightTab] = useState<'preview' | 'code'>('preview');
  const [mobileTab, setMobileTab] = useState<'chat' | 'preview' | 'code'>('chat');
  const [showSettings, setShowSettings] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [showGitHub, setShowGitHub] = useState(false);
  const [previewRefreshKey, setPreviewRefreshKey] = useState(0);
  const [consoleEntries, setConsoleEntries] = useState<PreviewConsoleEntry[]>([]);

  // Live agent loop state
  const [isRunning, setIsRunning] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const [livePlan, setLivePlan] = useState<PlanStep[]>([]);
  const [liveToolCalls, setLiveToolCalls] = useState<ToolCallEvent[]>([]);
  const stopFlagRef = useRef(false);

  // Hydrate persisted state from IndexedDB + encrypted secret bundle
  useEffect(() => {
    let alive = true;
    (async () => {
      const [s, p, c] = await Promise.all([loadSettings(), loadProjects(), loadConversations()]);
      if (!alive) return;
      const initialProjects = p.length ? p : [createInitialProject()];
      const initialConversations = c.length ? c : [createInitialConversation(initialProjects[0].id)];
      setSettings(s);
      setProjects(initialProjects);
      setConversations(initialConversations);
      setActiveProjectId(initialProjects[0].id);
      setActiveConversationId(initialConversations[0].id);
      setHydrated(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Persist changes
  useEffect(() => {
    if (!hydrated) return;
    saveSettings(settings);
  }, [settings, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveProjects(projects);
  }, [projects, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    saveConversations(conversations);
  }, [conversations, hydrated]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || conversations[0],
    [conversations, activeConversationId]
  );

  const activeProvidersCount = useMemo(
    () => settings.providers.filter((p) => p.enabled && p.apiKey.trim().length > 0).length,
    [settings.providers]
  );

  const previewErrors = useMemo(
    () => consoleEntries.filter((e) => e.level === 'error').map((e) => e.message),
    [consoleEntries]
  );

  const handleAddConsoleEntry = useCallback((entry: PreviewConsoleEntry) => {
    setConsoleEntries((prev) => [...prev.slice(-79), entry]);
  }, []);

  const updateProject = useCallback((next: Project) => {
    setProjects((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  }, []);

  const updateProviderHealth = useCallback(
    (providerId: string, patch: Partial<ProviderHealth>) => {
      setSettings((prev) => ({
        ...prev,
        providers: prev.providers.map((p) =>
          p.id === providerId
            ? {
                ...p,
                health: {
                  status: 'unknown',
                  successCount: 0,
                  errorCount: 0,
                  ...(p.health || {}),
                  ...patch,
                },
              }
            : p
        ),
      }));
    },
    []
  );

  const handleNewConversation = () => {
    if (!activeProject) return;
    const conv = createInitialConversation(activeProject.id);
    setConversations((prev) => [conv, ...prev]);
    setActiveConversationId(conv.id);
    setMobileTab('chat');
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id);
      if (id === activeConversationId && next[0]) {
        setActiveConversationId(next[0].id);
      }
      return next;
    });
  };

  const handleNewProject = () => {
    const name = window.prompt('Nombre del nuevo proyecto:');
    if (!name || !name.trim()) return;
    const now = Date.now();
    const proj: Project = {
      id: generateId('proj'),
      name: name.trim(),
      slug: slugify(name.trim()),
      description: `Proyecto ${name.trim()}`,
      files: {},
      createdAt: now,
      updatedAt: now,
    };
    setProjects((prev) => [proj, ...prev]);
    setActiveProjectId(proj.id);
    const conv = createInitialConversation(proj.id);
    setConversations((prev) => [conv, ...prev]);
    setActiveConversationId(conv.id);
    setConsoleEntries([]);
  };

  const handleUpdateFile = (path: string, content: string) => {
    if (!activeProject) return;
    const updated: Project = {
      ...activeProject,
      files: {
        ...activeProject.files,
        [path]: { path, content, updatedAt: Date.now() },
      },
      updatedAt: Date.now(),
    };
    updateProject(updated);
    if (isElectron() && window.yarbizDesktop?.fsWrite) {
      window.yarbizDesktop.fsWrite(activeProject.slug, path, content).catch(() => {});
    }
  };

  const handleDeleteFile = (path: string) => {
    if (!activeProject) return;
    const nextFiles = { ...activeProject.files };
    delete nextFiles[path];
    updateProject({ ...activeProject, files: nextFiles, updatedAt: Date.now() });
    if (isElectron() && window.yarbizDesktop?.fsDelete) {
      window.yarbizDesktop.fsDelete(activeProject.slug, path).catch(() => {});
    }
  };

  const handleSend = async (prompt: string) => {
    if (!activeProject || !activeConversation || isRunning) return;
    stopFlagRef.current = false;
    setIsRunning(true);
    setLiveStatus('Iniciando Yarbiz AI…');
    setLivePlan([]);
    setLiveToolCalls([]);

    const userMsg: ChatMessage = {
      id: generateId('msg'),
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
    };

    const nextTitle =
      activeConversation.messages.length === 0
        ? prompt.slice(0, 44) + (prompt.length > 44 ? '…' : '')
        : activeConversation.title;

    const historySnapshot = [...activeConversation.messages];
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? { ...c, title: nextTitle, messages: [...c.messages, userMsg], updatedAt: Date.now() }
          : c
      )
    );

    const streamedTools: ToolCallEvent[] = [];

    try {
      const result = await runAgentTurn({
        settings,
        history: historySnapshot,
        userPrompt: prompt,
        project: activeProject,
        previewErrors,
        callbacks: {
          onStatus: (text) => {
            if (!stopFlagRef.current) setLiveStatus(text);
          },
          onPlanUpdate: (plan) => setLivePlan(plan),
          onToolEvent: (evt) => {
            const idx = streamedTools.findIndex((t) => t.id === evt.id);
            if (idx >= 0) streamedTools[idx] = evt;
            else streamedTools.push(evt);
            setLiveToolCalls([...streamedTools]);
          },
          onProjectUpdate: (proj) => updateProject(proj),
          onProviderUpdate: updateProviderHealth,
          onPreviewNeeded: () => {
            setConsoleEntries([]);
            setPreviewRefreshKey((k) => k + 1);
            setDesktopRightTab('preview');
          },
        },
      });

      const assistantMsg: ChatMessage = {
        id: generateId('msg'),
        role: 'assistant',
        content: result.finalText,
        timestamp: Date.now(),
        provider: result.providerName,
        model: result.model,
        latencyMs: result.latencyMs,
        rotatedFrom: result.rotatedFrom,
        toolCalls: result.toolCalls,
        plan: result.plan,
      };

      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, messages: [...c.messages, assistantMsg], updatedAt: Date.now() }
            : c
        )
      );
    } catch (err) {
      const errMsg: ChatMessage = {
        id: generateId('msg'),
        role: 'assistant',
        content: `**No se pudo completar la solicitud**\n\n${err instanceof Error ? err.message : String(err)}`,
        timestamp: Date.now(),
        error: true,
        toolCalls: streamedTools,
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversation.id
            ? { ...c, messages: [...c.messages, errMsg], updatedAt: Date.now() }
            : c
        )
      );
    } finally {
      setIsRunning(false);
      setLiveStatus('');
      setLivePlan([]);
      setLiveToolCalls([]);
    }
  };

  const handleApplySyncedData = (
    mergedConv: Conversation[],
    mergedProj: Project[],
    _payload?: SyncPayload
  ) => {
    setConversations(mergedConv);
    setProjects(mergedProj);
    if (mergedProj[0]) setActiveProjectId(mergedProj[0].id);
    if (mergedConv[0]) setActiveConversationId(mergedConv[0].id);
    setPreviewRefreshKey((k) => k + 1);
  };

  if (!hydrated || !activeProject || !activeConversation) {
    return (
      <div className="flex h-full items-center justify-center bg-canvas text-slate-400 text-sm">
        Iniciando Yarbiz AI…
      </div>
    );
  }

  return (
    <div className="flex h-full w-full overflow-hidden bg-canvas text-slate-100">
      <Sidebar
        conversations={conversations}
        projects={projects}
        activeConversationId={activeConversation.id}
        activeProjectId={activeProject.id}
        githubUsername={settings.github.username}
        lastSyncAt={settings.account.lastSyncAt}
        isOpenMobile={sidebarOpenMobile}
        onCloseMobile={() => setSidebarOpenMobile(false)}
        onSelectConversation={(id) => {
          setActiveConversationId(id);
          const conv = conversations.find((c) => c.id === id);
          if (conv) setActiveProjectId(conv.projectId);
        }}
        onNewConversation={handleNewConversation}
        onDeleteConversation={handleDeleteConversation}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          setConsoleEntries([]);
          setPreviewRefreshKey((k) => k + 1);
        }}
        onNewProject={handleNewProject}
        onOpenSettings={() => setShowSettings(true)}
        onOpenSync={() => setShowSync(true)}
        onOpenGitHub={() => setShowGitHub(true)}
      />

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-border bg-surface px-3 safe-top">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={() => setSidebarOpenMobile(true)}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-panel hover:text-white lg:hidden"
              title="Abrir menú"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-sm font-semibold text-white">
              {activeProject.name}
            </span>
            {activeProvidersCount > 0 && (
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                <RefreshCw className="h-2.5 w-2.5" />
                {activeProvidersCount} IAs activas
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <div className="hidden lg:flex items-center gap-0.5 rounded-lg border border-border bg-canvas p-0.5 mr-1">
              <button
                onClick={() => setDesktopRightTab('preview')}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  desktopRightTab === 'preview' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Eye className="h-3 w-3" /> Preview
              </button>
              <button
                onClick={() => setDesktopRightTab('code')}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium ${
                  desktopRightTab === 'code' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Code2 className="h-3 w-3" /> Código
              </button>
            </div>

            <button
              onClick={() => setShowGitHub(true)}
              className="rounded-lg border border-border bg-panel p-1.5 text-slate-300 hover:text-white"
              title="GitHub"
            >
              <Github className="h-4 w-4" />
            </button>
            <button
              onClick={() => setShowSync(true)}
              className="rounded-lg border border-border bg-panel p-1.5 text-cyan-300 hover:text-cyan-200"
              title="Emparejar PC y Celular"
            >
              <Smartphone className="h-4 w-4" />
            </button>
            <button
              onClick={() => setShowSettings(true)}
              className="rounded-lg border border-border bg-panel p-1.5 text-indigo-300 hover:text-indigo-200"
              title="Ajustes y rotación de IAs"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Content split pane on PC / tabbed on mobile */}
        <main className="flex min-h-0 flex-1 overflow-hidden">
          {/* Chat Pane */}
          <div
            className={`min-w-0 flex-1 ${
              mobileTab === 'chat' ? 'flex' : 'hidden'
            } lg:flex lg:max-w-[50%] flex-col border-r border-border`}
          >
            <ChatView
              messages={activeConversation.messages}
              isRunning={isRunning}
              liveStatus={liveStatus}
              livePlan={livePlan}
              liveToolCalls={liveToolCalls}
              agentMode={settings.agentMode}
              previewErrorsCount={previewErrors.length}
              activeProvidersCount={activeProvidersCount}
              onChangeMode={(mode) => setSettings((prev) => ({ ...prev, agentMode: mode }))}
              onSend={handleSend}
              onStop={() => {
                stopFlagRef.current = true;
                setIsRunning(false);
                setLiveStatus('');
              }}
              onFixPreviewErrors={() =>
                handleSend(
                  `Corrige estos errores de consola detectados en la vista previa:\n${previewErrors
                    .slice(-5)
                    .map((e) => `- ${e}`)
                    .join('\n')}`
                )
              }
              onOpenSettings={() => setShowSettings(true)}
            />
          </div>

          {/* Right Pane (Preview or Code) */}
          <div
            className={`min-w-0 flex-1 flex-col ${
              mobileTab === 'preview' || mobileTab === 'code' ? 'flex' : 'hidden'
            } lg:flex`}
          >
            <div className="hidden lg:flex h-full w-full flex-col">
              {desktopRightTab === 'preview' ? (
                <PreviewPane
                  project={activeProject}
                  refreshKey={previewRefreshKey}
                  consoleEntries={consoleEntries}
                  onClearConsole={() => setConsoleEntries([])}
                  onAddConsoleEntry={handleAddConsoleEntry}
                  onOpenGitHub={() => setShowGitHub(true)}
                  onFixErrors={() =>
                    handleSend(
                      `Corrige estos errores de la vista previa:\n${previewErrors.slice(-5).join('\n')}`
                    )
                  }
                />
              ) : (
                <CodeEditor
                  project={activeProject}
                  onUpdateFile={handleUpdateFile}
                  onDeleteFile={handleDeleteFile}
                  onRunPreview={() => {
                    setConsoleEntries([]);
                    setPreviewRefreshKey((k) => k + 1);
                    setDesktopRightTab('preview');
                  }}
                />
              )}
            </div>

            <div className="flex lg:hidden h-full w-full flex-col">
              {mobileTab === 'preview' ? (
                <PreviewPane
                  project={activeProject}
                  refreshKey={previewRefreshKey}
                  consoleEntries={consoleEntries}
                  onClearConsole={() => setConsoleEntries([])}
                  onAddConsoleEntry={handleAddConsoleEntry}
                  onOpenGitHub={() => setShowGitHub(true)}
                  onFixErrors={() => {
                    setMobileTab('chat');
                    handleSend(
                      `Corrige estos errores de la vista previa:\n${previewErrors.slice(-5).join('\n')}`
                    );
                  }}
                />
              ) : (
                <CodeEditor
                  project={activeProject}
                  onUpdateFile={handleUpdateFile}
                  onDeleteFile={handleDeleteFile}
                  onRunPreview={() => {
                    setConsoleEntries([]);
                    setPreviewRefreshKey((k) => k + 1);
                    setMobileTab('preview');
                  }}
                />
              )}
            </div>
          </div>
        </main>

        {/* Mobile bottom navigation */}
        <nav className="flex lg:hidden h-14 shrink-0 items-center justify-around border-t border-border bg-surface safe-bottom">
          {[
            { id: 'chat', label: 'Chat', icon: MessageSquare },
            { id: 'preview', label: 'Preview', icon: Eye },
            { id: 'code', label: 'Código', icon: Code2 },
          ].map((item) => {
            const Icon = item.icon;
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setMobileTab(item.id as typeof mobileTab)}
                className={`flex flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[11px] font-medium ${
                  active ? 'text-indigo-400' : 'text-slate-400'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Modals */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={setSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
      {showSync && (
        <SyncModal
          settings={settings}
          conversations={conversations}
          projects={projects}
          onApplySettings={setSettings}
          onApplySyncedData={handleApplySyncedData}
          onClose={() => setShowSync(false)}
        />
      )}
      {showGitHub && (
        <GitHubModal
          settings={settings}
          project={activeProject}
          onUpdateSettings={setSettings}
          onUpdateProject={updateProject}
          onClose={() => setShowGitHub(false)}
        />
      )}
    </div>
  );
}
