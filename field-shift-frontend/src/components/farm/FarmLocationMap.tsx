import type { LocationStatus } from "../../hooks/useFarm";

interface Props {
  latitude: number | null;
  longitude: number | null;
  status: LocationStatus;
  onLatitudeChange: (value: number | null) => void;
  onLongitudeChange: (value: number | null) => void;
  onUseCurrentLocation: () => void;
}

const coordinate = (value: string) => value === "" ? null : Number(value);

export function FarmLocationMap({ latitude, longitude, status, onLatitudeChange, onLongitudeChange,
  onUseCurrentLocation }: Props) {
  return (
    <fieldset className="form-section">
      <legend>Localização</legend>
      <div className="form-grid">
        <label>Latitude
          <input type="number" step="any" min="-90" max="90" value={latitude ?? ""}
            onChange={(e) => onLatitudeChange(coordinate(e.target.value))} required />
        </label>
        <label>Longitude
          <input type="number" step="any" min="-180" max="180" value={longitude ?? ""}
            onChange={(e) => onLongitudeChange(coordinate(e.target.value))} required />
        </label>
      </div>
      <button type="button" className="back-button" onClick={onUseCurrentLocation} disabled={status.state === "locating"}>
        {status.state === "locating" ? "Localizando…" : "Usar minha localização"}
      </button>
      {status.state === "error" && <p className="field-help location-error" role="status">{status.message}</p>}
    </fieldset>
  );
}
