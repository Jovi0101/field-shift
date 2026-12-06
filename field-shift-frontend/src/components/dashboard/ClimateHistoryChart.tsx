import type { ClimateResponse } from "../../types/api";

const nf = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const month = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });

export function ClimateHistoryChart({ climate, title = "Temperatura e chuva" }: { climate: ClimateResponse; title?: string }) {
  const entries = climate.monthly.slice(-12);
  const maxRain = Math.max(1, ...entries.map((e) => e.precipitation_mm_day));
  const minTemp = Math.min(0, ...entries.map((e) => e.temperature_c));
  const maxTemp = Math.max(1, ...entries.map((e) => e.temperature_c));
  const x = (i: number) => 30 + i * (540 / Math.max(entries.length - 1, 1));
  const y = (t: number) => 105 - ((t - minTemp) / (maxTemp - minTemp)) * 80;
  const line = entries.map((e, i) => x(i) + "," + y(e.temperature_c)).join(" ");

  return <section className="card climate-chart">
    <h3>{title}</h3>
    <p className="muted">{entries.length} meses disponíveis · NASA POWER</p>
    <div className="climate-plot">
      <strong>Temperatura média (°C)</strong>
      <svg viewBox="0 0 600 122" role="img" aria-label="Linha da temperatura média mensal">
        <line x1="30" x2="570" y1={y(0)} y2={y(0)} stroke="#b4c4b4" />
        <polyline points={line} fill="none" stroke="#bc601e" strokeWidth="3" />
        {entries.map((item, i) => <circle key={item.month} cx={x(i)} cy={y(item.temperature_c)} r="4" fill="#bc601e">
          <title>{month.format(new Date(item.month + "-01"))}: {nf.format(item.temperature_c)} °C</title>
        </circle>)}
      </svg>
      <strong>Chuva média (mm/dia)</strong>
      <svg viewBox="0 0 600 143" role="img" aria-label="Barras da chuva média mensal">
        {entries.map((item, i) => {
          const height = (item.precipitation_mm_day / maxRain) * 95;
          return <g key={item.month}>
            <rect x={x(i) - 9} y={102 - height} width="18" height={height} rx="2" fill="#2266a2">
              <title>{month.format(new Date(item.month + "-01"))}: {nf.format(item.precipitation_mm_day)} mm/dia</title>
            </rect>
            <text x={x(i)} y="122" fontSize="10" textAnchor="middle" fill="currentColor">{month.format(new Date(item.month + "-01"))}</text>
          </g>;
        })}
      </svg>
    </div>
    <details><summary>Ver valores</summary>
      <div className="seasonal-table-wrap"><table className="seasonal-table">
        <thead><tr><th>Mês</th><th>Temperatura média</th><th>Chuva média diária</th></tr></thead>
        <tbody>{entries.map((item) => <tr key={item.month}><th scope="row">{month.format(new Date(item.month + "-01"))}</th>
          <td>{nf.format(item.temperature_c)} °C</td><td>{nf.format(item.precipitation_mm_day)} mm/dia</td></tr>)}</tbody>
      </table></div>
    </details>
  </section>;
}
