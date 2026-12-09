import pytest

from app.core.base_protection import BaseProtection
from app.protections.replication_protection import ReplicationProtection
from app.wrappers.protection import ProtectionWrapper


@pytest.fixture
def protection():
    return ReplicationProtection(factor=3)


@pytest.fixture
def wrapper(protection):
    return ProtectionWrapper(protection)


class TestReplicationProtection:
    def test_herite_de_la_classe_abstraite(self, protection):
        assert isinstance(protection, BaseProtection)

    def test_protect_replique_chaque_base(self, protection):
        assert protection.protect("ATCG") == "AAATTTCCCGGG"

    def test_protect_sequence_vide(self, protection):
        assert protection.protect("") == ""

    def test_restore_sans_erreur(self, protection):
        result = protection.restore("AAATTTCCCGGG")
        assert result["output"] == "ATCG"
        assert result["corrections"] == []

    def test_restore_corrige_une_substitution(self, protection):
        # "AC" protege donne AAA CCC ; la 3e base du premier bloc est remplacee
        result = protection.restore("AATCCC")
        assert result["output"] == "AC"
        assert result["corrections"] == [
            {"block": 0, "index": 2, "received": "T", "corrected": "A"}
        ]

    def test_restore_blocs_incoherents_prennent_le_majoritaire(self, protection):
        # Blocs "ATT" et "TTC" : la base majoritaire est T dans les deux cas
        result = protection.restore("ATTTTCGGG")
        assert result["output"] == "TTG"
        assert len(result["corrections"]) == 2


class TestValidation:
    def test_protect_rejete_base_invalide(self, protection):
        with pytest.raises(ValueError):
            protection.protect("ATXG")

    def test_restore_longueur_invalide(self, protection):
        with pytest.raises(ValueError):
            protection.restore("AAAT")  # non multiple du facteur 3

    def test_facteur_invalide(self):
        with pytest.raises(ValueError):
            ReplicationProtection(factor=1)
        with pytest.raises(ValueError):
            ReplicationProtection(factor=2)
        with pytest.raises(ValueError):
            ReplicationProtection(factor=4)

    def test_facteur_valide_5(self):
        protection = ReplicationProtection(factor=5)
        assert protection.protect("AT") == "AAAAATTTTT"


class TestProtectionWrapper:
    def test_delegue_protect(self, wrapper, protection):
        assert wrapper.protect("ATCG") == protection.protect("ATCG")

    def test_delegue_restore(self, wrapper, protection):
        assert wrapper.restore("AAATTT") == protection.restore("AAATTT")

    def test_expose_la_strategie(self, wrapper, protection):
        assert wrapper.strategy is protection


from app.channels.canal_modele_1 import CanalModele1
from app.channels.substitution_channel import SubstitutionChannel
from app.protections.bcjr_ldpc_protection import BcjrLdpcProtection
from app.wrappers.channel import ChannelWrapper


@pytest.fixture
def bcjr_ldpc():
    return BcjrLdpcProtection()


@pytest.fixture
def bcjr_ldpc_wrapper(bcjr_ldpc):
    return ProtectionWrapper(bcjr_ldpc)


SEQUENCE_ADN = "ACGTTGCAATCGGCTA" * 10


class TestBcjrLdpcProtection:
    def test_herite_de_la_classe_abstraite(self, bcjr_ldpc):
        assert isinstance(bcjr_ldpc, BaseProtection)

    def test_protect_ajoute_code_et_marqueurs(self, bcjr_ldpc_wrapper, bcjr_ldpc):
        protege = bcjr_ldpc_wrapper.protect(SEQUENCE_ADN)
        assert len(protege) == bcjr_ldpc.longueur_bloc
        assert set(protege) <= set("ACGT")
        assert protege[bcjr_ldpc.nd] == "A"

    def test_aller_retour_sans_erreur(self, bcjr_ldpc_wrapper):
        result = bcjr_ldpc_wrapper.restore(bcjr_ldpc_wrapper.protect(SEQUENCE_ADN))
        assert result["output"] == SEQUENCE_ADN
        assert result["corrections"] == []
        assert result["failed_blocks"] == []

    def test_aller_retour_sequence_vide(self, bcjr_ldpc_wrapper):
        assert bcjr_ldpc_wrapper.restore(bcjr_ldpc_wrapper.protect(""))["output"] == ""

    def test_aller_retour_plusieurs_blocs(self, bcjr_ldpc_wrapper, bcjr_ldpc):
        sequence = SEQUENCE_ADN * 4
        protege = bcjr_ldpc_wrapper.protect(sequence)
        assert len(protege) > bcjr_ldpc.longueur_bloc
        assert bcjr_ldpc_wrapper.restore(protege)["output"] == sequence

    def test_corrige_insertions_suppressions_substitutions(self, bcjr_ldpc_wrapper):
        protege = bcjr_ldpc_wrapper.protect(SEQUENCE_ADN)
        canal = ChannelWrapper(CanalModele1(pts=0.01, pi=0.01, pd=0.01, seed=3))
        transmis = canal.transmit(protege)
        assert transmis["errors"]
        decodeur = ProtectionWrapper(BcjrLdpcProtection(pi=0.01, pd=0.01, pts=0.01))
        result = decodeur.restore(transmis["output"])
        assert result["output"] == SEQUENCE_ADN
        assert result["corrections"]

    def test_corrige_substitutions(self, bcjr_ldpc_wrapper):
        protege = bcjr_ldpc_wrapper.protect(SEQUENCE_ADN)
        transmis = ChannelWrapper(SubstitutionChannel(error_rate=0.05, seed=3)).transmit(protege)
        decodeur = ProtectionWrapper(BcjrLdpcProtection(pi=0.0, pd=0.0, pts=0.05))
        assert decodeur.restore(transmis["output"])["output"] == SEQUENCE_ADN

    def test_describe(self):
        description = BcjrLdpcProtection.describe()
        assert description["category"] == "protection"
        assert description["slug"] == "bcjr_ldpc"
        assert {"n", "dc", "nd", "pi", "pd", "pts"} <= set(description["parameters"])


class TestBcjrLdpcValidation:
    def test_protect_rejete_base_invalide(self, bcjr_ldpc):
        with pytest.raises(ValueError):
            bcjr_ldpc.protect("ATXG")

    def test_restore_rejete_base_invalide(self, bcjr_ldpc):
        with pytest.raises(ValueError):
            bcjr_ldpc.restore("ATXG")

    def test_longueur_de_code_invalide(self):
        with pytest.raises(ValueError):
            BcjrLdpcProtection(n=1201)
        with pytest.raises(ValueError):
            BcjrLdpcProtection(n=1200, nd=7)

    def test_probabilites_invalides(self):
        with pytest.raises(ValueError):
            BcjrLdpcProtection(pi=0.5, pd=0.5)
        with pytest.raises(ValueError):
            BcjrLdpcProtection(pts=-0.1)
