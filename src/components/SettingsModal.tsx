import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { AppSettings, ProviderConfig, RotationStrategy } from '../types';
import { discoverModels, testProviderConnection } from '../lib/aiRouter';
import { generateId } from '../lib/crypto';

interface SettingsModalProps {
  settings: AppSettings;
  onSave: (next: AppSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onSave, onClose }: SettingsModalProps) {
  const [draft, setDraft] = useState<AppSettings>(() => structuredClone(settings));
  const [tab, setTab] = useState<'providers' | 'rotation' | 'agent'>('providers');
  const [visibleKeys, setVisibleKeys] = useState<Record<string, boolean>>({});
  const [testingId, setTestingId] = useState<string | null>(null);
  const [discoveringId, setDiscoveringId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const updateProvider = (id: string, patch: Partial<ProviderConfig>) => {
    setDraft((prev) => ({
      ...prev,
      providers: prev.providers.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  };

  const moveProvider = (index: number, dir: -1 | 1) => {
    setDraft((prev) => {
      const list = [...prev.providers].sort((a, b) => a.priority - b.priority);
      const target = index + dir;
      if (target < 0 || target >= list.length) return prev;
      [list[index], list[target]] = [list[target], list[index]];
      return {
        ...prev,
        providers: list.map((p, i) => ({ ...p, priority: i + 1 })),
      };
    });
  };

  const handleTest = async (p: ProviderConfig) => {
    setTestingId(p.id);
    setStatusMsg(`Probando ${p.name}…`);
    const res = await testProviderConnection(p, draft.rotation);
    updateProvider(p.id, {
      health: {
        status: res.status,
        lastChecked: Date.now(),
        lastError: res.ok ? undefined : res.message,
        latencyMs: res.latencyMs,
        lastModel: res.model,
        cooldownUntil: undefined,
        successCount: (p.health?.successCount || 0) + (res.ok ? 1 : 0),
        errorCount: (p.health?.errorCount || 0) + (res.ok ? 0 : 1),
      },
    });
    setStatusMsg(res.ok ? `${p.name} OK (${res.latencyMs}ms) — ${res.model}` : `${p.name}: ${res.message}`);
    setTestingId(null);
  };

  const handleTestAll = async () => {
    const active = draft.providers.filter((p) => p.enabled && p.apiKey.trim());
    if (!active.length) {
      setStatusMsg('Añade al menos una API key primero.');
      return;
    }
    for (const p of active) {
      await handleTest(p);
    }
  };

  const handleDiscover = async (p: ProviderConfig) => {
    setDiscoveringId(p.id);
    try {
      const models = await discoverModels(p);
      if (models.length > 0) {
        updateProvider(p.id, {
          models,
          selectedModel: models.includes(p.selectedModel || '') ? p.selectedModel : models[0],
        });
        setStatusMsg(`${p.name}: ${models.length} modelos actualizados.`);
      }
    } catch (err) {
      setStatusMsg(`${p.name} error al listar modelos: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setDiscoveringId(null);
    }
  };

  const handleAddCustom = () => {
    const newP: ProviderConfig = {
      id: generateId('custom'),
      name: 'Proveedor Custom',
      kind: 'custom',
      enabled: true,
      priority: draft.providers.length + 1,
      baseUrl: 'https://api.groq.com/openai/v1',
      apiKey: '',
      models: ['llama-3.3-70b-versatile'],
      selectedModel: 'llama-3.3-70b-versatile',
      health: { status: 'unknown', successCount: 0, errorCount: 0 },
      notes: 'Compatible con formato OpenAI (Groq, DeepSeek, Ollama, Azure AI Foundry, etc.)',
    };
    setDraft((prev) => ({ ...prev, providers: [...prev.providers, newP] }));
  };

  const sortedProviders = [...draft.providers].sort((a, b) => a.priority - b.priority);

  const badge = (p: ProviderConfig) => {
    const st = p.apiKey.trim() ? p.health?.status || 'unknown' : 'no_key';
    if (st === 'ok')
      return <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">OK {p.health?.latencyMs ? `· ${p.health.latencyMs}ms` : ''}</span>;
    if (st === 'rate_limit')
      return <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">429 Límite</span>;
    if (st === 'billing')
      return <span className="rounded bg-rose-500/15 px-2 py-0.5 text-[10px] font-medium text-rose-300">402 Sin créditos</span>;
    if (st === 'auth')
      return <span className="rounded bg-red-500/20 px-2 py-0.5 text-[10px] font-medium text-red-300">Key inválida</span>;
    if (st === 'error')
      return <span className="rounded bg-red-500/15 px-2 py-0.5 text-[10px] font-medium text-red-300">Error</span>;
    if (st === 'no_key')
      return <span className="rounded bg-slate-700/60 px-2 py-0.5 text-[10px] font-medium text-slate-400">Sin key</span>;
    return <span className="rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300">Listo</span>;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4 backdrop-blur-sm">
      <div className="flex h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h2 className="text-base font-semibold text-white">Ajustes & Rotación de IAs</h2>
            <p className="text-[11px] text-slate-400">
              Tus API keys se guardan solo localmente (cifradas en PC Windows con DPAPI).
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-panel hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 border-b border-border bg-canvas px-4 py-2">
          {[
            { id: 'providers', label: 'Proveedores de IA' },
            { id: 'rotation', label: 'Estrategia de rotación' },
            { id: 'agent', label: 'Agente autónomo' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === t.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:bg-panel hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {tab === 'providers' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] text-cyan-200 bg-cyan-500/10 border border-cyan-500/20 rounded-lg px-3 py-1.5">
                  <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    Nota: GitHub retiró la API <code>models.github.ai</code> en julio de 2026. Tu token de GitHub se conecta en la pestaña <b>GitHub</b> para repos, deploy y sync.
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleTestAll}
                    disabled={testingId !== null}
                    className="flex items-center gap-1.5 rounded-lg border border-border bg-panel px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-500"
                  >
                    <Zap className="h-3.5 w-3.5 text-amber-400" />
                    Probar todos
                  </button>
                  <button
                    onClick={handleAddCustom}
                    className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Añadir IA
                  </button>
                </div>
              </div>

              {statusMsg && (
                <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-200">
                  {statusMsg}
                </div>
              )}

              <div className="space-y-3">
                {sortedProviders.map((p, idx) => (
                  <div key={p.id} className="rounded-xl border border-border bg-canvas p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={p.enabled}
                          onChange={(e) => updateProvider(p.id, { enabled: e.target.checked })}
                          className="h-4 w-4 accent-indigo-600"
                        />
                        {p.kind === 'custom' ? (
                          <input
                            value={p.name}
                            onChange={(e) => updateProvider(p.id, { name: e.target.value })}
                            className="rounded border border-border bg-panel px-2 py-0.5 text-sm font-semibold text-white"
                          />
                        ) : (
                          <span className="text-sm font-semibold text-white">{p.name}</span>
                        )}
                        {badge(p)}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => moveProvider(idx, -1)}
                          disabled={idx === 0}
                          className="rounded p-1 text-slate-400 hover:bg-panel hover:text-white disabled:opacity-30"
                          title="Subir prioridad"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => moveProvider(idx, 1)}
                          disabled={idx === sortedProviders.length - 1}
                          className="rounded p-1 text-slate-400 hover:bg-panel hover:text-white disabled:opacity-30"
                          title="Bajar prioridad"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          onClick={() => handleDiscover(p)}
                          disabled={discoveringId === p.id || !p.apiKey.trim()}
                          className="rounded p-1 text-slate-400 hover:bg-panel hover:text-cyan-300 disabled:opacity-30"
                          title="Actualizar modelos desde la API"
                        >
                          {discoveringId === p.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          onClick={() => handleTest(p)}
                          disabled={testingId === p.id || !p.apiKey.trim()}
                          className="flex items-center gap-1 rounded-lg border border-border bg-panel px-2 py-1 text-[11px] text-slate-200 hover:border-indigo-500 disabled:opacity-40"
                        >
                          {testingId === p.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                          Probar
                        </button>
                        {p.kind === 'custom' && (
                          <button
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                providers: prev.providers.filter((x) => x.id !== p.id),
                              }))
                            }
                            className="rounded p-1 text-slate-500 hover:bg-red-500/15 hover:text-red-400"
                            title="Eliminar proveedor"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {p.notes && <p className="text-[11px] text-slate-400">{p.notes}</p>}

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
                          API Key
                        </label>
                        <div className="flex items-center rounded-lg border border-border bg-surface px-2">
                          <input
                            type={visibleKeys[p.id] ? 'text' : 'password'}
                            value={p.apiKey}
                            onChange={(e) => updateProvider(p.id, { apiKey: e.target.value })}
                            placeholder="Pega tu API key aquí…"
                            className="w-full bg-transparent py-1.5 text-xs font-mono text-slate-100 focus:outline-none"
                          />
                          <button
                            onClick={() => setVisibleKeys((v) => ({ ...v, [p.id]: !v[p.id] }))}
                            className="text-slate-500 hover:text-slate-300"
                          >
                            {visibleKeys[p.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
                          Modelo principal
                        </label>
                        <select
                          value={p.selectedModel || p.models[0] || ''}
                          onChange={(e) => updateProvider(p.id, { selectedModel: e.target.value })}
                          className="w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-xs font-mono text-slate-100 focus:outline-none"
                        >
                          {p.models.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {p.kind === 'custom' && (
                      <div>
                        <label className="mb-1 block text-[10px] font-medium uppercase tracking-wider text-slate-500">
                          Base URL (OpenAI-compatible)
                        </label>
                        <input
                          value={p.baseUrl}
                          onChange={(e) => updateProvider(p.id, { baseUrl: e.target.value })}
                          className="w-full rounded-lg border border-border bg-surface px-2 py-1.5 text-xs font-mono text-slate-100 focus:outline-none"
                        />
                      </div>
                    )}

                    {p.health?.lastError && (
                      <div className="rounded bg-red-500/10 px-2.5 py-1.5 text-[11px] font-mono text-red-300 truncate">
                        {p.health.lastError}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'rotation' && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-200">
                  Estrategia de rotación automática
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {(
                    [
                      {
                        id: 'priority',
                        title: 'Failover por prioridad',
                        desc: 'Usa el #1 y rota automáticamente si hay error 429/402/5xx.',
                      },
                      {
                        id: 'round_robin',
                        title: 'Round-Robin',
                        desc: 'Alterna entre todas las IAs activas para repartir cuotas.',
                      },
                      {
                        id: 'smart_task',
                        title: 'Inteligente por tarea',
                        desc: 'Asigna modelos fuertes a código y los más rápidos al chat.',
                      },
                    ] as { id: RotationStrategy; title: string; desc: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          rotation: { ...prev.rotation, strategy: opt.id },
                        }))
                      }
                      className={`rounded-xl border p-3 text-left transition ${
                        draft.rotation.strategy === opt.id
                          ? 'border-indigo-500 bg-indigo-500/10'
                          : 'border-border bg-canvas hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-semibold text-white">{opt.title}</div>
                      <div className="mt-1 text-[11px] text-slate-400">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block text-xs">
                  <span className="text-slate-300">Temperatura ({draft.rotation.temperature})</span>
                  <input
                    type="range"
                    min="0"
                    max="1.2"
                    step="0.05"
                    value={draft.rotation.temperature}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        rotation: { ...prev.rotation, temperature: parseFloat(e.target.value) },
                      }))
                    }
                    className="mt-2 w-full accent-indigo-600"
                  />
                </label>

                <label className="block text-xs">
                  <span className="text-slate-300">Max tokens de salida</span>
                  <input
                    type="number"
                    min={512}
                    max={32768}
                    step={512}
                    value={draft.rotation.maxTokens}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        rotation: { ...prev.rotation, maxTokens: parseInt(e.target.value, 10) || 8192 },
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs text-white"
                  />
                </label>

                <label className="block text-xs">
                  <span className="text-slate-300">Cooldown por límite 429 (seg)</span>
                  <input
                    type="number"
                    min={10}
                    max={3600}
                    value={draft.rotation.cooldownRateLimitSec}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        rotation: { ...prev.rotation, cooldownRateLimitSec: parseInt(e.target.value, 10) || 60 },
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs text-white"
                  />
                </label>

                <label className="block text-xs">
                  <span className="text-slate-300">Reintentos por proveedor</span>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={draft.rotation.maxRetriesPerProvider}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        rotation: { ...prev.rotation, maxRetriesPerProvider: parseInt(e.target.value, 10) || 2 },
                      }))
                    }
                    className="mt-1.5 w-full rounded-lg border border-border bg-canvas px-3 py-1.5 text-xs text-white"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'agent' && (
            <div className="space-y-4">
              <label className="flex items-center justify-between rounded-xl border border-border bg-canvas p-3 text-xs">
                <div>
                  <div className="font-semibold text-white">Ejecutar herramientas automáticamente</div>
                  <div className="text-slate-400">Permite que Yarbiz cree archivos, corra terminal y suba a GitHub sin pedir permiso en cada paso.</div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.autoRunTools}
                  onChange={(e) => setDraft((prev) => ({ ...prev, autoRunTools: e.target.checked }))}
                  className="h-4 w-4 accent-indigo-600"
                />
              </label>

              <label className="block text-xs">
                <span className="text-slate-300">Máximo de pasos autónomos por turno ({draft.maxAgentSteps})</span>
                <input
                  type="range"
                  min={2}
                  max={12}
                  value={draft.maxAgentSteps}
                  onChange={(e) => setDraft((prev) => ({ ...prev, maxAgentSteps: parseInt(e.target.value, 10) }))}
                  className="mt-2 w-full accent-indigo-600"
                />
              </label>

              <label className="block text-xs">
                <span className="mb-1 block text-slate-300">Instrucciones personalizadas globales (System Prompt extra)</span>
                <textarea
                  rows={4}
                  value={draft.rotation.systemPromptExtra}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      rotation: { ...prev.rotation, systemPromptExtra: e.target.value },
                    }))
                  }
                  placeholder="Ej: Usa siempre diseño moderno dark mode con Tailwind CDN y comenta el código en español."
                  className="w-full rounded-xl border border-border bg-canvas p-3 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                />
              </label>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <button
            onClick={onClose}
            className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-slate-300 hover:bg-panel"
          >
            Cancelar
          </button>
          <button
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Guardar ajustes
          </button>
        </div>
      </div>
    </div>
  );
}
