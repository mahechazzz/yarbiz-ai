import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';
import { marked } from 'marked';
import hljs from 'highlight.js';
import type { ChatMessage, PlanStep, ToolCallEvent } from '../types';
import { copyToClipboard } from '../lib/platform';

marked.setOptions({
  breaks: true,
  gfm: true,
});

const renderer = new marked.Renderer();
renderer.code = ({ text, lang }) => {
  const validLang = lang && hljs.getLanguage(lang) ? lang : 'plaintext';
  const highlighted =
    validLang !== 'plaintext'
      ? hljs.highlight(text, { language: validLang }).value
      : text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<pre><code class="hljs language-${validLang}">${highlighted}</code></pre>`;
};
marked.use({ renderer });

interface ChatViewProps {
  messages: ChatMessage[];
  isRunning: boolean;
  liveStatus: string;
  livePlan: PlanStep[];
  liveToolCalls: ToolCallEvent[];
  agentMode: 'auto' | 'build' | 'chat';
  previewErrorsCount: number;
  activeProvidersCount: number;
  onChangeMode: (mode: 'auto' | 'build' | 'chat') => void;
  onSend: (prompt: string) => void;
  onStop: () => void;
  onFixPreviewErrors: () => void;
  onOpenSettings: () => void;
}

const STARTER_PROMPTS = [
  'Crea una app de tareas estilo Notion con modo oscuro, categorías y localStorage',
  'Hazme un portafolio web moderno responsive con animaciones y vista previa',
  'Crea un juego tipo Tetris o Snake moderno con puntuación y controles táctiles',
  'Construye una landing page para una startup de IA y súbela a GitHub Pages',
];

function ToolCallCard({ evt }: { evt: ToolCallEvent }) {
  const [open, setOpen] = useState(false);
  const pathArg = typeof evt.args?.path === 'string' ? evt.args.path : '';
  const repoArg = typeof evt.args?.repo === 'string' ? evt.args.repo : typeof evt.args?.name === 'string' ? evt.args.name : '';
  const cmdArg = typeof evt.args?.command === 'string' ? evt.args.command : '';
  const subtitle = pathArg || repoArg || cmdArg || '';

  return (
    <div className="rounded-lg border border-border bg-canvas/80 text-xs overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-panel/60"
      >
        {evt.status === 'running' ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400 shrink-0" />
        ) : evt.status === 'ok' ? (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
        ) : (
          <AlertCircle className="h-3.5 w-3.5 text-red-400 shrink-0" />
        )}
        {evt.tool === 'run_command' ? (
          <Terminal className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
        ) : (
          <Wrench className="h-3.5 w-3.5 text-slate-400 shrink-0" />
        )}
        <span className="font-mono font-medium text-indigo-200">{evt.tool}</span>
        {subtitle && <span className="truncate text-slate-400 font-mono">{subtitle}</span>}
        <span className="ml-auto flex items-center gap-1.5 text-[10px] text-slate-500 shrink-0">
          {evt.durationMs !== undefined && <span>{evt.durationMs}ms</span>}
          {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        </span>
      </button>
      {open && (
        <div className="border-t border-border bg-[#070a10] p-2.5 font-mono text-[11px] text-slate-300 space-y-2 max-h-56 overflow-y-auto whitespace-pre-wrap">
          {evt.error && <div className="text-red-300">Error: {evt.error}</div>}
          {evt.result && <div>{evt.result}</div>}
        </div>
      )}
    </div>
  );
}

function PlanCard({ plan }: { plan: PlanStep[] }) {
  if (!plan.length) return null;
  return (
    <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3 space-y-1.5">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
        <Sparkles className="h-3.5 w-3.5" />
        Plan del Agente
      </div>
      {plan.map((s) => (
        <div key={s.id} className="flex items-start gap-2 text-xs">
          {s.status === 'done' ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
          ) : s.status === 'running' ? (
            <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin text-indigo-400" />
          ) : (
            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full border border-slate-500" />
          )}
          <span className={s.status === 'done' ? 'text-slate-400 line-through' : 'text-slate-200'}>
            {s.title}
          </span>
        </div>
      ))}
    </div>
  );
}

function MarkdownContent({ content }: { content: string }) {
  const html = useMemo(() => {
    try {
      return marked.parse(content) as string;
    } catch {
      return content;
    }
  }, [content]);

  return <div className="yarbiz-md" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function ChatView({
  messages,
  isRunning,
  liveStatus,
  livePlan,
  liveToolCalls,
  agentMode,
  previewErrorsCount,
  activeProvidersCount,
  onChangeMode,
  onSend,
  onStop,
  onFixPreviewErrors,
  onOpenSettings,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveToolCalls.length, isRunning]);

  const handleSubmit = () => {
    const trimmed = input.trim();
    if (!trimmed || isRunning) return;
    setInput('');
    onSend(trimmed);
  };

  return (
    <div className="flex h-full flex-col bg-canvas">
      {/* Warning banner when no API keys configured */}
      {activeProvidersCount === 0 && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          <div className="flex items-center gap-2 min-w-0">
            <Zap className="h-4 w-4 shrink-0 text-amber-400" />
            <span className="truncate">
              Añade tus API keys (Gemini, OpenRouter, Mistral o SambaNova) para activar la rotación automática.
            </span>
          </div>
          <button
            onClick={onOpenSettings}
            className="shrink-0 rounded-lg bg-amber-500 px-2.5 py-1 font-medium text-slate-950 hover:bg-amber-400"
          >
            Configurar
          </button>
        </div>
      )}

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-3 py-4 sm:px-5 space-y-4">
        {messages.length === 0 && (
          <div className="mx-auto flex max-w-2xl flex-col items-center justify-center py-10 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-400 text-2xl font-black text-white shadow-xl shadow-indigo-500/25">
              Y
            </div>
            <h1 className="text-xl font-bold text-white sm:text-2xl">
              ¿Qué construimos hoy?
            </h1>
            <p className="mt-2 max-w-md text-xs text-slate-400 sm:text-sm">
              Dame un solo prompt. Yarbiz planifica, escribe código completo, muestra la vista previa en vivo y sube todo a GitHub usando rotación inteligente de IAs.
            </p>
            <div className="mt-6 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => onSend(p)}
                  className="rounded-xl border border-border bg-surface p-3 text-left text-xs text-slate-300 transition hover:border-indigo-500/60 hover:bg-panel hover:text-white"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`mx-auto max-w-3xl flex flex-col gap-1.5 ${
              msg.role === 'user' ? 'items-end' : 'items-start'
            }`}
          >
            <div
              className={`w-full rounded-2xl px-4 py-3 ${
                msg.role === 'user'
                  ? 'max-w-[88%] sm:max-w-[78%] bg-indigo-600 text-white text-sm'
                  : msg.error
                  ? 'border border-red-500/40 bg-red-500/10 text-red-100'
                  : 'border border-border bg-surface text-slate-100'
              }`}
            >
              {msg.role === 'assistant' && msg.plan && msg.plan.length > 0 && (
                <div className="mb-3">
                  <PlanCard plan={msg.plan} />
                </div>
              )}

              {msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0 && (
                <div className="mb-3 space-y-1.5">
                  {msg.toolCalls.map((t) => (
                    <ToolCallCard key={t.id} evt={t} />
                  ))}
                </div>
              )}

              {msg.role === 'user' ? (
                <div className="whitespace-pre-wrap">{msg.content}</div>
              ) : (
                <MarkdownContent content={msg.content} />
              )}
            </div>

            {msg.role === 'assistant' && (
              <div className="flex flex-wrap items-center gap-2 px-1 text-[10px] text-slate-500">
                {msg.provider && (
                  <span className="rounded bg-panel px-1.5 py-0.5 text-cyan-300 font-medium">
                    {msg.provider} · {msg.model}
                  </span>
                )}
                {msg.latencyMs !== undefined && <span>{(msg.latencyMs / 1000).toFixed(1)}s</span>}
                {msg.rotatedFrom && msg.rotatedFrom.length > 0 && (
                  <span className="flex items-center gap-1 text-amber-400">
                    <RefreshCw className="h-2.5 w-2.5" />
                    Rotó ({msg.rotatedFrom.length})
                  </span>
                )}
                <button
                  onClick={() => copyToClipboard(msg.content)}
                  className="flex items-center gap-1 hover:text-slate-300"
                  title="Copiar respuesta"
                >
                  <Copy className="h-2.5 w-2.5" /> Copiar
                </button>
              </div>
            )}
          </div>
        ))}

        {/* Live streaming agent turn */}
        {isRunning && (
          <div className="mx-auto max-w-3xl space-y-2 rounded-2xl border border-indigo-500/40 bg-surface p-4">
            <div className="flex items-center gap-2 text-xs text-indigo-300">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="font-medium">{liveStatus || 'Ejecutando Yarbiz AI…'}</span>
            </div>
            {livePlan.length > 0 && <PlanCard plan={livePlan} />}
            {liveToolCalls.length > 0 && (
              <div className="space-y-1.5">
                {liveToolCalls.map((t) => (
                  <ToolCallCard key={t.id} evt={t} />
                ))}
              </div>
            )}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div className="border-t border-border bg-surface/90 p-2.5 sm:p-3 safe-bottom">
        <div className="mx-auto max-w-3xl space-y-2">
          {/* Mode bar + quick auto-fix */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-canvas p-0.5 border border-border">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'build', label: 'Construir' },
                  { id: 'chat', label: 'Chat' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => onChangeMode(m.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                    agentMode === m.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {previewErrorsCount > 0 && !isRunning && (
              <button
                onClick={onFixPreviewErrors}
                className="flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-[11px] font-medium text-red-200 hover:bg-red-500/25"
              >
                <AlertCircle className="h-3.5 w-3.5" />
                Corregir {previewErrorsCount} error(es)
              </button>
            )}
          </div>

          <div className="flex items-end gap-2 rounded-2xl border border-border bg-canvas p-2 focus-within:border-indigo-500/70">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="Ej: Hazme una app de gastos con gráficas y súbela a GitHub…"
              rows={Math.min(5, Math.max(1, input.split('\n').length))}
              className="flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none"
            />
            {isRunning ? (
              <button
                onClick={onStop}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-600 text-white hover:bg-red-500"
                title="Detener"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                onClick={handleSubmit}
                disabled={!input.trim()}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:opacity-40"
                title="Enviar prompt"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
