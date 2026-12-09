"""Registre central des implémentations de la chaîne de transmission.

Pour rendre une nouvelle implémentation disponible dans l'API et le site :

1. créer la classe dans son dossier (`encoders/`, `decoders/`, `channels/`,
   `protections/`, ...), hériter de la classe abstraite de sa catégorie et
   renseigner les attributs de classe `slug`, `name`, `description` et
   `parameters` (le petit JSON de description) ;
2. ajouter la classe au dictionnaire de sa catégorie dans `REGISTRY`.

`GET /catalog` expose ensuite automatiquement le JSON de description de
chaque implémentation, qui est consommé par le site web.
"""
import inspect

from app.encoders.one2one_encoder import One2OneEncoder
from app.encoders.gray_encoder import GrayEncoder

from app.decoders.one2one_decoder import One2OneDecoder
from app.decoders.gray_decoder import GrayDecoder

from app.channels.substitution_channel import SubstitutionChannel
from app.channels.canal_modele_1 import CanalModele1

from app.protections.replication_protection import ReplicationProtection
from app.protections.bcjr_ldpc_protection import BcjrLdpcProtection

REGISTRY = {
    "encoder": {
        "gray" : GrayEncoder,
        "one2one": One2OneEncoder
    },
    "decoder": {
        "gray" : GrayDecoder,
        "one2one": One2OneDecoder
    },
    "channel": {
        "modele1" :CanalModele1,
        "substitution": SubstitutionChannel
    },
    "protection": {
        "replication": ReplicationProtection,
        "bcjr_ldpc": BcjrLdpcProtection,
    },
}


def get_strategy(category: str, slug: str):
    """Retourne la classe d'implémentation demandée.

    Raises:
        ValueError: si la catégorie ou le slug est inconnu.
    """
    try:
        return REGISTRY[category][slug]
    except KeyError:
        available = (
            ", ".join(sorted(REGISTRY[category]))
            if category in REGISTRY
            else f"catégorie '{category}' inexistante"
        )
        raise ValueError(
            f"Stratégie '{slug}' inconnue pour la catégorie '{category}'. "
            f"Choix possibles : {available}."
        )


def build_strategy(category: str, slug: str, **kwargs):
    """Instancie l'implémentation de manière générique.

    Seuls les paramètres réellement acceptés par le constructeur de la
    classe sont passés : le site (ou la chaîne) peut transmettre des
    paramètres en surplus sans que cela ne casse les implémentations
    dont ils ne sont pas pertinents.
    """
    cls = get_strategy(category, slug)
    accepted = inspect.signature(cls.__init__).parameters
    filtered = {name: value for name, value in kwargs.items() if name in accepted}
    return cls(**filtered)
