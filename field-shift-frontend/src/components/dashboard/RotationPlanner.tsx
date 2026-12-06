import { useEffect, useState } from "react";
import { api } from "../../services/api";
import { compareStartingCycles } from "./rotationComparison";
import type { Crop, CropReplay, Farm, Planting, RotationAnalyzeResponse, RotationPlan, SeasonalResponse } from "../../types/api";

const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const dateFormat = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
const seasonNames = ["Cenário A", "Cenário B"];
const empty = (crop_id = ""): Planting => ({ crop_id, start: "", end: "", wheat_rs_rainfed: false });
const dateLabel = (value: string) => dateFormat.format(new Date(value));
const measure = (n: number | null, unit: string) => n === null ? "—" : number.format(n) + " " + unit;

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const i = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

function PairedSummary({ result }: { result: RotationAnalyzeResponse }) {
  const a = result.plans[0]?.crops[0];
  const b = result.plans[1]?.crops[0];
  if (!a || !b) return null;

  const comparison = compareStartingCycles(a, b, result.candidate_start_years);
  if (comparison.status === "different-duration") {
    return <p className="muted">Sem comparação direta: os primeiros ciclos têm durações muito diferentes. Use períodos de duração parecida para comparar o clima.</p>;
  }
  if (comparison.status === "insufficient") {
    return <p className="muted">Sem comparação direta: {comparison.pairs} janelas históricas completas em comum. São necessárias pelo menos {comparison.minimum}.</p>;
  }

  const { pairs, dryDaysDelta, coldA, coldB } = comparison;
  const drySummary = dryDaysDelta === 0
    ? "Diferença mediana de zero dia entre A e B."
    : "Na mediana, " + (dryDaysDelta > 0 ? "A" : "B") + " teve " + measure(Math.abs(dryDaysDelta), "dia(s)") + " a mais na maior sequência seca.";

  return <section className="card" aria-label="Comparação climática do primeiro ciclo">
    <h5>Primeiro ciclo: A × B</h5>
    <p className="muted">{pairs} janelas históricas completas comparadas aos pares.</p>
    <dl className="indicator-list">
      <div><dt>Sequência seca (chuva abaixo de 1 mm/dia)</dt><dd>{drySummary}</dd></div>
      <div><dt>Janelas com mínima abaixo de 0 °C</dt><dd>A: {coldA}/{pairs} · B: {coldB}/{pairs}</dd></div>
    </dl>
    <p className="muted">Compara exposição ao clima, não determina aptidão de plantio, produtividade ou lucro.</p>
  </section>;
}

function Result({ value, name, total, outlook }: {
  value: CropReplay; name: string; total: number; outlook: SeasonalResponse | null;
}) {
  const { planting, historical_samples: rows } = value;
  const adequate = rows.length >= 5;
  const visibleMonths = outlook?.months.filter(({ month }) =>
    month.slice(0, 7) >= planting.start.slice(0, 7) && month.slice(0, 7) <= planting.end.slice(0, 7)) ?? [];

  return <div className="rotation-crop-result">
    <strong>{name}</strong> <small>{dateLabel(planting.start)} a {dateLabel(planting.end)}</small>
    <p className="muted">{rows.length}/{total} janelas completas</p>
    {adequate ? <dl className="indicator-list">
      <div><dt>Chuva mediana</dt><dd>{measure(median(rows.map((r) => r.rainfall_mm)), "mm")}</dd></div>
      <div><dt>Maior sequência seca</dt><dd>{Math.max(...rows.map((r) => r.longest_dry_streak_days))} dias</dd></div>
      <div><dt>Janelas com mínima abaixo de 0 °C</dt><dd>{rows.filter((r) => r.cold_days > 0).length}/{rows.length}</dd></div>
    </dl> : <p>Histórico insuficiente.</p>}
    {rows.length > 0 && <details>
      <summary>Detalhes do histórico</summary>
      {planting.wheat_rs_rainfed && adequate && <p>Trigo de sequeiro no RS: {rows.filter((r) => (r.maturity_rainfall_mm ?? -1) >= 185).length}/{rows.length} janelas com pelo menos 185 mm nos 20 dias finais (referência MAPA).</p>}
      <div className="seasonal-table-wrap"><table className="seasonal-table">
        <thead><tr><th>Início</th><th>Chuva</th><th>Máxima</th><th>Pico de chuva em 5 dias</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.start}><th scope="row">{dateLabel(r.start)}</th>
          <td>{measure(r.rainfall_mm, "mm")}</td><td>{measure(r.hottest_day_c, "°C")}</td><td>{measure(r.wettest_5_days_mm, "mm")}</td>
        </tr>)}</tbody>
      </table></div>
    </details>}
    {visibleMonths.length > 0 && <details><summary>Previsão sazonal no ciclo</summary>
      <ul>{visibleMonths.map((m) => <li key={m.month}>{m.month.slice(5, 7)}/{m.month.slice(0, 4)}: desvio de chuva {measure(m.precipitation_anomaly_mm, "mm")}; de temperatura {measure(m.temperature_anomaly_c, "°C")}.</li>)}</ul>
    </details>}
  </div>;
}

export function RotationPlanner({ farm, outlook }: { farm: Farm; outlook: SeasonalResponse | null }) {
  const [crops, setCrops] = useState<Crop[]>([]);
  const [plans, setPlans] = useState<RotationPlan[]>(() => [
    { name: seasonNames[0], plantings: [empty(farm.crop_id)] },
    { name: seasonNames[1], plantings: [empty()] },
  ]);
  const [result, setResult] = useState<RotationAnalyzeResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.getCrops().then((data) => {
      if (!active) return;
      setCrops(data);
      if (!data.length) setError("Catálogo indisponível. Recarregue a página.");
    }).catch(() => { if (active) setError("Catálogo indisponível. Recarregue a página."); });
    return () => { active = false; };
  }, []);

  function replace(index: number, plantings: Planting[]) {
    setPlans((prev) => prev.map((p, i) => i === index ? { ...p, plantings } : p));
    setResult(null);
    setError(null);
  }

  async function compare() {
    setResult(null);
    setError(null);
    if (plans.some((p) => p.plantings.some((c, i) =>
      !c.crop_id || !c.start || !c.end || c.end < c.start || (i > 0 && c.start <= p.plantings[i - 1].end)))) {
      setError("Escolha as culturas e informe datas em ordem, sem sobreposição.");
      return;
    }
    setLoading(true);
    try {
      setResult(await api.analyzeRotation({ farm_id: farm.id, plans }));
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setError(message.startsWith("502 ") ? "Histórico diário indisponível. Tente novamente."
        : message.startsWith("422 ") ? "Confira as datas e a duração dos ciclos."
        : "Não foi possível comparar os cenários. Tente novamente.");
    } finally { setLoading(false); }
  }

  return <section className="card">
    <h3>Comparar cenários</h3>
    <p className="muted">Escolha a cultura e as datas de cada ciclo.</p>
    {!crops.length && !error && <p role="status">Carregando culturas…</p>}
    {!!crops.length && <form onSubmit={(e) => { e.preventDefault(); void compare(); }}>
      <fieldset disabled={loading} className="rotation-planner-controls">
        <div className="rotation-plans-grid">{plans.map((plan, index) => <fieldset key={plan.name} className="rotation-plan">
          <legend>{plan.name}</legend>
          {plan.plantings.map((p, cycle) => {
            const patch = (change: Partial<Planting>) =>
              replace(index, plan.plantings.map((other, i) => i === cycle ? { ...other, ...change } : other));
            return <fieldset key={cycle} className="rotation-window">
              <legend>Ciclo {cycle + 1}</legend>
              <label>Cultura <select required value={p.crop_id} onChange={(e) => patch({ crop_id: e.target.value, wheat_rs_rainfed: false })}>
                <option value="" disabled>Selecione</option>
                {crops.map((crop) => <option key={crop.id} value={crop.id}>{crop.name}</option>)}
              </select></label>
              <label>Início <input type="date" required value={p.start} onChange={(e) => patch({ start: e.target.value })} /></label>
              <label>Fim <input type="date" required min={p.start || undefined} value={p.end} onChange={(e) => patch({ end: e.target.value })} /></label>
              {p.crop_id === "wheat" && !farm.irrigation && <label className="rotation-wheat-confirmation">
                <input type="checkbox" checked={p.wheat_rs_rainfed} onChange={(e) => patch({ wheat_rs_rainfed: e.target.checked })} />
                Trigo de sequeiro no RS; data final é o fim da maturação.
              </label>}
              {cycle > 0 && <button type="button" className="back-button"
                onClick={() => replace(index, plan.plantings.filter((_, i) => i !== cycle))}>Remover ciclo {cycle + 1}</button>}
            </fieldset>;
          })}
          <button type="button" className="back-button" disabled={plan.plantings.length === 5}
            onClick={() => replace(index, [...plan.plantings, empty()])}>Adicionar ciclo</button>
        </fieldset>)}</div>
        <button type="submit" className="primary-action">{loading ? "Comparando…" : "Comparar"}</button>
      </fieldset>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    {result && <section aria-live="polite">
      <h4>Histórico por cenário</h4>
      <p className="muted">Fonte: NASA POWER. Dados regionais, não medições no talhão.</p>
      <PairedSummary result={result} />
      <div className="rotation-plans-grid">{result.plans.map((plan) => <article className="card" key={plan.name}>
        <h4>{plan.name}</h4>
        {plan.crops.map((crop) => <Result key={crop.planting.start} value={crop}
          name={crops.find((c) => c.id === crop.planting.crop_id)?.name ?? "Cultura"} outlook={outlook}
          total={result.candidate_start_years.length} />)}
      </article>)}</div>
    </section>}
  </section>;
}
