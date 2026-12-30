import type { ProjectFile } from '../types';

const CONSOLE_BRIDGE_SCRIPT = `
<script>
(function () {
  if (window.__yarbizBridge) return;
  window.__yarbizBridge = true;
  function send(level, args) {
    try {
      var text = Array.prototype.map.call(args, function (a) {
        if (typeof a === 'object') {
          try { return JSON.stringify(a); } catch (e) { return String(a); }
        }
        return String(a);
      }).join(' ');
      parent.postMessage({ __yarbizConsole: true, level: level, message: text.slice(0, 1200) }, '*');
    } catch (e) {}
  }
  ['log', 'warn', 'error', 'info'].forEach(function (lvl) {
    var orig = console[lvl];
    console[lvl] = function () {
      send(lvl, arguments);
      if (orig) return orig.apply(console, arguments);
    };
  });
  window.addEventListener('error', function (e) {
    send('error', [(e.message || 'Error') + (e.lineno ? ' (línea ' + e.lineno + ')' : '')]);
  });
  window.addEventListener('unhandledrejection', function (e) {
    send('error', ['Promise rechazada: ' + (e.reason && e.reason.message ? e.reason.message : String(e.reason))]);
  });
})();
</script>
`;

function normalizePath(p: string): string {
  return p.replace(/^\.\//, '').replace(/^\/+/, '').replace(/\\/g, '/');
}

function findFile(files: Record<string, ProjectFile>, refPath: string): ProjectFile | undefined {
  const clean = normalizePath(refPath.split('?')[0].split('#')[0]);
  if (files[clean]) return files[clean];
  const entry = Object.entries(files).find(([k]) => normalizePath(k).toLowerCase() === clean.toLowerCase());
  return entry?.[1];
}

export function buildPreviewHtml(files: Record<string, ProjectFile>, entryFile = 'index.html'): string {
  const htmlFile =
    findFile(files, entryFile) ||
    Object.values(files).find((f) => f.path.toLowerCase().endsWith('.html'));

  if (!htmlFile) {
    const fileList = Object.keys(files);
    return `<!doctype html><html lang="es"><head><meta charset="utf-8"/><style>
      body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0d14;color:#94a3b8;font-family:system-ui,sans-serif;text-align:center;padding:24px;}
      .card{max-width:420px;background:#111622;border:1px solid #242f47;border-radius:16px;padding:28px;}
      h2{color:#e2e8f0;margin:0 0 8px;font-size:18px;}
      p{font-size:13px;line-height:1.5;margin:0;}
      code{color:#818cf8;background:rgba(99,102,241,.14);padding:2px 6px;border-radius:6px;}
    </style></head><body><div class="card">
      <h2>Vista previa lista</h2>
      <p>${
        fileList.length
          ? `Este proyecto tiene ${fileList.length} archivo(s), pero no contiene un <code>index.html</code>.`
          : 'Pide a Yarbiz AI que cree una página web, app, juego o dashboard y aparecerá aquí en vivo.'
      }</p>
    </div></body></html>`;
  }

  let html = htmlFile.content;

  // Inline local <link rel="stylesheet" href="...">
  html = html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi, (match, href) => {
    if (!/rel=["']stylesheet["']/i.test(match)) return match;
    if (/^(https?:|data:|\/\/)/i.test(href)) return match;
    const f = findFile(files, href);
    if (!f) return match;
    return `<style data-inlined="${href}">\n${f.content}\n</style>`;
  });

  // Inline local <script src="..."></script>
  html = html.replace(/<script\b([^>]*)src=["']([^"']+)["']([^>]*)><\/script>/gi, (match, before, src, after) => {
    if (/^(https?:|data:|\/\/)/i.test(src)) return match;
    const f = findFile(files, src);
    if (!f) return match;
    const isModule = /type=["']module["']/i.test(before + after);
    const escaped = f.content.replace(/<\/script>/gi, '<\\/script>');
    return `<script${isModule ? ' type="module"' : ''} data-inlined="${src}">\n${escaped}\n</script>`;
  });

  // Inject console bridge inside <head> or at the start
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (m) => `${m}\n${CONSOLE_BRIDGE_SCRIPT}`);
  } else {
    html = `${CONSOLE_BRIDGE_SCRIPT}\n${html}`;
  }

  return html;
}
