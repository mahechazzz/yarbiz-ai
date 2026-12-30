# Yarbiz AI

Agente autónomo de IA **multi-proveedor** con rotación inteligente, creador de apps/páginas HTML con **vista previa en vivo**, despliegue directo a **GitHub Pages**, terminal/archivos reales en PC, y sincronización **PC ↔ Celular** cifrada con AES-256.

## Descargas (Windows `.exe` & Android `.apk`)

Ve a la pestaña **[Releases](https://github.com/mahechazzz/yarbiz-ai/releases/latest)** de este repositorio para descargar:

- **Windows Portable (`.exe`)**: `YarbizAI-1.0.0-Portable.exe` — ejecutar sin instalar.
- **Windows Instalador (`.exe`)**: `YarbizAI-1.0.0-Setup.exe` — instalador completo con accesos directos.
- **Android (`.apk`)**: `YarbizAI-1.0.0-Android.apk` — instalar en tu celular (habilita *Instalar apps de fuentes desconocidas*).

> Los instaladores se compilan automáticamente mediante **GitHub Actions** en cada actualización del repositorio.

## Características principales

- **Rotación automática de IAs**:
  - **Google Gemini** (`gemini-3-flash-preview`, `gemini-3.1-flash-lite-preview`, `gemini-3.1-pro-preview`, `gemma-4-31b-it`)
  - **OpenRouter** (modelos `:free` y de pago con autodescubrimiento)
  - **Mistral AI** (`codestral-latest`, `mistral-small-2603`, `mistral-medium-latest`, `ministral-8b-latest`)
  - **SambaNova Cloud** (`gpt-oss-120b`, `GLM-5.3`, `MiniMax-M3.1-Flash`, `gemma-4-31B-it`)
  - **Proveedores personalizados** compatibles con OpenAI (Groq, DeepSeek, Ollama, LM Studio, Azure AI Foundry, etc.)
  - Estrategias: *Failover por prioridad*, *Round-Robin* y *Inteligente por tarea*, con cooldown automático ante errores `429` / `402` / `404` / `5xx`.
  - *(Nota: GitHub retiró la API `models.github.ai` el 30 de julio de 2026; tu token de GitHub se usa para repositorios, deploy, GitHub Pages y sincronización privada.)*
- **Agente autónomo con herramientas**:
  - Crea planes paso a paso (`create_plan`).
  - Genera, lee, edita y borra archivos (`write_file`, `patch_file`, `read_file`, `delete_file`).
  - En PC Windows (`.exe`), ejecuta comandos reales en PowerShell (`run_command`) y guarda en tu carpeta local.
  - Crea repositorios, sube archivos y activa **GitHub Pages** automáticamente.
- **Vista previa en vivo + Consola de errores**:
  - Frames responsivos **Escritorio / Tablet / Celular**.
  - Captura errores JavaScript de la vista previa y botón **Corregir con IA** en 1 clic.
  - Exportación rápida a **`.zip`**.
- **Cuenta y emparejamiento PC ↔ Celular (QR)**:
  - Respaldo cifrado **AES-256-GCM** en un **GitHub Gist privado** (0 servidores externos, 100% tuyo).
  - Emparejamiento instantáneo mediante **código QR** o código `YARBIZ1:...`.

## Seguridad

Ninguna API key ni token está incluido en este repositorio ni en los ejecutables `.exe` / `.apk`.
Configura tus claves desde la app en **Ajustes → Proveedores de IA** y **GitHub**. En PC Windows se guardan cifradas mediante **DPAPI** (`safeStorage` de Electron).

## Desarrollo local

```bash
npm install
npm run dev              # Modo web
npm run electron:dev     # Modo escritorio PC
npm run build            # Compilar dist/
npx cap add android      # Añadir proyecto Android
npx cap sync android     # Sincronizar con Android
```
