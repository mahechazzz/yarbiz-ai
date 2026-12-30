import type { ProviderConfig, ProviderHealth, RotationSettings } from '../types';
import { unifiedFetch } from './platform';

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMResponse {
  text: string;
  providerId: string;
  providerName: string;
  model: string;
  latencyMs: number;
  rotatedFrom: string[];
  rawUsage?: { promptTokens?: number; completionTokens?: number };
}

type ProviderErrorKind = 'rate_limit' | 'billing' | 'auth' | 'not_found' | 'server' | 'network';

class ProviderCallError extends Error {
  kind: ProviderErrorKind;
  status: number;
  constructor(message: string, kind: ProviderErrorKind, status: number) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

let roundRobinIndex = 0;

function classifyError(status: number, body: string): ProviderErrorKind {
  const lower = body.toLowerCase();
  if (status === 402 || lower.includes('insufficient') || lower.includes('credit') || lower.includes('payment required') || lower.includes('billing')) {
    return 'billing';
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many requests') || lower.includes('quota')) {
    return 'rate_limit';
  }
  if (status === 401 || status === 403 || lower.includes('invalid api key') || lower.includes('unauthorized')) {
    return 'auth';
  }
  if (status === 404 || lower.includes('not found') || lower.includes('does not exist') || lower.includes('decommissioned')) {
    return 'not_found';
  }
  if (status === 0) return 'network';
  return 'server';
}

function isCodingOrBuildTask(messages: LLMMessage[]): boolean {
  const last = [...messages].reverse().find((m) => m.role === 'user')?.content?.toLowerCase() || '';
  return /(código|codigo|code|app|html|css|js|javascript|react|web|página|pagina|fix|error|bug|github|api|script|archivo|archivo)/.test(last);
}

export function selectProviderOrder(
  providers: ProviderConfig[],
  rotation: RotationSettings,
  messages: LLMMessage[]
): ProviderConfig[] {
  const now = Date.now();
  const eligible = providers.filter((p) => p.enabled && p.apiKey.trim().length > 0);
  if (eligible.length === 0) return [];

  // Separate healthy vs on cooldown (still keep cooldown ones at the end as last resort!)
  const ready = eligible.filter((p) => !p.health?.cooldownUntil || p.health.cooldownUntil <= now);
  const cooling = eligible
    .filter((p) => p.health?.cooldownUntil && p.health.cooldownUntil > now)
    .sort((a, b) => (a.health?.cooldownUntil || 0) - (b.health?.cooldownUntil || 0));

  let orderedReady = [...ready];

  if (rotation.strategy === 'round_robin' && orderedReady.length > 1) {
    const start = roundRobinIndex % orderedReady.length;
    roundRobinIndex = (roundRobinIndex + 1) % orderedReady.length;
    orderedReady = [...orderedReady.slice(start), ...orderedReady.slice(0, start)];
  } else if (rotation.strategy === 'smart_task' && orderedReady.length > 1) {
    const coding = isCodingOrBuildTask(messages);
    orderedReady.sort((a, b) => {
      if (coding) {
        const score = (p: ProviderConfig) =>
          p.kind === 'gemini' ? 1 : p.kind === 'mistral' ? 2 : p.kind === 'openrouter' ? 3 : 4;
        return score(a) - score(b);
      }
      return (a.health?.latencyMs || 9999) - (b.health?.latencyMs || 9999);
    });
  } else {
    orderedReady.sort((a, b) => a.priority - b.priority);
  }

  return [...orderedReady, ...cooling];
}

async function callGemini(
  provider: ProviderConfig,
  model: string,
  messages: LLMMessage[],
  rotation: RotationSettings
): Promise<{ text: string; usage?: { promptTokens?: number; completionTokens?: number } }> {
  const systemText = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n');

  const contents = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));

  // Ensure Gemini receives at least one user message
  if (contents.length === 0) {
    contents.push({ role: 'user', parts: [{ text: 'Hola' }] });
  }

  const cleanModel = model.replace(/^models\//, '');
  const base = provider.baseUrl.replace(/\/+$/, '');
  const url = `${base}/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(provider.apiKey.trim())}`;

  const payload: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: rotation.temperature,
      maxOutputTokens: rotation.maxTokens,
    },
  };
  if (systemText) {
    payload.systemInstruction = { parts: [{ text: systemText }] };
  }

  const res = await unifiedFetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    timeoutMs: 90000,
  });

  if (!res.ok) {
    throw new ProviderCallError(
      `Gemini (${res.status}): ${res.body.slice(0, 260) || res.statusText}`,
      classifyError(res.status, res.body),
      res.status
    );
  }

  const data = JSON.parse(res.body);
  const parts: Array<{ text?: string; thought?: boolean }> =
    data?.candidates?.[0]?.content?.parts || [];
  const visible = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text)
    .join('');

  if (!visible) {
    const reason = data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || 'Respuesta vacía';
    throw new ProviderCallError(`Gemini respondió vacío (${reason})`, 'server', 200);
  }

  return {
    text: visible,
    usage: {
      promptTokens: data?.usageMetadata?.promptTokenCount,
      completionTokens: data?.usageMetadata?.candidatesTokenCount,
    },
  };
}

async function callOpenAICompatible(
  provider: ProviderConfig,
  model: string,
  messages: LLMMessage[],
  rotation: RotationSettings
): Promise<{ text: string; usage?: { promptTokens?: number; completionTokens?: number } }> {
  const base = provider.baseUrl.replace(/\/+$/, '');
  const url = `${base}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${provider.apiKey.trim()}`,
  };
  if (provider.kind === 'openrouter') {
    headers['HTTP-Referer'] = 'https://github.com/mahechazzz/yarbiz-ai';
    headers['X-Title'] = 'Yarbiz AI';
  }

  const body = JSON.stringify({
    model,
    messages,
    temperature: rotation.temperature,
    max_tokens: rotation.maxTokens,
  });

  const res = await unifiedFetch(url, {
    method: 'POST',
    headers,
    body,
    timeoutMs: 90000,
  });

  if (!res.ok) {
    throw new ProviderCallError(
      `${provider.name} (${res.status}): ${res.body.slice(0, 260) || res.statusText}`,
      classifyError(res.status, res.body),
      res.status
    );
  }

  const data = JSON.parse(res.body);
  const content = data?.choices?.[0]?.message?.content;
  const text = Array.isArray(content)
    ? content.map((c: { text?: string }) => c?.text || '').join('')
    : String(content || '');

  if (!text.trim()) {
    throw new ProviderCallError(`${provider.name} devolvió respuesta vacía`, 'server', 200);
  }

  return {
    text,
    usage: {
      promptTokens: data?.usage?.prompt_tokens,
      completionTokens: data?.usage?.completion_tokens,
    },
  };
}

export async function generateWithRotation(params: {
  providers: ProviderConfig[];
  rotation: RotationSettings;
  messages: LLMMessage[];
  onProviderUpdate?: (providerId: string, patch: Partial<ProviderHealth>) => void;
  onRotationEvent?: (message: string) => void;
}): Promise<LLMResponse> {
  const { providers, rotation, messages, onProviderUpdate, onRotationEvent } = params;
  const order = selectProviderOrder(providers, rotation, messages);

  if (order.length === 0) {
    throw new Error(
      'No hay ningún proveedor de IA activo con API key. Abre Ajustes → Proveedores de IA y añade tus claves (Gemini, OpenRouter, Mistral o SambaNova).'
    );
  }

  const rotatedFrom: string[] = [];
  const errors: string[] = [];

  for (const provider of order) {
    // Build model candidate list (selectedModel first, then fallbacks)
    const modelList = Array.from(
      new Set([provider.selectedModel, ...provider.models].filter((m): m is string => Boolean(m && m.trim())))
    ).slice(0, Math.max(1, rotation.maxRetriesPerProvider));

    for (const model of modelList) {
      const start = performance.now();
      try {
        onRotationEvent?.(`Consultando ${provider.name} (${model})…`);
        const out =
          provider.kind === 'gemini'
            ? await callGemini(provider, model, messages, rotation)
            : await callOpenAICompatible(provider, model, messages, rotation);

        const latencyMs = Math.round(performance.now() - start);
        onProviderUpdate?.(provider.id, {
          status: 'ok',
          lastChecked: Date.now(),
          lastError: undefined,
          cooldownUntil: undefined,
          latencyMs,
          lastModel: model,
          successCount: (provider.health?.successCount || 0) + 1,
        });

        return {
          text: out.text,
          providerId: provider.id,
          providerName: provider.name,
          model,
          latencyMs,
          rotatedFrom,
          rawUsage: out.usage,
        };
      } catch (err) {
        const latencyMs = Math.round(performance.now() - start);
        const msg = err instanceof Error ? err.message : String(err);
        const kind: ProviderErrorKind = err instanceof ProviderCallError ? err.kind : 'server';
        errors.push(`${provider.name}/${model}: ${msg}`);
        rotatedFrom.push(`${provider.name} (${model})`);

        // Compute smart cooldown
        let cooldownMs = 0;
        let status: NonNullable<ProviderConfig['health']>['status'] = 'error';
        if (kind === 'billing') {
          cooldownMs = rotation.cooldownBillingSec * 1000;
          status = 'billing';
        } else if (kind === 'rate_limit') {
          cooldownMs = rotation.cooldownRateLimitSec * 1000;
          status = 'rate_limit';
        } else if (kind === 'auth') {
          cooldownMs = 600 * 1000;
          status = 'auth';
        }

        onProviderUpdate?.(provider.id, {
          status,
          lastChecked: Date.now(),
          lastError: msg.slice(0, 220),
          cooldownUntil: cooldownMs > 0 ? Date.now() + cooldownMs : undefined,
          latencyMs,
          errorCount: (provider.health?.errorCount || 0) + 1,
        });

        onRotationEvent?.(`Rotando desde ${provider.name} (${kind}) → siguiente modelo/IA…`);

        // If auth or billing error, skip remaining models of this provider immediately!
        if (kind === 'auth' || kind === 'billing') {
          break;
        }
      }
    }
  }

  throw new Error(
    `Todas las IAs fallaron en esta solicitud:\n${errors.map((e) => `• ${e}`).join('\n')}`
  );
}

export async function discoverModels(provider: ProviderConfig): Promise<string[]> {
  if (!provider.apiKey.trim()) return provider.models;
  const base = provider.baseUrl.replace(/\/+$/, '');

  if (provider.kind === 'gemini') {
    const res = await unifiedFetch(`${base}/models?key=${encodeURIComponent(provider.apiKey.trim())}`, {
      method: 'GET',
      timeoutMs: 20000,
    });
    if (!res.ok) throw new Error(`Gemini models HTTP ${res.status}`);
    const data = JSON.parse(res.body);
    const list: string[] = (data.models || [])
      .filter((m: { supportedGenerationMethods?: string[]; name?: string }) =>
        m.supportedGenerationMethods?.includes('generateContent') &&
        !m.name?.includes('tts') &&
        !m.name?.includes('image')
      )
      .map((m: { name: string }) => m.name.replace(/^models\//, ''));
    return list.slice(0, 25);
  }

  const res = await unifiedFetch(`${base}/models`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${provider.apiKey.trim()}` },
    timeoutMs: 20000,
  });
  if (!res.ok) throw new Error(`${provider.name} models HTTP ${res.status}`);
  const data = JSON.parse(res.body);
  const all: string[] = (data.data || []).map((m: { id: string }) => m.id).filter(Boolean);

  if (provider.kind === 'openrouter') {
    const free = all.filter((id) => id.endsWith(':free'));
    return free.length > 0 ? free.slice(0, 25) : all.slice(0, 25);
  }
  return all.slice(0, 25);
}

export async function testProviderConnection(
  provider: ProviderConfig,
  rotation: RotationSettings
): Promise<{ ok: boolean; latencyMs: number; model: string; status: NonNullable<ProviderConfig['health']>['status']; message: string }> {
  if (!provider.apiKey.trim()) {
    return {
      ok: false,
      latencyMs: 0,
      model: '',
      status: 'no_key',
      message: 'Sin API key configurada',
    };
  }
  const model = provider.selectedModel || provider.models[0] || '';
  const start = performance.now();
  try {
    const testMessages: LLMMessage[] = [{ role: 'user', content: 'Responde únicamente con la palabra: OK' }];
    const testRot: RotationSettings = { ...rotation, maxTokens: 120, temperature: 0 };
    const out =
      provider.kind === 'gemini'
        ? await callGemini(provider, model, testMessages, testRot)
        : await callOpenAICompatible(provider, model, testMessages, testRot);
    return {
      ok: true,
      latencyMs: Math.round(performance.now() - start),
      model,
      status: 'ok',
      message: out.text.trim().slice(0, 60),
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const kind: ProviderErrorKind = err instanceof ProviderCallError ? err.kind : 'server';
    const status: NonNullable<ProviderConfig['health']>['status'] =
      kind === 'billing' ? 'billing' : kind === 'rate_limit' ? 'rate_limit' : kind === 'auth' ? 'auth' : 'error';
    return {
      ok: false,
      latencyMs,
      model,
      status,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
