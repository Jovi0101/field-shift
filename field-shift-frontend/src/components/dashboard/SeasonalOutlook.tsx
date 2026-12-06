import { useEffect, useRef, useState } from "react";
import { api } from "../../services/api";
import type { SeasonalResponse } from "../../types/api";

const months = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" });
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
const change = (n: number | null, unit: string) => n === null ? "—" : number.format(n) + " " + unit;

export function SeasonalOutlook({ latitude, longitude, onLoaded, shared }: {
  latitude: number; longitude: number; onLoaded: (value: SeasonalResponse) => void; shared?: SeasonalResponse | null;
}) {
  const [localOutlook, setOutlook] = useState<SeasonalResponse | null>(null);
  const outlook = shared ?? localOutlook;
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function load() {
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    setError(null);
    try {
      const result = await api.getSeasonal(latitude, longitude, request.signal);
      if (!request.signal.aborted) { setOutlook(result); onLoaded(result); }
    } catch {
      if (!request.signal.aborted) setError("Previsão sazonal indisponível.");
    } finally { if (!request.signal.aborted) setLoading(false); }
  }

  return <section className="seasonal-outlook">
    <h3>Previsão sazonal</h3>
    {!outlook && <button type="button" className="back-button" disabled={loading} onClick={() => void load()}>
      {loading ? "Carregando…" : error ? "Tentar novamente" : "Carregar previsão"}
    </button>}
    {error && <p role="status">{error}</p>}
    {outlook && <>
      <div className="seasonal-table-wrap"><table className="seasonal-table">
        <thead><tr><th>Mês</th><th>Chuva prevista</th><th>Chuva vs. normal</th><th>Temperatura vs. normal</th></tr></thead>
        <tbody>{outlook.months.map((m) => <tr key={m.month}>
          <th scope="row">{months.format(new Date(m.month))}</th>
          <td>{m.precipitation_mm === null ? "—" : Math.round(m.precipitation_mm) + " mm"}</td>
          <td>{change(m.precipitation_anomaly_mm, "mm")}</td><td>{change(m.temperature_anomaly_c, "°C")}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="muted">Tendência regional · ECMWF SEAS5 via Open-Meteo · CC BY 4.0</p>
    </>}
  </section>;
}
