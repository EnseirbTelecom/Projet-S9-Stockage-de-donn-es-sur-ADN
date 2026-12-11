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

from fastapi import APIRouter, Depends, HTTPException, UploadFile, Query
from fastapi.responses import Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import DnaFile, get_db
from app.decoders.gray_decoder import GrayDecoder
from app.decoders.one2one_decoder import One2OneDecoder
from app.encoders.gray_encoder import GrayEncoder
from app.encoders.one2one_encoder import One2OneEncoder
from app.protections.replication_protection import ReplicationProtection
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


def _build_protection(slug: str):
    """Sélection du mécanisme de protection ('replication' actuellement)."""
    if slug == "replication":
        return ReplicationProtection(factor=3)
    raise ValueError(f"Mécanisme de protection '{slug}' inconnu. Choix possibles : replication.")


def _bits_from_bytes(data: bytes) -> str:
    return "".join(f"{byte:08b}" for byte in data)


@router.post("/import")
async def import_file(
    file: UploadFile,
    encoder: str = Query("one2one", description="Slug de l'encodeur (one2one, gray)."),
    protection: str = Query("", description="Mécanisme de protection ('replication') ou vide."),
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

        # Protection optionnelle : la séquence stockée est alors la version
        # protégée (redondante), comme dans la chaîne de transmission.
        stored = dna
        if protection:
            stored = ProtectionWrapper(_build_protection(protection)).protect(dna)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    record = DnaFile(
        filename=file.filename,
        sha256=hashlib.sha256(data).hexdigest(),
        byte_size=len(data),
        bit_count=len(bits),
        base_count=len(stored),
        encoder=encoder,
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
def download_dna(file_id: int, db: Session = Depends(get_db)):
    """Télécharge le fichier original, décodé depuis la séquence stockée.

    La séquence est relue directement depuis la base, sans transmission :
    le canal est donc à probabilité d'erreur nulle par défaut. On annule
    la protection éventuelle puis on décode l'encodeur utilisé à l'import.
    """
    record = db.get(DnaFile, file_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Fichier ADN introuvable.")

    try:
        data = _decode_stored(record)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=f"Décodage impossible : {e}")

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


def _restore_stored(stored: str, bit_count: int) -> str:
    """Annule la protection de la séquence stockée, s'il y en a une.

    La protection n'est pas persistée : elle se déduit sans ambiguïté des
    longueurs (réplication x3 multiplie par 3 le nombre de bases de la
    séquence encodée, qui vaut `bit_count` en one2one et `bit_count / 2`
    en Gray). Séquence relue sans canal : aucune correction de bruit à
    faire, le vote majoritaire retombe donc sur la base émise.
    """
    if len(stored) == 3 * bit_count or len(stored) == 3 * (bit_count // 2):
        return ReplicationProtection(factor=3).restore(stored)["output"]
    return stored


def _decode_stored(record: DnaFile) -> bytes:
    """Reconstruit les octets du fichier original depuis la séquence stockée."""
    protected = _restore_stored(record.sequence, record.bit_count)
    bits = DecodeWrapper(_build_decoder(record.encoder)).decode(protected)
    if len(bits) != record.bit_count:
        raise ValueError(
            f"{len(bits)} bits décodés au lieu de {record.bit_count} attendus."
        )
    if len(bits) % 8 != 0:
        raise ValueError("Le nombre de bits décodés n'est pas un multiple de 8.")
    return bytes(int(bits[i:i + 8], 2) for i in range(0, len(bits), 8))
