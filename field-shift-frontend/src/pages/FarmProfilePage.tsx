import { FarmForm } from "../components/farm/FarmForm";
import { useFarm } from "../hooks/useFarm";
import type { Farm } from "../types/api";

export default function FarmProfilePage({ onCreated, onBack }: { onCreated: (farm: Farm) => void; onBack: () => void }) {
  const farm = useFarm(onCreated);
  return (
    <div className="dashboard">
      <button type="button" className="back-button" onClick={onBack}>← Minhas fazendas</button>
      <FarmForm form={farm.form} crops={farm.crops} catalogError={farm.catalogError} onRetryCatalog={farm.retryCatalog}
        loading={farm.loading} error={farm.error} locationStatus={farm.locationStatus}
        onFieldChange={farm.setField} onUseCurrentLocation={farm.locateCurrentPosition} onSubmit={farm.submit} />
    </div>
  );
}
