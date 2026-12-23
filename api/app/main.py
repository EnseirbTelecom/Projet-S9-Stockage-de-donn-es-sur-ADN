from contextlib import asynccontextmanager

from sqlalchemy import inspect, text

from fastapi import FastAPI

from app.database import Base, engine
from app.routers.tests import router as tests_router
from app.routers.communication import router as com_router
from app.routers.catalog import router as catalog_router
from app.routers.files import router as files_router


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Idempotent : crée les tables manquantes (SQLite local) ou ne fait
    # rien sur PostgreSQL dont le schéma est posé par database/init.sql.
    Base.metadata.create_all(engine)

    # Migration légère pour les bases créées avant l'ajout de colonnes
    # récentes (create_all ne modifie pas les tables existantes).
    insp = inspect(engine)
    if "dna_files" in insp.get_table_names():
        existing = {col["name"] for col in insp.get_columns("dna_files")}
        if "short_sequence" not in existing:
            with engine.begin() as conn:
                conn.execute(text(
                    "ALTER TABLE dna_files ADD COLUMN short_sequence VARCHAR(20) "
                    "NOT NULL DEFAULT ''"
                ))
                # Remplissage des enregistrements créés avant la colonne.
                conn.execute(text(
                    "UPDATE dna_files SET short_sequence = SUBSTR(sequence, 1, 20) "
                    "WHERE short_sequence = ''"
                ))
        missing_protection_columns = {
            "protection": "VARCHAR(64)",
            "protection_parameters": "TEXT",
        }
        for column, sql_type in missing_protection_columns.items():
            if column not in existing:
                with engine.begin() as conn:
                    conn.execute(text(
                        f"ALTER TABLE dna_files ADD COLUMN {column} {sql_type}"
                    ))
    yield


app = FastAPI(lifespan=lifespan)

app.include_router(tests_router)
app.include_router(com_router)
app.include_router(catalog_router)
app.include_router(files_router)


@app.get("/health")
async def health():
    return {"status": "ok"}
