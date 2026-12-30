import type {
  AppSettings,
  ChatMessage,
  PlanStep,
  Project,
  ProviderHealth,
  ToolCallEvent,
} from '../types';
import { generateWithRotation, type LLMMessage } from './aiRouter';
import { generateId } from './crypto';
import {
  createGitHubRepo,
  enableGitHubPages,
  listGitHubRepos,
  pushFilesToRepo,
  readRepoFile,
} from './github';
import { isElectron, unifiedFetch } from './platform';

interface ParsedToolCall {
  tool: string;
  args: Record<string, unknown>;
}

export interface AgentRunCallbacks {
  onStatus: (text: string) => void;
  onPlanUpdate: (plan: PlanStep[]) => void;
  onToolEvent: (event: ToolCallEvent) => void;
  onProjectUpdate: (project: Project) => void;
  onProviderUpdate: (providerId: string, patch: Partial<ProviderHealth>) => void;
  onPreviewNeeded: () => void;
}

export interface AgentRunResult {
  finalText: string;
  providerName: string;
  model: string;
  latencyMs: number;
  rotatedFrom: string[];
  toolCalls: ToolCallEvent[];
  plan: PlanStep[];
  updatedProject: Project;
}

const TOOL_SPEC = `
HERRAMIENTAS DISPONIBLES (invoca una o varias por turno usando exactamente etiquetas <tool_call>{JSON}</tool_call>):

1. create_plan:
   {"tool":"create_plan","args":{"steps":["Paso 1","Paso 2","Paso 3"]}}
2. write_file (crea o sobrescribe archivo en el proyecto; también lo escribe en disco en PC):
   {"tool":"write_file","args":{"path":"index.html","content":"<!doctype html>..."}}
3. patch_file (reemplaza texto exacto en un archivo existente):
   {"tool":"patch_file","args":{"path":"app.js","target":"texto viejo","replacement":"texto nuevo"}}
4. read_file:
   {"tool":"read_file","args":{"path":"index.html"}}
5. list_files:
   {"tool":"list_files","args":{}}
6. delete_file:
   {"tool":"delete_file","args":{"path":"viejo.js"}}
7. run_command (ejecuta comando en terminal real en PC Windows/Electron):
   {"tool":"run_command","args":{"command":"dir"}}
8. github_list_repos:
   {"tool":"github_list_repos","args":{}}
9. github_create_repo:
   {"tool":"github_create_repo","args":{"name":"mi-app","description":"App creada con Yarbiz AI","private":false}}
10. github_push_files (sube todos los archivos del proyecto actual al repo):
    {"tool":"github_push_files","args":{"repo":"usuario/mi-app","message":"Deploy desde Yarbiz AI"}}
11. github_enable_pages (activa GitHub Pages y devuelve la URL pública):
    {"tool":"github_enable_pages","args":{"repo":"usuario/mi-app"}}
12. github_read_file:
    {"tool":"github_read_file","args":{"repo":"usuario/mi-app","path":"README.md"}}
13. fetch_url (lee texto de una URL pública):
    {"tool":"fetch_url","args":{"url":"https://..."}}

REGLAS CRÍTICAS:
- Para responder preguntas simples, responde directamente en español SIN usar <tool_call>.
- Cuando el usuario te pida crear una app, página web, juego, dashboard, herramienta o subir archivos a GitHub, ACTÚA de forma autónoma:
  1. Primero llama a create_plan.
  2. Luego crea TODOS los archivos necesarios con write_file (completos, sin placeholders ni "// TODO", con diseño moderno, responsive PC y celular, buen contraste, animaciones suaves y JS funcional).
  3. Prefiere crear \`index.html\` autocontenido (o \`index.html\` + \`styles.css\` + \`app.js\`) para que la vista previa en vivo funcione al instante tanto en PC como en Android!
  4. Si el usuario pide subirlo o publicarlo en GitHub (y hay token configurado), usa github_create_repo -> github_push_files -> github_enable_pages y comparte las URLs finales.
  5. Cuando termines TODAS las herramientas, NO incluyas más <tool_call>: responde en español con un resumen claro, profesional y directo de lo que construiste y cualquier enlace generado.
- Nunca inventes ni expongas claves API o tokens en el código generado.
- Asegúrate de escapar correctamente el JSON dentro de <tool_call>...</tool_call>.
`;

function buildSystemPrompt(settings: AppSettings, project: Project, previewErrors: string[]): string {
  const fileNames = Object.keys(project.files);
  const envInfo = isElectron()
    ? 'Entorno actual: PC Desktop Windows (.exe) con acceso real a sistema de archivos y terminal PowerShell.'
    : 'Entorno actual: Móvil Android / Navegador Web (workspace virtual + vista previa en vivo + GitHub API).';
  const ghInfo = settings.github.token
    ? `GitHub conectado: SÍ (usuario: ${settings.github.username || 'desconocido'}, visibilidad por defecto: ${settings.github.defaultRepoVisibility}).`
    : 'GitHub conectado: NO (pide al usuario añadir su token en Ajustes si quiere subir repositorios).';

  let modeNote = '';
  if (settings.agentMode === 'chat') {
    modeNote = 'Modo actual: CHAT (solo responde preguntas, evita modificar archivos salvo que el usuario lo pida explícitamente).';
  } else if (settings.agentMode === 'build') {
    modeNote = 'Modo actual: CONSTRUIR APP (siempre diseña y escribe código completo y funcional listo para vista previa y deploy).';
  } else {
    modeNote = 'Modo actual: AUTO (decide inteligentemente si responder directo o ejecutar herramientas autónomas).';
  }

  const errBlock =
    previewErrors.length > 0
      ? `\nERRORES DETECTADOS EN LA CONSOLA DE VISTA PREVIA:\n${previewErrors.slice(-5).map((e) => `- ${e}`).join('\n')}\n`
      : '';

  return [
    'Eres Yarbiz AI, un agente autónomo de ingeniería de software y creación de apps al nivel de Antigravity, Claude Code y Codex.',
    'Hablas en español claro, directo y profesional.',
    envInfo,
    ghInfo,
    modeNote,
    `Proyecto activo: "${project.name}" (slug: ${project.slug})${project.githubRepo ? ` | Repo GitHub: ${project.githubRepo}` : ''}${project.githubPagesUrl ? ` | Pages: ${project.githubPagesUrl}` : ''}`,
    `Archivos en el proyecto (${fileNames.length}): ${fileNames.length ? fileNames.join(', ') : '(vacío)'}`,
    errBlock,
    TOOL_SPEC,
    settings.rotation.systemPromptExtra ? `Instrucciones extra del usuario:\n${settings.rotation.systemPromptExtra}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function extractToolCalls(raw: string): { calls: ParsedToolCall[]; cleanText: string } {
  const calls: ParsedToolCall[] = [];
  const regex = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    let payload = match[1].trim();
    // Strip accidental ```json fences inside <tool_call>
    payload = payload.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    try {
      const obj = JSON.parse(payload);
      if (obj && typeof obj.tool === 'string') {
        calls.push({ tool: obj.tool, args: (obj.args && typeof obj.args === 'object' ? obj.args : {}) });
      }
    } catch {
      // Fallback: ignore unparseable tool block safely
    }
  }

  const cleanText = raw.replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, '').trim();
  return { calls, cleanText };
}

function summarizeResult(res: unknown): string {
  const str = typeof res === 'string' ? res : JSON.stringify(res);
  return str.length > 3500 ? `${str.slice(0, 3500)}\n…[recortado]` : str;
}

async function executeTool(
  call: ParsedToolCall,
  settings: AppSettings,
  project: Project,
  planRef: { current: PlanStep[] },
  callbacks: AgentRunCallbacks
): Promise<{ output: string; projectChanged: boolean; shouldPreview: boolean }> {
  const a = call.args || {};

  switch (call.tool) {
    case 'create_plan': {
      const rawSteps = Array.isArray(a.steps) ? a.steps : [];
      planRef.current = rawSteps.map((s, i) => ({
        id: `step_${i}`,
        title: String(s),
        status: i === 0 ? 'running' : 'pending',
      }));
      callbacks.onPlanUpdate([...planRef.current]);
      return {
        output: `Plan creado con ${planRef.current.length} pasos.`,
        projectChanged: false,
        shouldPreview: false,
      };
    }

    case 'list_files': {
      const files = Object.keys(project.files);
      return {
        output: files.length ? files.join('\n') : 'El proyecto está vacío (0 archivos).',
        projectChanged: false,
        shouldPreview: false,
      };
    }

    case 'read_file': {
      const p = String(a.path || '').replace(/^\/+/, '');
      const found = project.files[p];
      if (found) {
        return { output: found.content.slice(0, 12000), projectChanged: false, shouldPreview: false };
      }
      if (isElectron() && window.yarbizDesktop?.fsRead) {
        const content = await window.yarbizDesktop.fsRead((project.localPath || project.slug), p);
        return { output: content.slice(0, 12000), projectChanged: false, shouldPreview: false };
      }
      throw new Error(`Archivo "${p}" no encontrado.`);
    }

    case 'write_file': {
      const p = String(a.path || '').replace(/^\/+/, '').replace(/\\/g, '/');
      if (!p) throw new Error('Falta "path" en write_file.');
      const content = String(a.content ?? '');
      project.files = {
        ...project.files,
        [p]: { path: p, content, updatedAt: Date.now() },
      };
      project.updatedAt = Date.now();
      if (isElectron() && window.yarbizDesktop?.fsWrite) {
        await window.yarbizDesktop.fsWrite((project.localPath || project.slug), p, content);
      }
      callbacks.onProjectUpdate({ ...project });
      const isWeb = /\.(html?|css|js|svg)$/i.test(p);
      if (isWeb) callbacks.onPreviewNeeded();
      return {
        output: `Archivo guardado: ${p} (${content.length} caracteres).`,
        projectChanged: true,
        shouldPreview: isWeb,
      };
    }

    case 'patch_file': {
      const p = String(a.path || '').replace(/^\/+/, '');
      const target = String(a.target ?? '');
      const replacement = String(a.replacement ?? '');
      const file = project.files[p];
      if (!file) throw new Error(`Archivo "${p}" no existe.`);
      if (!target || !file.content.includes(target)) {
        throw new Error(`No se encontró el fragmento exacto en "${p}". Usa read_file primero.`);
      }
      const updated = file.content.replace(target, replacement);
      project.files = {
        ...project.files,
        [p]: { ...file, content: updated, updatedAt: Date.now() },
      };
      project.updatedAt = Date.now();
      if (isElectron() && window.yarbizDesktop?.fsWrite) {
        await window.yarbizDesktop.fsWrite((project.localPath || project.slug), p, updated);
      }
      callbacks.onProjectUpdate({ ...project });
      callbacks.onPreviewNeeded();
      return { output: `Archivo actualizado: ${p}.`, projectChanged: true, shouldPreview: true };
    }

    case 'delete_file': {
      const p = String(a.path || '').replace(/^\/+/, '');
      const next = { ...project.files };
      delete next[p];
      project.files = next;
      project.updatedAt = Date.now();
      if (isElectron() && window.yarbizDesktop?.fsDelete) {
        await window.yarbizDesktop.fsDelete((project.localPath || project.slug), p);
      }
      callbacks.onProjectUpdate({ ...project });
      return { output: `Archivo eliminado: ${p}.`, projectChanged: true, shouldPreview: false };
    }

    case 'run_command': {
      const cmd = String(a.command || '').trim();
      if (!cmd) throw new Error('Comando vacío.');
      if (!isElectron() || !window.yarbizDesktop?.exec) {
        return {
          output: 'Terminal nativa solo disponible en la app de PC Windows (.exe). En móvil/web puedes usar la vista previa en vivo y GitHub API.',
          projectChanged: false,
          shouldPreview: false,
        };
      }
      const res = await window.yarbizDesktop.exec(cmd, (project.localPath || project.slug), 60000);
      return {
        output: `exit=${res.exitCode}\nstdout:\n${res.stdout}\n${res.stderr ? `stderr:\n${res.stderr}` : ''}`,
        projectChanged: false,
        shouldPreview: false,
      };
    }

    case 'github_list_repos': {
      if (!settings.github.token) throw new Error('No hay token de GitHub configurado en Ajustes.');
      const repos = await listGitHubRepos(settings.github.token, 20);
      return {
        output: repos.map((r) => `${r.full_name} (${r.private ? 'privado' : 'público'}) — ${r.html_url}`).join('\n'),
        projectChanged: false,
        shouldPreview: false,
      };
    }

    case 'github_create_repo': {
      if (!settings.github.token) throw new Error('No hay token de GitHub configurado en Ajustes.');
      const name = String(a.name || project.slug).replace(/[^a-zA-Z0-9._-]/g, '-');
      const repo = await createGitHubRepo(settings.github.token, {
        name,
        description: String(a.description || project.description || 'Creado con Yarbiz AI'),
        isPrivate: typeof a.private === 'boolean' ? a.private : settings.github.defaultRepoVisibility === 'private',
        autoInit: true,
      });
      project.githubRepo = repo.full_name;
      project.githubBranch = repo.default_branch;
      project.updatedAt = Date.now();
      callbacks.onProjectUpdate({ ...project });
      return {
        output: `Repositorio creado: ${repo.full_name}\nURL: ${repo.html_url}\nRama: ${repo.default_branch}`,
        projectChanged: true,
        shouldPreview: false,
      };
    }

    case 'github_push_files': {
      if (!settings.github.token) throw new Error('No hay token de GitHub configurado en Ajustes.');
      const fullName = String(a.repo || project.githubRepo || '').trim();
      if (!fullName || !fullName.includes('/')) {
        throw new Error('Especifica "repo" en formato usuario/nombre o créalo primero con github_create_repo.');
      }
      const filesMap: Record<string, string> = {};
      for (const [k, v] of Object.entries(project.files)) filesMap[k] = v.content;
      const result = await pushFilesToRepo(
        settings.github.token,
        fullName,
        filesMap,
        String(a.message || `Actualización desde Yarbiz AI (${project.name})`),
        project.githubBranch
      );
      project.githubRepo = fullName;
      project.githubBranch = result.branch;
      project.updatedAt = Date.now();
      callbacks.onProjectUpdate({ ...project });
      return {
        output: `Subidos ${result.fileCount} archivo(s) a ${fullName} (rama ${result.branch}, commit ${result.commitSha.slice(0, 7)})\nURL: ${result.url}`,
        projectChanged: true,
        shouldPreview: false,
      };
    }

    case 'github_enable_pages': {
      if (!settings.github.token) throw new Error('No hay token de GitHub configurado en Ajustes.');
      const fullName = String(a.repo || project.githubRepo || '').trim();
      if (!fullName) throw new Error('Falta "repo".');
      const pages = await enableGitHubPages(settings.github.token, fullName, project.githubBranch || 'main');
      project.githubPagesUrl = pages.htmlUrl;
      project.updatedAt = Date.now();
      callbacks.onProjectUpdate({ ...project });
      return {
        output: `GitHub Pages activo (${pages.status}): ${pages.htmlUrl}`,
        projectChanged: true,
        shouldPreview: false,
      };
    }

    case 'github_read_file': {
      if (!settings.github.token) throw new Error('No hay token de GitHub configurado en Ajustes.');
      const fullName = String(a.repo || project.githubRepo || '').trim();
      const fp = String(a.path || '');
      const content = await readRepoFile(settings.github.token, fullName, fp);
      return { output: content.slice(0, 12000), projectChanged: false, shouldPreview: false };
    }

    case 'fetch_url': {
      const url = String(a.url || '');
      if (!/^https?:\/\//i.test(url)) throw new Error('URL inválida.');
      const res = await unifiedFetch(url, { method: 'GET', timeoutMs: 20000 });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      const text = res.body.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      return { output: text.slice(0, 5000), projectChanged: false, shouldPreview: false };
    }

    default:
      throw new Error(`Herramienta desconocida: ${call.tool}`);
  }
}

export async function runAgentTurn(params: {
  settings: AppSettings;
  history: ChatMessage[];
  userPrompt: string;
  project: Project;
  previewErrors: string[];
  callbacks: AgentRunCallbacks;
}): Promise<AgentRunResult> {
  const { settings, history, userPrompt, previewErrors, callbacks } = params;
  const project: Project = { ...params.project, files: { ...params.project.files } };
  const planRef: { current: PlanStep[] } = { current: [] };
  const allToolCalls: ToolCallEvent[] = [];
  const allRotatedFrom: string[] = [];

  // Keep recent context compact so free tiers never overflow
  const recentMessages: LLMMessage[] = history
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-14)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: m.content.slice(0, 4000),
    }));

  const loopMessages: LLMMessage[] = [
    { role: 'system', content: buildSystemPrompt(settings, project, previewErrors) },
    ...recentMessages,
    { role: 'user', content: userPrompt },
  ];

  let lastProviderName = '';
  let lastModel = '';
  let totalLatency = 0;
  let finalText = '';
  const maxSteps = Math.max(1, Math.min(settings.maxAgentSteps || 8, 12));

  for (let step = 0; step < maxSteps; step++) {
    callbacks.onStatus(step === 0 ? 'Pensando…' : `Ejecutando paso autónomo ${step + 1}/${maxSteps}…`);

    const resp = await generateWithRotation({
      providers: settings.providers,
      rotation: settings.rotation,
      messages: loopMessages,
      onProviderUpdate: callbacks.onProviderUpdate,
      onRotationEvent: (msg) => callbacks.onStatus(msg),
    });

    lastProviderName = resp.providerName;
    lastModel = resp.model;
    totalLatency += resp.latencyMs;
    allRotatedFrom.push(...resp.rotatedFrom);

    const { calls, cleanText } = extractToolCalls(resp.text);

    if (calls.length === 0 || !settings.autoRunTools) {
      finalText = cleanText || resp.text;
      break;
    }

    // Add assistant turn to loop
    loopMessages.push({ role: 'assistant', content: resp.text });

    // Execute requested tool calls sequentially
    const observations: string[] = [];
    for (const call of calls) {
      const evt: ToolCallEvent = {
        id: generateId('tool'),
        tool: call.tool,
        args: call.args,
        status: 'running',
        timestamp: Date.now(),
      };
      allToolCalls.push(evt);
      callbacks.onToolEvent({ ...evt });
      callbacks.onStatus(`Herramienta: ${call.tool}…`);

      const t0 = performance.now();
      try {
        const res = await executeTool(call, settings, project, planRef, callbacks);
        evt.status = 'ok';
        evt.result = summarizeResult(res.output);
        evt.durationMs = Math.round(performance.now() - t0);
        observations.push(`[OK ${call.tool}]\n${evt.result}`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        evt.status = 'error';
        evt.error = msg;
        evt.durationMs = Math.round(performance.now() - t0);
        observations.push(`[ERROR ${call.tool}]\n${msg}`);
      }
      callbacks.onToolEvent({ ...evt });
    }

    // Advance plan checklist smoothly
    if (planRef.current.length > 0) {
      const nextIdx = Math.min(planRef.current.length - 1, Math.floor(((step + 1) / Math.max(1, calls.length)) % planRef.current.length));
      planRef.current = planRef.current.map((s, idx) => ({
        ...s,
        status: idx < nextIdx ? 'done' : idx === nextIdx ? 'running' : s.status,
      }));
      callbacks.onPlanUpdate([...planRef.current]);
    }

    // Refresh system prompt with updated file list
    loopMessages[0] = { role: 'system', content: buildSystemPrompt(settings, project, previewErrors) };
    loopMessages.push({
      role: 'user',
      content: `RESULTADOS DE HERRAMIENTAS:\n\n${observations.join('\n\n')}\n\nContinúa con el siguiente paso si hace falta, o responde al usuario con el resumen final SIN etiquetas <tool_call>.`,
    });

    // If this was the last allowed step, preserve any clean text
    if (step === maxSteps - 1) {
      finalText = cleanText || 'He completado los pasos solicitados. Revisa la vista previa y los archivos generados.';
    }
  }

  // Mark plan steps completed
  if (planRef.current.length > 0) {
    planRef.current = planRef.current.map((s) => ({ ...s, status: 'done' }));
    callbacks.onPlanUpdate([...planRef.current]);
  }

  return {
    finalText,
    providerName: lastProviderName,
    model: lastModel,
    latencyMs: totalLatency,
    rotatedFrom: Array.from(new Set(allRotatedFrom)),
    toolCalls: allToolCalls,
    plan: planRef.current,
    updatedProject: project,
  };
}
