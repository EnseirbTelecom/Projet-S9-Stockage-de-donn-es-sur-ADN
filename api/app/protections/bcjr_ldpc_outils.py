"""Briques de calcul de la protection LDPC + marqueurs (décodage BCJR).

- `bcjr` : décodeur BCJR sur la dérive (insertions / suppressions) d'un brin
  contenant des marqueurs connus ; renvoie P(A), P(C), P(G), P(T) pour chaque
  nucléotide de données.
- `peg` : construction d'une matrice de parité LDPC régulière par l'algorithme
  PEG (Progressive Edge-Growth).
- `generatrice` : matrice génératrice systématique associée à H.
- `bp` : décodeur LDPC par propagation de croyance (somme-produit).
- `lfsr` : suite pseudo-aléatoire de brouillage (polynôme 1 + x^14 + x^15).
"""
from functools import lru_cache

import numpy as np


def decale(v, s):
    w = np.zeros_like(v)
    if s > 0:
        w[s:] = v[:-s]
    elif s < 0:
        w[:s] = v[-s:]
    else:
        w[:] = v
    return w


def bcjr(y, N, Nd, marqueur, pI, pD, pS, Imax=2):
    y = np.array(["ACGT".index(b) for b in y], dtype=int)
    marqueur = np.array(["ACGT".index(b) for b in marqueur], dtype=int)
    Np = len(y)
    Nm = len(marqueur)
    pT = 1 - pI - pD
    pS = max(pS / pT, 1e-6)

    pos = np.arange(N) % (Nd + Nm)
    est_marqueur = pos >= Nd
    prior = np.full((N, 4), 0.25)
    prior[est_marqueur] = 0
    prior[est_marqueur, marqueur[pos[est_marqueur] - Nd]] = 1

    Dmax = int(5 * np.sqrt(N * (pI + pD))) + abs(Np - N) + 5
    D = 2 * Dmax + 1
    d = np.arange(-Dmax, Dmax + 1)

    def gamma(i, L):
        g = np.zeros((D, 4))
        r = i + d
        ok = (r >= 0) & (r + L <= Np)
        if L == 0:
            g[ok] = pD
            return g
        j = np.where(ok)[0]
        Q = np.full((len(j), 4), pS / 3)
        Q[np.arange(len(j)), y[r[j] + L - 1]] = 1 - pS
        g[j] = (pI / 4) ** (L - 1) * pT * Q
        if L <= Imax:
            g[j] += (pI / 4) ** L * pD
        return g

    alpha = np.zeros((N + 1, D))
    alpha[0, Dmax] = 1
    for i in range(N):
        for L in range(Imax + 2):
            alpha[i + 1] += decale(alpha[i] * (gamma(i, L) @ prior[i]), L - 1)
        total = alpha[i + 1].sum()
        alpha[i + 1] = alpha[i + 1] / total if total > 0 else 1 / D

    beta = np.zeros(D)
    beta[Np - N + Dmax] = 1
    app = np.zeros((N, 4))
    for i in range(N - 1, -1, -1):
        b = np.zeros(D)
        for L in range(Imax + 2):
            g = gamma(i, L)
            bs = decale(beta, 1 - L)
            app[i] += (alpha[i] * bs) @ g
            b += (g @ prior[i]) * bs
        app[i] *= prior[i]
        total = app[i].sum()
        app[i] = app[i] / total if total > 0 else prior[i]
        total = b.sum()
        beta = b / total if total > 0 else np.full(D, 1 / D)

    return app[~est_marqueur]


def peg(n, dv, dc, graine=0):
    rng = np.random.default_rng(graine)
    m = n * dv // dc
    voisins_v = [[] for _ in range(n)]
    voisins_c = [[] for _ in range(m)]
    degre_c = np.zeros(m, dtype=int)
    for j in range(n):
        for k in range(dv):
            S = [i for i in range(m) if degre_c[i] < dc]
            if k == 0:
                C = S
            else:
                atteints_c = set(voisins_v[j])
                atteints_v = {j}
                front_c = set(voisins_v[j])
                C = None
                while C is None:
                    non_atteints = [i for i in S if i not in atteints_c]
                    nouveaux_v = {v for c in front_c for v in voisins_c[c]} - atteints_v
                    atteints_v |= nouveaux_v
                    nouveaux_c = {c for v in nouveaux_v for c in voisins_v[v]} - atteints_c
                    if not nouveaux_c:
                        C = non_atteints if non_atteints else [i for i in S if i not in voisins_v[j]]
                    elif non_atteints and all(i in nouveaux_c for i in non_atteints):
                        C = non_atteints
                    else:
                        atteints_c |= nouveaux_c
                        front_c = nouveaux_c
                if not C:
                    C = [i for i in range(m) if i not in voisins_v[j]]
            dmin = min(degre_c[i] for i in C)
            i = rng.choice([i for i in C if degre_c[i] == dmin])
            voisins_v[j].append(i)
            voisins_c[i].append(j)
            degre_c[i] += 1
    H = np.zeros((m, n), dtype=np.uint8)
    for j in range(n):
        H[voisins_v[j], j] = 1
    return H


def generatrice(H):
    m, n = H.shape
    A = H.copy()
    piv = []
    r = 0
    for c in range(n):
        lignes = np.where(A[r:, c] == 1)[0]
        if len(lignes) == 0:
            continue
        p = r + lignes[0]
        A[[r, p]] = A[[p, r]]
        autres = np.where(A[:, c] == 1)[0]
        autres = autres[autres != r]
        A[autres] ^= A[r]
        piv.append(c)
        r += 1
        if r == m:
            break
    libres = [c for c in range(n) if c not in set(piv)]
    G = np.zeros((len(libres), n), dtype=np.uint8)
    for j, c in enumerate(libres):
        G[j, c] = 1
        G[j, piv] = A[:len(piv), c]
    return G, np.array(libres)


@lru_cache(maxsize=8)
def code_ldpc(n, dv, dc, graine=0):
    H = peg(n, dv, dc, graine)
    G, libres = generatrice(H)
    lignes, colonnes = np.nonzero(H)
    return H, G, libres, lignes.astype(np.int32), colonnes.astype(np.int32)


def bp(Ly, H, lignes, colonnes, nb_it=50):
    m, n = H.shape
    c2v = np.zeros(len(lignes))
    x_hat = (Ly < 0).astype(np.uint8)
    for it in range(1, nb_it + 1):
        total = Ly + np.bincount(colonnes, weights=c2v, minlength=n)
        v2c = total[colonnes] - c2v
        t = np.tanh(np.clip(v2c, -30.0, 30.0) / 2)
        abs_t = np.abs(t)
        est_nul = abs_t < 1e-15
        est_neg = t < 0
        nb_nuls = np.bincount(lignes[est_nul], minlength=m)
        nb_negs = np.bincount(lignes[est_neg], minlength=m)
        log_t = np.where(est_nul, 0.0, np.log(np.maximum(abs_t, 1e-15)))
        somme_log = np.bincount(lignes, weights=log_t, minlength=m)
        autres_nuls = nb_nuls[lignes] - est_nul
        signe = np.where((nb_negs[lignes] - est_neg) & 1, -1.0, 1.0)
        produit = np.where(autres_nuls > 0, 0.0, signe * np.exp(somme_log[lignes] - log_t))
        c2v = 2 * np.arctanh(np.clip(produit, -0.999999, 0.999999))
        llr = Ly + np.bincount(colonnes, weights=c2v, minlength=n)
        x_hat = (llr < 0).astype(np.uint8)
        if not np.any(np.bincount(lignes[x_hat[colonnes] == 1], minlength=m) & 1):
            return x_hat, it, True
    return x_hat, nb_it, False


def lfsr(n, graine=0b100101010000000):
    etat = graine
    s = np.zeros(n, dtype=np.uint8)
    for k in range(n):
        b = ((etat >> 14) ^ (etat >> 13)) & 1
        s[k] = b
        etat = ((etat << 1) | b) & 0x7FFF
    return s
