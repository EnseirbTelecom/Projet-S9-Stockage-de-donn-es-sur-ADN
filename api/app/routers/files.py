"""Stockage des fichiers importés encodés en ADN.

- `POST /files/import`  : import d'un fichier (multipart), encodage de son
  contenu binaire en séquence ADN via le registre des encodeurs, puis
  enregistrement en base de données.
- `GET /files`          : liste des imports déjà stockés.
- `GET /files/{id}/sequence` : séquence ADN brute stockée en base
  (paramètre `preview` pour la tronquer).
- `GET /files/{id}/download` : téléchargement du fichier original, décodé
  depuis la séquence ADN relue en base (canal à probabilité d'erreur nulle).

L'encodage est délégué aux implémentations concrètes (`encoders/`) : ce
router ne fait qu'orchestrer et persister.
"""
import hashlib
import json
import math

from fastapi import APIRouter, Depends, HTTPException, UploadFile, Query
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.catalog import build_strategy, get_strategy
from app.database import DnaFile, get_db
from app.decoders.gray_decoder import GrayDecoder
from app.decoders.one2one_decoder import One2OneDecoder
from app.encoders.gray_encoder import GrayEncoder
from app.encoders.one2one_encoder import One2OneEncoder
from app.wrappers.channel import ChannelWrapper
from app.wrappers.decode import DecodeWrapper
from app.wrappers.encode import EncodeWrapper
from app.wrappers.protection import ProtectionWrapper

router = APIRouter(prefix="/files", tags=["Fichiers ADN"])

MAX_FILE_SIZE = 512 * 1024  # octets : 1 bit -> 1 base avec l'encodeur one2one
PREVIEW_BASES = 120
MAX_FILENAME_LENGTH = 255
SHORT_SEQUENCE_LENGTH = 20


class FileRename(BaseModel):
    """Corps de la requête de renommage d'un fichier stocké."""
    filename: str


def _build_encoder(slug: str, seed: int | None):
    """Sélection de l'encodeur, sur le même principe que `routers/tests.py`."""
    if slug == "one2one":
        return One2OneEncoder(seed=seed)
    if slug == "gray":
        return GrayEncoder()
    raise ValueError(
        f"Encodeur '{slug}' inconnu. Choix possibles : one2one, gray."
    )


def _build_protection(slug: str, parameters: dict | None = None):
    """Construit une protection à partir du registre et de ses paramètres."""
    return build_strategy("protection", slug, **(parameters or {}))


def _parse_protection_parameters(slug: str, raw_parameters: str) -> dict:
    try:
        parameters = json.loads(raw_parameters)
    except json.JSONDecodeError as error:
        raise ValueError("Les paramètres de protection doivent être un objet JSON valide.") from error
    if not isinstance(parameters, dict):
        raise ValueError("Les paramètres de protection doivent être un objet JSON.")

    strategy = get_strategy("protection", slug)
    definitions = strategy.parameters
    unknown = set(parameters) - set(definitions)
    if unknown:
        raise ValueError(
            f"Paramètre(s) inconnu(s) pour {slug} : {', '.join(sorted(unknown))}."
        )

    for name, value in parameters.items():
        definition = definitions[name]
        parameter_type = definition.get("type")
        if parameter_type == "integer":
            valid_type = isinstance(value, int) and not isinstance(value, bool)
        else:
            valid_type = isinstance(value, (int, float)) and not isinstance(value, bool)
        if not valid_type:
            raise ValueError(f"Le paramètre '{name}' doit être un nombre valide.")
        try:
            is_finite = math.isfinite(value)
        except OverflowError:
            is_finite = False
        if not is_finite:
            raise ValueError(f"Le paramètre '{name}' doit être un nombre valide.")
        if "min" in definition and value < definition["min"]:
            raise ValueError(
                f"Le paramètre '{name}' doit être supérieur ou égal à {definition['min']}."
            )
        if "max" in definition and value > definition["max"]:
            raise ValueError(
                f"Le paramètre '{name}' doit être inférieur ou égal à {definition['max']}."
            )

    return parameters


def _bits_from_bytes(data: bytes) -> str:
    return "".join(f"{byte:08b}" for byte in data)


@router.post("/import")
async def import_file(
    file: UploadFile,
    encoder: str = Query("one2one", description="Slug de l'encodeur (one2one, gray)."),
    protection: str = Query("", description="Protection de la séquence, ou vide."),
    protection_parameters: str = Query("{}"),
    seed: int | None = Query(None, description="Graine aléatoire (reproductibilité)."),
    db: Session = Depends(get_db),
):
    """Encode le contenu du fichier en ADN et le stocke en base."""
    if not file.filename:
        raise HTTPException(status_code=400, detail="Le fichier importé doit avoir un nom.")

    data = await file.read()
    if len(data) == 0:
        raise HTTPException(status_code=400, detail="Le fichier importé est vide.")
    if len(data) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"Fichier trop volumineux ({len(data)} octets) : maximum {MAX_FILE_SIZE} octets.",
        )

    bits = _bits_from_bytes(data)
    try:
        encoder_strategy = _build_encoder(encoder, seed)
        dna = EncodeWrapper(encoder_strategy).encode(bits)

        parsed_protection_parameters = {}
        stored = dna
        if protection:
            parsed_protection_parameters = _parse_protection_parameters(
                protection, protection_parameters
            )
            stored = ProtectionWrapper(
                _build_protection(protection, parsed_protection_parameters)
            ).protect(dna)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    record = DnaFile(
        filename=file.filename,
        sha256=hashlib.sha256(data).hexdigest(),
        byte_size=len(data),
        bit_count=len(bits),
        base_count=len(stored),
        encoder=encoder,
        protection=protection or None,
        protection_parameters=(
            json.dumps(parsed_protection_parameters, sort_keys=True)
            if protection
            else None
        ),
        seed=seed,
        sequence=stored,
        short_sequence=stored[:SHORT_SEQUENCE_LENGTH],
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    return {
        "id": record.id,
        "filename": record.filename,
        "byte_size": record.byte_size,
        "bit_count": record.bit_count,
        "base_count": record.base_count,
        "encoder": record.encoder,
        "protection": protection if protection else "aucune",
        "protection_parameters": parsed_protection_parameters,
        "seed": record.seed,
        "sha256": record.sha256,
        "created_at": record.created_at.isoformat() if record.created_at else None,
        "short_sequence": record.short_sequence,
        "preview": dna[:PREVIEW_BASES],
        "preview_truncated": len(dna) > PREVIEW_BASES,
    }


def _serialize_file(record: DnaFile) -> dict:
    """Représentation publique d'un fichier stocké (sans la séquence)."""
    return {
        "id": record.id,
        "filename": record.filename,
        "byte_size": record.byte_size,
        "base_count": record.base_count,
        "encoder": record.encoder,
        "created_at": record.created_at.isoformat() if record.created_at else None,
        "short_sequence": record.short_sequence,
    }


@router.get("")
def list_files(db: Session = Depends(get_db)):
    """Liste les imports ADN stockés en base (sans les séquences)."""
    records = db.execute(
        select(DnaFile).order_by(DnaFile.id.desc())
    ).scalars().all()

    return [_serialize_file(record) for record in records]


@router.patch("/{file_id}")
def rename_file(file_id: int, payload: FileRename, db: Session = Depends(get_db)):
    """Renomme un fichier ADN stocké en base."""
    filename = payload.filename.strip()
    if not filename:
        raise HTTPException(status_code=400, detail="Le nouveau nom ne peut pas être vide.")
    if len(filename) > MAX_FILENAME_LENGTH:
        raise HTTPException(
            status_code=400,
            detail=f"Nom trop long : maximum {MAX_FILENAME_LENGTH} caractères.",
        )

    record = db.get(DnaFile, file_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Fichier ADN introuvable.")

    record.filename = filename
    db.commit()
    db.refresh(record)
    return _serialize_file(record)


@router.delete("/{file_id}")
def delete_file(file_id: int, db: Session = Depends(get_db)):
    """Supprime un fichier ADN stocké en base."""
    record = db.get(DnaFile, file_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Fichier ADN introuvable.")

    db.delete(record)
    db.commit()
    return {"deleted": True, "id": file_id}


@router.get("/{file_id}/sequence")
def get_sequence(
    file_id: int,
    preview: int | None = Query(None, ge=1, description="Limite le nombre de bases renvoyées."),
    db: Session = Depends(get_db),
):
    """Renvoie la séquence ADN brute stockée en base (texte A/T/C/G)."""
    record = db.get(DnaFile, file_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Fichier ADN introuvable.")

    sequence = record.sequence
    if preview is not None:
        sequence = sequence[:preview]

    return Response(
        content=sequence,
        media_type="text/plain; charset=utf-8",
    )


@router.get("/{file_id}/download")
def download_dna(
    file_id: int,
    decoder: str | None = Query(None, description="Décodeur à utiliser (par défaut, celui de l'encodeur)."),
    channel: str | None = Query(None, description="Canal à appliquer avant la restauration."),
    seed: int | None = Query(None, description="Graine aléatoire du canal."),
    error_rate: float | None = Query(None, ge=0, le=1),
    pts: float | None = Query(None, ge=0, le=1),
    pi: float | None = Query(None, ge=0, le=1),
    pd: float | None = Query(None, ge=0, le=1),
    db: Session = Depends(get_db),
):
    """Télécharge le fichier après canal, restauration par réplication et décodage."""
    record = db.get(DnaFile, file_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Fichier ADN introuvable.")

    try:
        channel_parameters = {
            name: value
            for name, value in {
                "error_rate": error_rate,
                "pts": pts,
                "pi": pi,
                "pd": pd,
            }.items()
            if value is not None
        }
        data = _decode_stored(
            record,
            decoder=decoder,
            channel=channel,
            channel_parameters=channel_parameters,
            seed=seed,
        )
    except ValueError as e:
        raise HTTPException(status_code=422, detail=f"Décodage impossible : {e}")

    if hashlib.sha256(data).hexdigest() != record.sha256:
        raise HTTPException(
            status_code=422,
            detail="Décodage impossible : la correction n'a pas permis de retrouver le fichier original.",
        )

    # Nom de téléchargement sûr : séparateurs de chemins neutralisés.
    safe_name = record.filename.replace("/", "_").replace("\\", "_")

    return Response(
        content=data,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_name}"'
        },
    )


def _build_decoder(slug: str):
    """Sélection du décodeur, miroir de `_build_encoder`."""
    if slug == "one2one":
        return One2OneDecoder()
    if slug == "gray":
        return GrayDecoder()
    raise ValueError(f"Décodeur '{slug}' inconnu. Choix possibles : one2one, gray.")


def _restore_stored(
    stored: str,
    bit_count: int,
    protection: str | None,
    protection_parameters: dict,
    channel_model: dict,
) -> str:
    """Annule la protection enregistrée; les anciennes lignes sont détectées par longueur."""
    if protection is None:
        if len(stored) == 3 * bit_count or len(stored) == 3 * (bit_count // 2):
            protection = "replication"
            protection_parameters = {"factor": 3}
        else:
            return stored

    if not protection:
        return stored

    parameters = {**protection_parameters, **channel_model}
    return ProtectionWrapper(_build_protection(protection, parameters)).restore(stored)["output"]


def _decode_stored(
    record: DnaFile,
    *,
    decoder: str | None = None,
    channel: str | None = None,
    channel_parameters: dict | None = None,
    seed: int | None = None,
) -> bytes:
    """Reconstruit le fichier en appliquant le canal et la protection choisis."""
    received = record.sequence
    if channel:
        channel_strategy = build_strategy(
            "channel",
            channel,
            seed=seed,
            **(channel_parameters or {}),
        )
        channel_result = ChannelWrapper(channel_strategy).transmit(received)
        has_indel_errors = any(
            error.get("type") in {"insertion", "deletion"}
            for error in channel_result["errors"]
        )
        if has_indel_errors and record.protection != "bcjr_ldpc":
            raise ValueError(
                "La protection enregistrée ne peut pas corriger les insertions ou suppressions."
            )
        received = channel_result["output"]

    if decoder and decoder != record.encoder:
        raise ValueError(
            f"Le décodeur '{decoder}' ne correspond pas à l'encodeur '{record.encoder}' du fichier."
        )

    try:
        protection_parameters = json.loads(record.protection_parameters or "{}")
    except json.JSONDecodeError as error:
        raise ValueError("Les paramètres de protection enregistrés sont invalides.") from error
    if not isinstance(protection_parameters, dict):
        raise ValueError("Les paramètres de protection enregistrés sont invalides.")

    channel_model = {}
    if channel and record.protection == "bcjr_ldpc":
        channel_definition = get_strategy("channel", channel).parameters
        effective_channel_parameters = {
            name: definition.get("default", 0)
            for name, definition in channel_definition.items()
            if name != "seed"
        }
        effective_channel_parameters.update(channel_parameters or {})
        if channel == "substitution":
            channel_model = {
                "pi": 0.0,
                "pd": 0.0,
                "pts": effective_channel_parameters.get("error_rate", 0.05),
            }
        else:
            channel_model = {
                name: effective_channel_parameters[name]
                for name in ("pi", "pd", "pts")
                if name in effective_channel_parameters
            }

    protected = _restore_stored(
        received,
        record.bit_count,
        record.protection,
        protection_parameters,
        channel_model,
    )
    bits = DecodeWrapper(_build_decoder(decoder or record.encoder)).decode(protected)
    if len(bits) != record.bit_count:
        raise ValueError(
            f"{len(bits)} bits décodés au lieu de {record.bit_count} attendus."
        )
    if len(bits) % 8 != 0:
        raise ValueError("Le nombre de bits décodés n'est pas un multiple de 8.")
    return bytes(int(bits[i:i + 8], 2) for i in range(0, len(bits), 8))
