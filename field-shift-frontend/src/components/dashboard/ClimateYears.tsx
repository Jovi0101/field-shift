import type { ClimateResponse, MonthlyClimate } from "../../types/api";

const fmt = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export function summarizeYears(months: MonthlyClimate[]) {
  const groups = new Map<number, Map<number, MonthlyClimate>>();
  for (const row of months) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month) || !Number.isFinite(row.temperature_c)
      || !Number.isFinite(row.precipitation_mm_day) || row.precipitation_mm_day < 0) continue;
    const [year, month] = row.month.split("-").map(Number);
    const values = groups.get(year) ?? new Map<number, MonthlyClimate>();
    values.set(month, row);
    groups.set(year, values);
  }
  return [...groups].sort(([a], [b]) => a - b).flatMap(([year, series]) => {
    if (series.size !== 12) return [];
    let rain = 0, sumTemp = 0, days = 0;
    for (const [month, row] of series) {
      const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
      rain += row.precipitation_mm_day * count;
      sumTemp += row.temperature_c * count;
      days += count;
    }
    return [{ year, rain, temperature: sumTemp / days }];
  });
}

export function ClimateYears({ climate }: { climate: ClimateResponse }) {
  const years = summarizeYears(climate.monthly);
  if (!years.length) return <section className="card"><h3>Anos anteriores</h3><p>Sem ano completo disponível.</p></section>;
  const maxRain = Math.max(1, ...years.map((v) => v.rain));
  const minTemp = Math.min(...years.map((v) => v.temperature)) - 1;
  const maxTemp = Math.max(...years.map((v) => v.temperature)) + 1;
  const x = (i: number) => 55 + i * 490 / Math.max(years.length - 1, 1);
  const y = (v: number) => 102 - (v - minTemp) / (maxTemp - minTemp) * 78;
  const line = years.map((r, i) => x(i) + "," + y(r.temperature)).join(" ");

  return <section className="card climate-chart">
    <h3>Anos anteriores</h3>
    <div className="climate-plot">
      <strong>Temperatura média anual (°C)</strong>
      <svg viewBox="0 0 600 130" role="img" aria-label="Temperatura média por ano completo">
        <polyline points={line} fill="none" stroke="#bc601e" strokeWidth="3" />
        {years.map((r, i) => <g key={r.year}>
          <circle cx={x(i)} cy={y(r.temperature)} r="4" fill="#bc601e" />
          <text x={x(i)} y={y(r.temperature) - 9} textAnchor="middle" fontSize="13" fill="currentColor">{fmt.format(r.temperature)}</text>
          <text x={x(i)} y="124" textAnchor="middle" fontSize="13" fill="currentColor">{r.year}</text>
        </g>)}
      </svg>
      <strong>Chuva acumulada no ano (mm)</strong>
      <svg viewBox="0 0 600 132" role="img" aria-label="Chuva acumulada por ano completo">
        {years.map((r, i) => {
          const height = r.rain / maxRain * 77;
          return <g key={r.year}>
            <rect x={x(i) - 13} y={103 - height} width="26" height={height} rx="3" fill="#2266a2" />
            <text x={x(i)} y={98 - height} textAnchor="middle" fontSize="13" fill="currentColor">{fmt.format(r.rain)}</text>
            <text x={x(i)} y="125" textAnchor="middle" fontSize="13" fill="currentColor">{r.year}</text>
          </g>;
        })}
      </svg>
    </div>
    <p className="muted">NASA POWER · somente anos com 12 meses válidos.</p>
  </section>;
}
