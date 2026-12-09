import math

import numpy as np

from app.core.base_protection import BaseProtection
from app.protections.bcjr_ldpc_outils import bcjr, bp, code_ldpc, lfsr

BASES = "ACGT"
MARQUEUR = "A"
DV = 3
TAILLE_ENTETE = 32


class BcjrLdpcProtection(BaseProtection):
    """Protection par code LDPC + marqueurs de synchronisation.

    protect : la séquence (avec un en-tête donnant sa longueur) est découpée
    en blocs, chaque bloc est encodé par un code LDPC (matrice PEG), brouillé
    par un LFSR, puis un marqueur A est inséré tous les `nd` nucléotides.

    restore : un décodeur BCJR suit la dérive due aux insertions et
    suppressions grâce aux marqueurs et calcule la probabilité de chaque base ;
    ces probabilités sont converties en LLR puis corrigées par propagation de
    croyance (LDPC).
    """

    slug = "bcjr_ldpc"
    name = "LDPC + marqueurs (décodage BCJR)"
    description = (
        "Ajoute un code correcteur LDPC et un marqueur A à intervalles réguliers (toutes les 10 bases par défaut). "
        "À la réception, un décodeur BCJR utilise les marqueurs pour retrouver "
        "l'alignement malgré les insertions et suppressions, puis le décodeur "
        "LDPC corrige les erreurs restantes (substitutions et bases douteuses)."
    )
    parameters = {
        "n": {
            "type": "integer",
            "default": 1200,
            "min": 60,
            "label": "Longueur du mot de code LDPC (bits)",
        },
        "dc": {
            "type": "integer",
            "default": 6,
            "min": 4,
            "label": "Degré des nœuds de parité (rendement ≈ 1 − 3/dc)",
        },
        "nd": {
            "type": "integer",
            "default": 10,
            "min": 1,
            "label": "Nombre de bases de données entre deux marqueurs",
        },
        "pi": {
            "type": "number",
            "default": 0.01,
            "min": 0.0,
            "max": 1.0,
            "label": "Probabilité d'insertion supposée par le décodeur",
        },
        "pd": {
            "type": "number",
            "default": 0.01,
            "min": 0.0,
            "max": 1.0,
            "label": "Probabilité de suppression supposée par le décodeur",
        },
        "pts": {
            "type": "number",
            "default": 0.01,
            "min": 0.0,
            "max": 1.0,
            "label": "Probabilité de substitution supposée par le décodeur",
        },
        "nb_it": {
            "type": "integer",
            "default": 50,
            "min": 1,
            "label": "Nombre maximal d'itérations du décodeur LDPC",
        },
    }

    def __init__(self, n=1200, dc=6, nd=10, pi=0.01, pd=0.01, pts=0.01, nb_it=50):
        if n <= 0 or n % 2 != 0 or n % dc != 0 or (n // 2) % nd != 0:
            raise ValueError(
                "n doit être pair, multiple de dc, et n/2 doit être un multiple de nd."
            )
        if dc <= DV or nd < 1 or nb_it < 1:
            raise ValueError("Il faut dc > 3, nd >= 1 et nb_it >= 1.")
        if not all(0 <= p < 1 for p in (pi, pd, pts)) or pi + pd + pts >= 1:
            raise ValueError("Les probabilités doivent être dans [0, 1[ et de somme < 1.")

        self.n = n
        self.dc = dc
        self.nd = nd
        self.pi = pi
        self.pd = pd
        self.pts = pts
        self.nb_it = nb_it
        self.H, self.G, self.libres, self.lignes, self.colonnes = code_ldpc(n, DV, dc)
        self.k = self.G.shape[0]
        self.s = lfsr(n)
        self.longueur_bloc = n // 2 + (n // 2) // nd

    def verifier(self, data):
        if not all(base in BASES for base in data):
            raise ValueError("La séquence doit contenir uniquement les bases A, T, C et G.")

    def ajouter_marqueurs(self, nuc):
        return "".join(nuc[k:k + self.nd] + MARQUEUR for k in range(0, len(nuc), self.nd))

    def protect(self, data: str) -> str:
        self.verifier(data)
        entete = np.array([int(b) for b in format(len(data), f"0{TAILLE_ENTETE}b")], dtype=np.uint8)
        valeurs = np.frombuffer(data.encode("ascii"), dtype=np.uint8)
        valeurs = np.searchsorted(np.frombuffer(b"ACGT", dtype=np.uint8), valeurs)
        bits = np.concatenate([entete, np.stack([valeurs >> 1, valeurs & 1], axis=1).ravel()]).astype(np.uint8)
        nb_blocs = max(1, math.ceil(len(bits) / self.k))
        bits = np.concatenate([bits, np.zeros(nb_blocs * self.k - len(bits), dtype=np.uint8)])

        mots = (bits.reshape(nb_blocs, self.k).astype(np.float32) @ self.G.astype(np.float32)) % 2
        mots = mots.astype(np.uint8) ^ self.s
        symboles = (2 * mots[:, 0::2] + mots[:, 1::2]).ravel()
        nuc = np.array(list(BASES))[symboles]
        return self.ajouter_marqueurs("".join(nuc))

    def restore(self, data: str) -> dict:
        self.verifier(data)
        nb_blocs = max(1, round(len(data) / self.longueur_bloc))
        N = nb_blocs * self.longueur_bloc

        with np.errstate(divide="ignore", invalid="ignore"):
            app = bcjr(data, N, self.nd, MARQUEUR, self.pi, self.pd, self.pts)
        app = np.clip(np.nan_to_num(app, nan=0.25), 1e-12, 1.0)
        llr = np.zeros(2 * len(app))
        llr[0::2] = np.log((app[:, 0] + app[:, 1]) / (app[:, 2] + app[:, 3]))
        llr[1::2] = np.log((app[:, 0] + app[:, 2]) / (app[:, 1] + app[:, 3]))
        dures = app.argmax(axis=1)

        message = []
        corrections = []
        blocs_en_echec = []
        for b in range(nb_blocs):
            llr_b = llr[b * self.n:(b + 1) * self.n]
            llr_b = np.where(self.s == 1, -llr_b, llr_b)
            x_hat, _, converge = bp(llr_b, self.H, self.lignes, self.colonnes, self.nb_it)
            if not converge:
                blocs_en_echec.append(b)
            message += x_hat[self.libres].tolist()

            mot = x_hat ^ self.s
            corriges = 2 * mot[0::2] + mot[1::2]
            for i in np.nonzero(corriges != dures[b * self.n // 2:(b + 1) * self.n // 2])[0]:
                g = b * self.n // 2 + int(i)
                corrections.append({
                    "block": b,
                    "index": g + g // self.nd,
                    "received": BASES[dures[g]],
                    "corrected": BASES[corriges[i]],
                })

        longueur = int("".join(map(str, message[:TAILLE_ENTETE])), 2)
        reste = message[TAILLE_ENTETE:]
        longueur = min(longueur, len(reste) // 2)
        output = "".join(BASES[2 * reste[2 * i] + reste[2 * i + 1]] for i in range(longueur))

        return {
            "output": output,
            "corrections": corrections,
            "failed_blocks": blocs_en_echec,
        }
