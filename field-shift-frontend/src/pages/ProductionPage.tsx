import { useEffect, useState } from "react";
import { api } from "../services/api";
import type { AnnualCropProduction, Crop, Farm, MunicipalProduction, Municipality, SeasonalResponse, StateForecast } from "../types/api";


const states = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const nf = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const month = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "short", year: "numeric" });
const cropFocus = {
  soybean: "Na soja, confira a disponibilidade de água na floração e no enchimento de grãos.",
  corn: "No milho, confira a disponibilidade de água perto do florescimento.",
  bean: "No feijão, acompanhe a água disponível na floração e na formação das vagens.",
  wheat: "No trigo, acompanhe o excesso de chuva perto da maturação.",
  oats: "Na aveia, acompanhe frio e geada perto da emissão da panícula.",
};

function AnnualChart({ main, comparison, mainName, otherName }: {
  main: AnnualCropProduction[]; comparison: AnnualCropProduction[]; mainName: string; otherName?: string;
}) {
  const years = [...new Set([...main, ...comparison].map((r) => r.year))].sort((a, b) => a - b);
  const max = Math.max(1, ...[...main, ...comparison].map((r) => r.yield_kg_ha ?? 0));
  if (!years.length) return <p>Sem série publicada para esse município.</p>;
  return <>
    <p className="muted">Rendimento anual (kg/ha). Traço indica dado indisponível.</p>
    <div className="production-chart">
      {years.map((year) => <div key={year} className="production-year">
        <strong>{year}</strong>
        {[{ rows: main, label: mainName }, ...(otherName ? [{ rows: comparison, label: otherName }] : [])].map(({ rows, label }, i) => {
          const amount = rows.find((r) => r.year === year)?.yield_kg_ha ?? null;
          return <div key={i} className="production-bar-row">
            <span>{label}</span>
            <div className="production-bar-track" aria-hidden="true"><span className={i ? "secondary" : ""} style={{ width: (amount === null ? 0 : amount / max * 100) + "%" }} /></div>
            <b>{amount === null ? "—" : nf.format(amount)}</b>
          </div>;
        })}
      </div>)}
    </div>
  </>;
}

export function ProductionPage({ farm, seasonal, onOpenClimate }: {
  farm: Farm; seasonal: SeasonalResponse | null; onOpenClimate: () => void;
}) {
  const [uf, setUf] = useState("RS");
  const [forecast, setForecast] = useState<StateForecast[] | null>(null);
  const [cities, setCities] = useState<Municipality[]>([]);
  const [city, setCity] = useState("");
  const [crops, setCrops] = useState<Crop[]>([]);
  const [other, setOther] = useState("");
  const [report, setReport] = useState<MunicipalProduction | null>(null);
  const [cityError, setCityError] = useState(false);
  const [reportError, setReportError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  useEffect(() => {
    let active = true;
    api.getCrops().then((data) => { if (active) setCrops(data); }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setCities([]); setCityError(false);
    api.getMunicipalities(uf, controller.signal).then(setCities)
      .catch(() => { if (!controller.signal.aborted) setCityError(true); });
    return () => controller.abort();
  }, [uf, retry]);
  useEffect(() => {
    setReport(null); setReportError(false);
    if (!city) return;
    const controller = new AbortController();
    api.getMunicipalProduction(Number(city), controller.signal).then(setReport)
      .catch(() => { if (!controller.signal.aborted) setReportError(true); });
    return () => controller.abort();
  }, [city, retry]);

  useEffect(() => {
    const controller = new AbortController();
    setForecast(null);
    api.getStateForecast(uf, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setForecast(rows);
    }).catch(() => { if (!controller.signal.aborted) setForecast([]); });
    return () => controller.abort();
  }, [uf, retry]);

  const forecasts = forecast?.filter((row) => row.crop_id === farm.crop_id);
  const currentName = crops.find((c) => c.id === farm.crop_id)?.name ?? "Cultura da fazenda";
  const otherName = crops.find((c) => c.id === other)?.name;
  const mainRows = report?.crops.find((c) => c.crop_id === farm.crop_id)?.years ?? [];
  const otherRows = report?.crops.find((c) => c.crop_id === other)?.years ?? [];
  const measured = mainRows.filter((r) => r.yield_kg_ha !== null);
  const mean = measured.length ? measured.reduce((sum, r) => sum + (r.yield_kg_ha ?? 0), 0) / measured.length : null;
  const productionYears = mainRows.flatMap((r) => r.production_t === null ? [] : [r.production_t]);
  const meanVolume = productionYears.some((n) => n > 0)
    ? productionYears.reduce((total, n) => total + n, 0) / productionYears.length : null;
  const climateMonths = start && end && start <= end && seasonal ? seasonal.months.filter((m) =>
    m.month.slice(0, 7) >= start && m.month.slice(0, 7) <= end) : [];
  const belowRain = climateMonths.filter((m) => m.precipitation_anomaly_mm !== null && m.precipitation_anomaly_mm < 0).length;
  const aboveRain = climateMonths.filter((m) => m.precipitation_anomaly_mm !== null && m.precipitation_anomaly_mm > 0).length;
  const warmer = climateMonths.filter((m) => m.temperature_anomaly_c !== null && m.temperature_anomaly_c > 0).length;
  const availableMonths = climateMonths.filter((m) => m.precipitation_anomaly_mm !== null || m.temperature_anomaly_c !== null);

  return <>
    <section className="card">
      <h3>Produção · {currentName}</h3>
      <div className="form-grid">
        <label>Estado <select value={uf} onChange={(e) => { setCity(""); setUf(e.target.value); }}>
          {states.map((state) => <option key={state}>{state}</option>)}
        </select></label>
        <label>Município <select value={city} disabled={!cities.length} onChange={(e) => setCity(e.target.value)}>
          <option value="">Selecione</option>
          {cities.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
        </select></label>
        <label>Comparar cultura <select value={other} onChange={(e) => setOther(e.target.value)}>
          <option value="">Sem comparação</option>
          {crops.filter((c) => c.id !== farm.crop_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select></label>
      </div>
      {(cityError || reportError) && <p role="alert">Dados do IBGE indisponíveis.{" "}
        <button type="button" className="back-button" onClick={() => setRetry((n) => n + 1)}>Tentar novamente</button>
      </p>}
      {city && !report && !reportError && <p role="status">Carregando produção…</p>}
      {report && <div aria-live="polite">
        <p><strong>{mean === null ? "Sem rendimento publicado" : nf.format(mean) + " kg/ha"}</strong>
          {mean !== null && " · média municipal de " + measured.length + " " + (measured.length === 1 ? "ano" : "anos") + " com dados"}</p>
        {meanVolume !== null && <p className="muted">Produção municipal média: {nf.format(meanVolume)} t/ano ({productionYears.length} anos).</p>}
        <AnnualChart main={mainRows} comparison={otherRows} mainName={currentName} otherName={otherName} />
        <p className="muted">Fonte: IBGE/PAM · histórico de {report.municipality.name}. Não é a produção da fazenda.</p>
      </div>}
    </section>

    <section className="card">
      <h3>Clima na próxima safra</h3>
      {forecasts && (forecasts.length ? <>
        <p><strong>Prognóstico oficial para {uf}</strong></p>
        <ul>{forecasts.map((row) => <li key={row.product + row.reference}>{row.product.replace(/^\d+(?:\.\d+)*\s+/, "")}, safra {row.harvest_year}: <strong>{nf.format(row.yield_kg_ha)} kg/ha</strong> (IBGE/LSPA, {row.reference.slice(4)}/{row.reference.slice(0, 4)})</li>)}</ul>
        <p className="muted">Estimativa estadual, não do talhão nem atribuída só ao clima.</p>
      </> : <p className="muted">Sem prognóstico estadual disponível para esta cultura.</p>)}
      {!seasonal && <p className="muted">Carregue a previsão na aba Clima para ver o contexto da próxima safra.{" "}
        <button type="button" className="back-button" onClick={onOpenClimate}>Abrir Clima</button></p>}
      {seasonal && <p className="muted">Selecione os meses da fase que quer acompanhar.</p>}
      {seasonal && <div className="form-grid">
        <label>Mês inicial <input type="month" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label>Mês final <input type="month" min={start || undefined} value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      </div>}
      {start && end && start > end && <p role="alert">O mês final precisa ser posterior ou igual ao inicial.</p>}
      {seasonal && start && end && start <= end && (availableMonths.length ? <>
        <p>{belowRain} mês(es) abaixo e {aboveRain} acima do normal de chuva; {warmer} acima do normal de temperatura.</p>
        <ul>{availableMonths.map((m) => <li key={m.month}>{month.format(new Date(m.month))}: chuva {m.precipitation_anomaly_mm === null ? "—" : nf.format(m.precipitation_anomaly_mm) + " mm"}; temperatura {m.temperature_anomaly_c === null ? "—" : nf.format(m.temperature_anomaly_c) + " °C"} vs. normal.</li>)}</ul>
        <p>{cropFocus[farm.crop_id]}</p>
      </> : <p>A previsão disponível não tem dados para esse período.</p>)}
      <p className="muted">Tendência regional. A previsão mensal não determina o rendimento da fazenda.</p>
    </section>
  </>;
}
