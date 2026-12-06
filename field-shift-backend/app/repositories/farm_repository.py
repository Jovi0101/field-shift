"""Persistent local storage for the loopback, single-user Field Shift prototype."""
from collections.abc import Iterable, Iterator
from contextlib import closing, contextmanager
import os
from pathlib import Path
import sqlite3

from app.schemas.farm import FarmCreate, FarmRead

_BACKEND_DIR = Path(__file__).resolve().parents[2]
_DEFAULT_DB = _BACKEND_DIR / "instance" / "farms.sqlite3"


def _farm_id(sequence: int) -> str:
    return f"farm-{sequence:03d}"


def _sequence(farm_id: str) -> int | None:
    prefix, _, suffix = farm_id.partition("-")
    if prefix != "farm" or not suffix.isascii() or not suffix.isdecimal() or len(suffix) > 19:
        return None
    n = int(suffix)
    return n if 0 < n <= 2**63 - 1 and _farm_id(n) == farm_id else None


class SQLiteFarmRepository:
    def __init__(self, path: str | Path) -> None:
        self.path = Path(path)

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(sqlite3.connect(self.path, timeout=5)) as connection, connection:
            connection.execute(
                """CREATE TABLE IF NOT EXISTS farms (
                    sequence INTEGER PRIMARY KEY AUTOINCREMENT,
                    payload TEXT NOT NULL
                )"""
            )
            yield connection

    @staticmethod
    def _read(sequence: int, payload: str) -> FarmRead:
        data = FarmCreate.model_validate_json(payload)
        return FarmRead(id=_farm_id(sequence), **data.model_dump())

    def create(self, data: FarmCreate) -> FarmRead:
        with self._connection() as connection:
            cursor = connection.execute("INSERT INTO farms (payload) VALUES (?)", (data.model_dump_json(),))
            sequence = cursor.lastrowid
            if sequence is None:  # The insert always yields a row id.
                raise RuntimeError("A propriedade não recebeu um identificador.")
        return FarmRead(id=_farm_id(sequence), **data.model_dump())

    def get(self, farm_id: str) -> FarmRead | None:
        sequence = _sequence(farm_id)
        if sequence is None:
            return None
        with self._connection() as connection:
            row = connection.execute("SELECT payload FROM farms WHERE sequence = ?", (sequence,)).fetchone()
        return self._read(sequence, row[0]) if row is not None else None

    def list_all(self) -> list[FarmRead]:
        with self._connection() as connection:
            rows = connection.execute("SELECT sequence, payload FROM farms ORDER BY sequence").fetchall()
        return [self._read(sequence, payload) for sequence, payload in rows]

    def import_existing(self, farms: Iterable[FarmRead]) -> int:
        """Transfer validated records from the former in-memory repository, without overwriting."""
        imported = 0
        with self._connection() as connection:
            connection.execute("BEGIN IMMEDIATE")
            for farm in farms:
                sequence = _sequence(farm.id)
                if sequence is None:
                    raise ValueError("Identificador inválido no cadastro anterior.")
                row = connection.execute("SELECT payload FROM farms WHERE sequence = ?", (sequence,)).fetchone()
                if row is not None:
                    if self._read(sequence, row[0]) != farm:
                        raise ValueError("Um cadastro existente conflita com a migração.")
                    continue
                payload = FarmCreate.model_validate(farm.model_dump()).model_dump_json()
                connection.execute("INSERT INTO farms (sequence, payload) VALUES (?, ?)", (sequence, payload))
                imported += 1
        return imported


farm_repository = SQLiteFarmRepository(
    _BACKEND_DIR / Path(os.environ["FIELD_SHIFT_FARMS_DB"]) if os.getenv("FIELD_SHIFT_FARMS_DB") else _DEFAULT_DB
)
