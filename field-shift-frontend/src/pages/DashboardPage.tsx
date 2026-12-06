import { useEffect, useState } from "react";
import { api } from "../services/api";
import { ClimateHistoryChart } from "../components/dashboard/ClimateHistoryChart";
import { ClimateYears, summarizeYears } from "../components/dashboard/ClimateYears";
import { RotationPlanner } from "../components/dashboard/RotationPlanner";
import { SeasonalOutlook } from "../components/dashboard/SeasonalOutlook";
import { ProductionPage } from "./ProductionPage";
import type { ClimateResponse, Crop, Farm, SeasonalResponse } from "../types/api";

const tabs = ["Fazenda", "Clima", "Produção", "Rotação"] as const;
type Screen = typeof tabs[number];
const area = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const coordinate = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 });
const soils: Record<Farm["soil_type"], string> = {
  clay: "Argiloso", sandy: "Arenoso", loam: "Franco", silt: "Siltoso",
};

export default function DashboardPage({ farm, onBack }: { farm: Farm; onBack: () => void }) {
  const [screen, setScreen] = useState<Screen>("Fazenda");
  const [seen, setSeen] = useState<Screen[]>(["Fazenda"]);
  const [history, setHistory] = useState<ClimateResponse | null>(null);
  const [current, setCurrent] = useState<ClimateResponse | null>(null);
  const [seasonal, setSeasonal] = useState<SeasonalResponse | null>(null);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [catalogUnavailable, setCatalogUnavailable] = useState(false);
  const [focusYear, setFocusYear] = useState("");
  const [historyStatus, setHistoryStatus] = useState("Carregando histórico…");
  const [currentStatus, setCurrentStatus] = useState("Carregando clima deste ano…");
  const openedClimate = seen.includes("Clima");

  useEffect(() => {
    let active = true;
    api.getCrops().then((data) => { if (active) setCrops(data); })
      .catch(() => { if (active) setCatalogUnavailable(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!openedClimate) return;
    let active = true;
    api.getClimate(farm.latitude, farm.longitude).then((data) => {
      if (active) { setHistory(data); setHistoryStatus(""); }
    }).catch(() => { if (active) setHistoryStatus("Histórico dos anos anteriores indisponível."); });
    api.getCurrentClimate(farm.latitude, farm.longitude).then((data) => {
      if (active) { setCurrent(data); setCurrentStatus(""); }
    }).catch(() => { if (active) setCurrentStatus("Dados dos meses fechados deste ano indisponíveis."); });
    return () => { active = false; };
  }, [openedClimate, farm.id, farm.latitude, farm.longitude]);

  function show(next: Screen) {
    setScreen(next);
    setSeen((old) => old.includes(next) ? old : [...old, next]);
  }

  const cropName = crops.find((c) => c.id === farm.crop_id)?.name;
  const years = history ? summarizeYears(history.monthly).map((entry) => String(entry.year)) : [];
  const selectedYear = focusYear || years[years.length - 1];
  const yearDetail = history && selectedYear ? { ...history, monthly: history.monthly.filter((m) =>
    m.month.startsWith(selectedYear + "-")) } : null;

  return <div className="dashboard">
    <header className="dashboard-header">
      <button type="button" className="back-button" onClick={onBack}>← Minhas fazendas</button>
      <h2>{farm.name}</h2>
    </header>
    <nav className="dashboard-nav" aria-label="Telas da fazenda">
      {tabs.map((name) => <button key={name} type="button" className="back-button"
        aria-pressed={screen === name} onClick={() => show(name)}>{name}</button>)}
    </nav>
    <section hidden={screen !== "Fazenda"} className="dashboard-screen" aria-label="Fazenda">
      <article className="card">
        <h3>Dados da fazenda</h3>
        <dl className="indicator-list">
          <div><dt>Cultura atual</dt><dd>{cropName ?? (catalogUnavailable ? "Indisponível" : "Carregando…")}</dd></div>
          <div><dt>Área cadastrada</dt><dd>{area.format(farm.area_hectares)} ha</dd></div>
          <div><dt>Tipo de solo</dt><dd>{soils[farm.soil_type]}</dd></div>
          <div><dt>Irrigação</dt><dd>{farm.irrigation ? "Disponível" : "Não disponível"}</dd></div>
          <div><dt>Coordenadas</dt><dd>{coordinate.format(farm.latitude)}° / {coordinate.format(farm.longitude)}°</dd></div>
        </dl>
      </article>
    </section>
    {openedClimate && <section hidden={screen !== "Clima"} className="dashboard-screen" aria-label="Clima">
      {current ? <ClimateHistoryChart climate={current} title={"Temperatura e chuva em " + current.period} />
        : <section className="card"><h3>Clima deste ano</h3><p role="status">{currentStatus}</p></section>}
      {history ? <ClimateYears climate={history} />
        : <section className="card"><h3>Anos anteriores</h3><p role="status">{historyStatus}</p></section>}
      {yearDetail && <details className="card">
        <summary>Ver clima mês a mês de um ano anterior</summary>
        <label>Ano <select value={selectedYear} onChange={(e) => setFocusYear(e.target.value)}>
          {years.map((year) => <option key={year}>{year}</option>)}
        </select></label>
        <ClimateHistoryChart climate={yearDetail} title={"Histórico mensal · " + selectedYear} />
      </details>}
      <SeasonalOutlook latitude={farm.latitude} longitude={farm.longitude} shared={seasonal} onLoaded={setSeasonal} />
    </section>}
    {seen.includes("Produção") && <section hidden={screen !== "Produção"} className="dashboard-screen" aria-label="Produção">
      <ProductionPage farm={farm} seasonal={seasonal} onOpenClimate={() => show("Clima")} />
    </section>}
    {seen.includes("Rotação") && <section hidden={screen !== "Rotação"} className="dashboard-screen" aria-label="Rotação">
      <RotationPlanner farm={farm} outlook={seasonal} />
    </section>}
  </div>;
}
