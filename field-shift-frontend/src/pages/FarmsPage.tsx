import { useEffect, useState } from "react";
import { api } from "../services/api";
import type { Crop, Farm } from "../types/api";

const area = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

export default function FarmsPage({ onOpen, onCreate }: { onOpen: (farm: Farm) => void; onCreate: () => void }) {
  const [farms, setFarms] = useState<Farm[]>([]);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setStatus("loading");
    api.listFarms().then((data) => {
      if (active) { setFarms(data); setStatus("ready"); }
    }).catch(() => { if (active) setStatus("error"); });
    api.getCrops().then((data) => { if (active) setCrops(data); }).catch(() => {});
    return () => { active = false; };
  }, [attempt]);

  return <section className="card farm-list-page">
    <div className="section-heading">
      <h2>Minhas fazendas</h2>
      <button type="button" className="primary-action" onClick={onCreate}>Cadastrar fazenda</button>
    </div>
    {status === "loading" && <p role="status">Carregando fazendas…</p>}
    {status === "error" && <p role="alert">Não foi possível carregar as fazendas.{" "}
      <button type="button" className="back-button" onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</button></p>}
    {status === "ready" && !farms.length && <p className="muted">Nenhuma fazenda cadastrada.</p>}
    {!!farms.length && <ul className="farm-list">
      {farms.map((farm) => <li key={farm.id}>
        <button type="button" className="farm-list-entry" onClick={() => onOpen(farm)}>
          <strong>{farm.name}</strong>
          <small>{[crops.find((c) => c.id === farm.crop_id)?.name, area.format(farm.area_hectares) + " ha"].filter(Boolean).join(" · ")}</small>
          <span aria-hidden="true">›</span>
        </button>
      </li>)}
    </ul>}
  </section>;
}
