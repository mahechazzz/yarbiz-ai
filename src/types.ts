export type ProviderKind = 'gemini' | 'openrouter' | 'mistral' | 'sambanova' | 'custom';

export interface ProviderConfig {
  id: string;
  name: string;
  kind: ProviderKind;
  enabled: boolean;
  priority: number; // lower = tried first
  baseUrl: string;
  apiKey: string;
  models: string[]; // ordered fallback models
  selectedModel?: string;
  isFreeFriendly?: boolean;
  notes?: string;
  // runtime health state (not always persisted as permanent)
  health?: ProviderHealth;
}

export interface ProviderHealth {
  status: 'unknown' | 'ok' | 'rate_limit' | 'billing' | 'auth' | 'error' | 'no_key';
  lastChecked?: number;
  lastError?: string;
  cooldownUntil?: number;
  latencyMs?: number;
  successCount: number;
  errorCount: number;
  lastModel?: string;
}

export type RotationStrategy = 'priority' | 'round_robin' | 'smart_task';

export interface RotationSettings {
  strategy: RotationStrategy;
  maxRetriesPerProvider: number;
  cooldownRateLimitSec: number;
  cooldownBillingSec: number;
  autoDiscoverFreeModels: boolean;
  temperature: number;
  maxTokens: number;
  systemPromptExtra: string;
}

export interface GitHubConfig {
  token: string;
  username: string;
  defaultRepoVisibility: 'public' | 'private';
  syncGistId?: string;
}

export interface AccountConfig {
  username: string;
  passphrase: string; // used locally to encrypt/decrypt sync payload
  autoSync: boolean;
  includeApiKeysInSync: boolean;
  lastSyncAt?: number;
  deviceId: string;
  deviceName: string;
  pairedDevices?: { id: string; name: string; pairedAt: number }[];
}

export interface ProjectFile {
  path: string;
  content: string;
  updatedAt: number;
}

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string;
  files: Record<string, ProjectFile>;
  localPath?: string; // absolute folder path on PC Desktop when linked
  githubRepo?: string; // e.g. "mahechazzz/mi-app"
  githubPagesUrl?: string;
  githubBranch?: string;
  createdAt: number;
  updatedAt: number;
}

export interface PlanStep {
  id: string;
  title: string;
  status: 'pending' | 'running' | 'done' | 'error';
}

export interface ToolCallEvent {
  id: string;
  tool: string;
  args: Record<string, unknown>;
  status: 'running' | 'ok' | 'error';
  result?: string;
  error?: string;
  durationMs?: number;
  timestamp: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  provider?: string;
  model?: string;
  latencyMs?: number;
  rotatedFrom?: string[];
  toolCalls?: ToolCallEvent[];
  plan?: PlanStep[];
  error?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  projectId: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface PreviewConsoleEntry {
  level: 'log' | 'warn' | 'error' | 'info';
  message: string;
  timestamp: number;
}

export interface AppSettings {
  providers: ProviderConfig[];
  rotation: RotationSettings;
  github: GitHubConfig;
  account: AccountConfig;
  agentMode: 'auto' | 'build' | 'chat';
  autoRunTools: boolean;
  autoFixPreviewErrors: boolean;
  maxAgentSteps: number;
}

export interface SyncPayload {
  version: number;
  exportedAt: number;
  accountUsername: string;
  deviceId: string;
  deviceName: string;
  conversations: Conversation[];
  projects: Project[];
  rotation?: RotationSettings;
  providersNoKeys?: Omit<ProviderConfig, 'apiKey' | 'health'>[];
  apiKeys?: Record<string, string>;
  githubToken?: string;
  githubUsername?: string;
}

export type ActiveMobileTab = 'chat' | 'preview' | 'code' | 'files';

export interface ElectronAPI {
  isElectron: boolean;
  getInfo: () => Promise<{ isElectron: boolean; platform: string; version: string; workspaceDir: string; userDataDir?: string }>;
  pickWorkspace: () => Promise<string | null>;
  pickProjectFolder: () => Promise<{
    path: string;
    name: string;
    files: Record<string, string>;
    totalFound: number;
    loadedCount: number;
  } | null>;
  openWorkspace: (projectRef?: string) => Promise<{ ok: boolean; path: string }>;
  fsList: (projectRef?: string) => Promise<{ path: string; size: number; modified: number }[]>;
  fsRead: (projectRef: string | undefined, relPath: string) => Promise<string>;
  fsWrite: (projectRef: string | undefined, relPath: string, content: string) => Promise<{ ok: boolean; fullPath: string }>;
  fsDelete: (projectRef: string | undefined, relPath: string) => Promise<{ ok: boolean }>;
  exec: (command: string, projectRef?: string, timeoutMs?: number) => Promise<{
    ok: boolean;
    exitCode: number;
    stdout: string;
    stderr: string;
    cwd: string;
  }>;
  netFetch: (url: string, options?: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number }) => Promise<{
    ok: boolean;
    status: number;
    statusText: string;
    headers: Record<string, string>;
    body: string;
  }>;
  secretsSave: (json: string) => Promise<{ ok: boolean; encrypted?: boolean; error?: string }>;
  secretsLoad: () => Promise<string | null>;
  openExternal: (url: string) => Promise<void>;
  downloadAndInstallUpdate: (url: string, filename: string) => Promise<{ ok: boolean; path?: string; error?: string }>;
  onUpdateProgress: (cb: (data: { received: number; total: number; percent: number }) => void) => () => void;
}

declare global {
  interface Window {
    yarbizDesktop?: ElectronAPI;
  }
}
