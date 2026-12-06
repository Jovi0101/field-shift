import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const backend = join(root, "field-shift-backend");
const frontend = join(root, "field-shift-frontend");
const windows = process.platform === "win32";
const python = join(backend, ".venv", windows ? "Scripts" : "bin", windows ? "python.exe" : "python");
const vite = join(frontend, "node_modules", "vite", "bin", "vite.js");

if (!existsSync(python) || !existsSync(vite)) {
  if (!existsSync(python)) console.error("Backend not set up: create field-shift-backend/.venv and install requirements.txt.");
  if (!existsSync(vite)) console.error("Frontend not set up: run npm ci --prefix field-shift-frontend.");
  process.exit(1);
}

const devUrl = "http://127.0.0.1:5173";
const marker = pathToFileURL(join(frontend, "src", "components", "dashboard", "SeasonalOutlook.tsx"));
const markerUrl = devUrl + "/@fs/" + marker.pathname.replace(/^\//, "");
const probe = (url) => fetch(url, { signal: AbortSignal.timeout(3000) });

let foundRunningFrontend = false;
const runningFrontend = await probe(markerUrl).catch(() => null);
if (runningFrontend?.ok && runningFrontend.headers.get("content-type")?.includes("javascript")) {
  const script = await runningFrontend.text().catch(() => "");
  if (script.includes("SeasonalOutlook")) {
    foundRunningFrontend = true;
    const runningBackend = await probe(devUrl + "/api/v1/crops").catch(() => null);
    const crops = await runningBackend?.json().catch(() => null);
    if (runningBackend?.ok && crops !== null) {
      console.log("Field Shift is already running at " + devUrl);
    } else {
      console.error("Field Shift frontend is already running, but its API did not respond. Stop that dev session before restarting.");
      process.exitCode = 1;
    }
  }
}

if (!foundRunningFrontend) startServers();

function startServers() {
  const children = [];
  let stopping = false;
  function stop(code) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) child.kill();
    }
  }

  function start(label, executable, args, cwd) {
    const child = spawn(executable, args, { cwd, stdio: "inherit" });
    children.push(child);
    child.on("error", (error) => {
      console.error(`[${label}] ${error.message}`);
      stop(1);
    });
    child.on("exit", (code) => {
      if (!stopping) console.error(`[${label}] stopped with exit code ${code ?? "unknown"}.`);
      stop(code || 1);
    });
  }

  process.on("SIGINT", () => stop(0));
  process.on("SIGTERM", () => stop(0));
  start("API", python, ["-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "8000"], backend);
  start("Vite", process.execPath, [vite, "--host", "127.0.0.1", "--port", "5173", "--strictPort"], frontend);

}
