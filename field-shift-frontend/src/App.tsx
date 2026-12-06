import { useEffect, useState } from "react";
import { api } from "./services/api";
import type { Farm } from "./types/api";
import FarmProfilePage from "./pages/FarmProfilePage";
import DashboardPage from "./pages/DashboardPage";
import FarmsPage from "./pages/FarmsPage";

const farmRoute = /^#fazenda\/(farm-[a-z0-9-]+)$/i;

function go(hash: string) {
  window.location.hash = hash;
}

export default function App() {
  const [route, setRoute] = useState(() => window.location.hash);
  const [farm, setFarm] = useState<Farm | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const farmId = farmRoute.exec(route)?.[1] ?? null;

  useEffect(() => {
    const sync = () => setRoute(window.location.hash);
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  useEffect(() => {
    if (!farmId) { setFarm(null); return; }
    let active = true;
    setError(false);
    api.getFarm(farmId).then((saved) => { if (active) setFarm(saved); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [farmId, attempt]);

  function open(saved: Farm) {
    setFarm(saved);
    setError(false);
    go("#fazenda/" + saved.id);
  }

  return <div className="app">
    <h1>Field Shift</h1>
    {farmId ? (
      farm?.id === farmId ? <DashboardPage key={farm.id} farm={farm} onBack={() => go("#fazendas")} />
        : <section className="card" aria-label="Fazenda">
          <button type="button" className="back-button" onClick={() => go("#fazendas")}>← Minhas fazendas</button>
          {error ? <p role="alert">Não foi possível abrir essa fazenda.{" "}
            <button type="button" className="back-button" onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</button>
          </p> : <p role="status">Carregando fazenda…</p>}
        </section>
    ) : route === "#nova" ? <FarmProfilePage onCreated={open} onBack={() => go("#fazendas")} />
      : <FarmsPage onOpen={open} onCreate={() => go("#nova")} />}
  </div>;
}
