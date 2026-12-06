from concurrent.futures import ThreadPoolExecutor

import pytest

from app.repositories.farm_repository import SQLiteFarmRepository
from app.schemas.farm import FarmCreate, FarmRead


def _farm(name: str = "Fazenda teste") -> FarmCreate:
    return FarmCreate(name=name, latitude=-29.71, longitude=-52.42, area_hectares=20, soil_type="loam",
                      irrigation=False, crop_id="soybean")


def test_list_and_get_preserve_the_farm_after_reopening(tmp_path):
    path = tmp_path / "instance" / "farms.sqlite3"
    first = SQLiteFarmRepository(path)
    created = first.create(_farm("D'Ávila"))
    second = SQLiteFarmRepository(path)
    assert second.list_all() == [created]
    assert second.get(created.id) == created
    assert second.get(created.id + "' OR 1=1") is None
    assert second.get("farm-1") is None
    assert second.create(_farm()).id == "farm-002"


def test_import_keeps_ids_does_not_duplicate_and_advances_sequence(tmp_path):
    repo = SQLiteFarmRepository(tmp_path / "farms.sqlite3")
    old = FarmRead(id="farm-014", **_farm().model_dump())
    assert repo.import_existing([old]) == 1
    assert repo.import_existing([old]) == 0
    assert repo.list_all() == [old]
    assert repo.create(_farm()).id == "farm-015"


def test_import_conflict_leaves_existing_and_new_rows_unchanged(tmp_path):
    repo = SQLiteFarmRepository(tmp_path / "farms.sqlite3")
    existing = repo.create(_farm())
    earlier_in_batch = FarmRead(id="farm-014", **_farm().model_dump())
    conflict = existing.model_copy(update={"name": "Different"})
    with pytest.raises(ValueError, match="conflita"):
        repo.import_existing([earlier_in_batch, conflict])
    assert repo.get(existing.id) == existing
    assert repo.get("farm-014") is None


def test_concurrent_farms_do_not_share_an_id(tmp_path):
    repo = SQLiteFarmRepository(tmp_path / "farms.sqlite3")
    with ThreadPoolExecutor(max_workers=4) as executor:
        farms = list(executor.map(lambda n: repo.create(_farm(f"Fazenda {n}")), range(10)))
    assert len({farm.id for farm in farms}) == len(repo.list_all()) == 10
