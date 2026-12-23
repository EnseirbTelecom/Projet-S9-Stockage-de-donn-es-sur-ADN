"""Tests des endpoints de stockage de fichiers ADN (`/files`)."""
import json

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.channels.canal_modele_1 import CanalModele1
from app.database import Base, get_db
from app.main import app


@pytest.fixture
def client():
    # Base SQLite en mémoire partagée entre les connexions de la session.
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    TestingSessionLocal = sessionmaker(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


class TestImport:
    def test_import_fichier_texte(self, client):
        response = client.post(
            "/files/import",
            files={"file": ("note.txt", b"ADN", "text/plain")},
        )
        assert response.status_code == 200
        body = response.json()
        assert body["filename"] == "note.txt"
        assert body["byte_size"] == 3
        assert body["bit_count"] == 24
        assert body["base_count"] == 24
        assert body["encoder"] == "one2one"
        assert len(body["sha256"]) == 64
        assert all(base in "ATCG" for base in body["preview"])
        assert len(body["short_sequence"]) == 20

    def test_import_binaire(self, client):
        data = bytes(range(256))
        body = client.post(
            "/files/import", files={"file": ("data.bin", data, "application/octet-stream")}
        ).json()
        assert body["byte_size"] == 256
        assert body["base_count"] == 2048

    def test_import_encodeur_gray(self, client):
        data = b"AB"  # 16 bits -> 8 bases (2 bits par base)
        body = client.post(
            "/files/import",
            params={"encoder": "gray"},
            files={"file": ("g.bin", data, "application/octet-stream")},
        ).json()
        assert body["encoder"] == "gray"
        assert body["bit_count"] == 16
        assert body["base_count"] == 8

    def test_import_protection_replication(self, client):
        files = {"file": ("p.txt", b"ABCD", "text/plain")}
        body = client.post(
            "/files/import",
            params={"protection": "replication", "seed": 7},
            files=files,
        ).json()
        # one2one : 4 octets -> 32 bits -> 32 bases, répliquées x3
        assert body["protection"] == "replication"
        assert body["bit_count"] == 32
        assert body["base_count"] == 96

        # La séquence stockée reste décodable après restauration
        sequence = client.get(f"/files/{body['id']}/download").content
        assert sequence == b"ABCD"

    def test_import_protection_bcjr_ldpc(self, client):
        original = b"BCJR"
        parameters = {
            "n": 1200,
            "dc": 6,
            "nd": 10,
            "pi": 0.01,
            "pd": 0.01,
            "pts": 0.01,
            "nb_it": 50,
        }
        response = client.post(
            "/files/import",
            params={
                "encoder": "gray",
                "protection": "bcjr_ldpc",
                "protection_parameters": json.dumps(parameters),
            },
            files={"file": ("bcjr.bin", original, "application/octet-stream")},
        )

        assert response.status_code == 200
        body = response.json()
        assert body["protection"] == "bcjr_ldpc"
        assert body["protection_parameters"] == parameters
        assert body["base_count"] > body["bit_count"] // 2
        assert client.get(f"/files/{body['id']}/download").content == original

    def test_import_protection_parametres_invalides_refuses(self, client):
        response = client.post(
            "/files/import",
            params={
                "protection": "bcjr_ldpc",
                "protection_parameters": '{"unknown": 1}',
            },
            files={"file": ("a.bin", b"abc", "application/octet-stream")},
        )
        assert response.status_code == 400

    def test_import_mecanisme_protection_inconnu(self, client):
        response = client.post(
            "/files/import",
            params={"protection": "hamming"},
            files={"file": ("a.txt", b"abc", "text/plain")},
        )
        assert response.status_code == 400

    def test_import_graine_reproductible(self, client):
        files = {"file": ("r.txt", b"seed", "text/plain")}
        body1 = client.post("/files/import", params={"seed": 42}, files=files).json()
        body2 = client.post("/files/import", params={"seed": 42}, files=files).json()
        assert body1["preview"] == body2["preview"]
        assert body1["sha256"] == body2["sha256"]

    def test_import_encodeur_inconnu(self, client):
        response = client.post(
            "/files/import",
            params={"encoder": "inconnu"},
            files={"file": ("a.txt", b"abc", "text/plain")},
        )
        assert response.status_code == 400

    def test_import_fichier_vide_refuse(self, client):
        response = client.post(
            "/files/import", files={"file": ("vide.txt", b"", "text/plain")}
        )
        assert response.status_code == 400

    def test_import_fichier_trop_lourd_refuse(self, client):
        response = client.post(
            "/files/import",
            files={"file": ("gros.bin", b"x" * (512 * 1024 + 1), "application/octet-stream")},
        )
        assert response.status_code == 413


class TestListe:
    def test_liste_apres_import(self, client):
        client.post("/files/import", files={"file": ("a.txt", b"aa", "text/plain")})
        client.post("/files/import", files={"file": ("b.txt", b"bb", "text/plain")})
        body = client.get("/files").json()
        assert len(body) == 2
        assert body[0]["filename"] == "b.txt"
        assert "sequence" not in body[0]

    def test_liste_contient_short_sequence(self, client):
        data = b"0123456789abcdef" * 32  # 512 octets -> 4096 bits -> 4096 bases
        client.post("/files/import", files={"file": ("long.bin", data, "application/octet-stream")})
        body = client.get("/files").json()

        assert "short_sequence" in body[0]
        assert len(body[0]["short_sequence"]) == 20
        assert all(base in "ATCG" for base in body[0]["short_sequence"])

        # Cohérence avec la séquence complète servie par /sequence
        complete = client.get(f"/files/{body[0]['id']}/sequence").text
        assert body[0]["short_sequence"] == complete[:20]


class TestSequence:
    def test_sequence_brute(self, client):
        body = client.post(
            "/files/import", files={"file": ("a.txt", b"abc", "text/plain")}
        ).json()

        response = client.get(f"/files/{body['id']}/sequence")
        assert response.status_code == 200
        sequence = response.text
        assert len(sequence) == body["base_count"] == body["bit_count"]
        assert all(base in "ATCG" for base in sequence)

    def test_sequence_preview(self, client):
        body = client.post(
            "/files/import", files={"file": ("a.txt", b"abcdefgh", "text/plain")}
        ).json()

        response = client.get(f"/files/{body['id']}/sequence", params={"preview": 10})
        assert response.status_code == 200
        assert len(response.text) == 10

    def test_sequence_inconnu(self, client):
        response = client.get("/files/999/sequence")
        assert response.status_code == 404


class TestTelechargement:
    def test_aller_retour_contenu_original(self, client):
        original = "Contenu à encoder : Héllo ✓ 42"
        body = client.post(
            "/files/import", files={"file": ("doc.txt", original.encode("utf-8"), "text/plain")}
        ).json()

        response = client.get(f"/files/{body['id']}/download")
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("application/octet-stream")
        assert "attachment" in response.headers["content-disposition"]
        assert response.headers["content-disposition"].endswith('doc.txt"')
        assert response.content == original.encode("utf-8")

    def test_aller_retour_binaire(self, client):
        original = bytes(range(256))
        body = client.post(
            "/files/import",
            files={"file": ("data.bin", original, "application/octet-stream")},
        ).json()

        response = client.get(f"/files/{body['id']}/download")
        assert response.status_code == 200
        assert response.content == original

    def test_aller_retour_gray(self, client):
        original = "Décodage Gray ✓"
        body = client.post(
            "/files/import",
            params={"encoder": "gray"},
            files={"file": ("g.txt", original.encode("utf-8"), "text/plain")},
        ).json()

        response = client.get(f"/files/{body['id']}/download")
        assert response.status_code == 200
        assert response.content == original.encode("utf-8")

    def test_aller_retour_protection_replication(self, client):
        original = b"ABCD"
        body = client.post(
            "/files/import",
            params={"protection": "replication", "seed": 7},
            files={"file": ("p.txt", original, "text/plain")},
        ).json()

        response = client.get(f"/files/{body['id']}/download")
        assert response.status_code == 200
        assert response.content == original

    def test_telechargement_bcjr_avec_canal_modele1_configure(self, client):
        original = b"BCJR"
        body = client.post(
            "/files/import",
            params={"encoder": "gray", "protection": "bcjr_ldpc"},
            files={"file": ("bcjr.bin", original, "application/octet-stream")},
        ).json()
        stored_sequence = client.get(f"/files/{body['id']}/sequence").text
        simulation = CanalModele1(
            pi=0.002, pd=0, pts=0, seed=1
        ).transmit(stored_sequence)
        assert any(error["type"] == "insertion" for error in simulation["errors"])

        response = client.get(
            f"/files/{body['id']}/download",
            params={
                "decoder": "gray",
                "channel": "modele1",
                "pi": 0.002,
                "pd": 0,
                "pts": 0,
                "seed": 1,
            },
        )

        assert response.status_code == 200
        assert response.content == original

    def test_aller_retour_gray_protection_replication(self, client):
        original = "Protégé ✓"
        body = client.post(
            "/files/import",
            params={"encoder": "gray", "protection": "replication"},
            files={"file": ("gp.txt", original.encode("utf-8"), "text/plain")},
        ).json()
        assert body["base_count"] == 3 * body["bit_count"] // 2

        response = client.get(f"/files/{body['id']}/download")
        assert response.status_code == 200
        assert response.content == original.encode("utf-8")

    def test_telechargement_avec_chaine_configuree_sans_erreur(self, client):
        original = b"chaine configuree"
        body = client.post(
            "/files/import",
            params={"encoder": "gray", "protection": "replication"},
            files={"file": ("chaine.bin", original, "application/octet-stream")},
        ).json()

        response = client.get(
            f"/files/{body['id']}/download",
            params={
                "decoder": "gray",
                "channel": "substitution",
                "error_rate": 0,
                "seed": 12,
            },
        )

        assert response.status_code == 200
        assert response.content == original

    def test_telechargement_refuse_decodeur_incompatible(self, client):
        body = client.post(
            "/files/import",
            params={"protection": "replication"},
            files={"file": ("chaine.bin", b"ABCD", "application/octet-stream")},
        ).json()

        response = client.get(
            f"/files/{body['id']}/download",
            params={"decoder": "gray"},
        )

        assert response.status_code == 422
        assert "ne correspond pas à l'encodeur" in response.json()["detail"]

    def test_telechargement_refuse_insertions_non_corrigeables(self, client):
        body = client.post(
            "/files/import",
            params={"protection": "replication"},
            files={"file": ("chaine.bin", b"ABCD", "application/octet-stream")},
        ).json()

        response = client.get(
            f"/files/{body['id']}/download",
            params={"channel": "modele1", "pi": 1, "pts": 0, "pd": 0, "seed": 2},
        )

        assert response.status_code == 422
        assert "ne peut pas corriger les insertions ou suppressions" in response.json()["detail"]

    def test_telechargement_refuse_fichier_altere_par_le_canal(self, client):
        original = bytes(range(32))
        body = client.post(
            "/files/import",
            params={"protection": "replication"},
            files={"file": ("bruit.bin", original, "application/octet-stream")},
        ).json()

        response = client.get(
            f"/files/{body['id']}/download",
            params={"channel": "substitution", "error_rate": 1, "seed": 5},
        )

        assert response.status_code == 422
        assert "la correction n'a pas permis" in response.json()["detail"]

    def test_telechargement_inconnu(self, client):
        response = client.get("/files/999/download")
        assert response.status_code == 404


class TestRenommage:
    def test_renommer_fichier(self, client):
        body = client.post(
            "/files/import", files={"file": ("ancien.txt", b"abc", "text/plain")}
        ).json()

        response = client.patch(f"/files/{body['id']}", json={"filename": "nouveau.txt"})
        assert response.status_code == 200
        assert response.json()["filename"] == "nouveau.txt"

        listing = client.get("/files").json()
        assert listing[0]["filename"] == "nouveau.txt"

    def test_renommage_nom_reflete_dans_telechargement(self, client):
        body = client.post(
            "/files/import", files={"file": ("a.txt", b"abc", "text/plain")}
        ).json()
        client.patch(f"/files/{body['id']}", json={"filename": "b.txt"})
        disposition = client.get(f"/files/{body['id']}/download").headers["content-disposition"]
        assert disposition.endswith('b.txt"')

    def test_renommer_nom_vide_refuse(self, client):
        body = client.post(
            "/files/import", files={"file": ("a.txt", b"abc", "text/plain")}
        ).json()
        response = client.patch(f"/files/{body['id']}", json={"filename": "   "})
        assert response.status_code == 400

    def test_renommer_inconnu(self, client):
        response = client.patch("/files/999", json={"filename": "x.txt"})
        assert response.status_code == 404


class TestSuppression:
    def test_supprimer_fichier(self, client):
        body = client.post(
            "/files/import", files={"file": ("a.txt", b"abc", "text/plain")}
        ).json()

        response = client.delete(f"/files/{body['id']}")
        assert response.status_code == 200
        assert response.json() == {"deleted": True, "id": body["id"]}

        assert client.get("/files").json() == []
        assert client.get(f"/files/{body['id']}/download").status_code == 404

    def test_supprimer_inconnu(self, client):
        response = client.delete("/files/999")
        assert response.status_code == 404
