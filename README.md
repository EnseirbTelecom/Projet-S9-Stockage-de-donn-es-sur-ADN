# Projet-S9-Stockage-de-donn-es-sur-ADN

![CI](https://github.com/ORGANISATION/DEPOT/actions/workflows/ci.yml/badge.svg)

> Remplacer `ORGANISATION/DEPOT` ci-dessus par le nom réel du dépôt GitHub
> (par exemple `ttrepant/projet-s9-adn`) une fois le dépôt distant créé.
> La documentation complète de la CI pour les collaborateurs se trouve dans
> [`docs/CI.md`](docs/CI.md).

# Développement de la chaîne de communication

## 1. Architecture générale

Chaque nouvel élément de la chaîne de communication (encodeur, décodeur, canal de transmission, mécanisme de correction d'erreurs, etc.) doit respecter une architecture commune reposant sur trois éléments :

1. **Une classe abstraite**, placée dans `core/`, qui définit le comportement attendu de l'élément.
2. **Un wrapper**, placé dans `wrappers/`, qui fournit une interface commune permettant d'utiliser les différentes implémentations.
3. **Une implémentation concrète**, placée dans le dossier correspondant à la catégorie de l'élément (`encoders/`, `decoders/`, `channels/`, etc.).

### Métadonnées et catalogue

Chaque implémentation décrit son identité par des **attributs de classe** — `slug`, `name`, `description` et `parameters` — hérités du contrat de sa classe abstraite. La méthode `describe()` retourne ce petit JSON :

```json
{
  "category": "channel",
  "slug": "substitution",
  "name": "Canal à substitutions",
  "description": "Modélise les erreurs de synthèse / séquençage...",
  "parameters": { "error_rate": { "type": "number", "default": 0.05 }, "seed": { "type": "integer" } }
}
```

Les implémentations sont enregistrées dans le **registre central** `api/app/catalog.py` (`REGISTRY`). L'endpoint `GET /catalog` retourne le JSON de description de chaque implémentation, groupé par catégorie : c'est ce catalogue qui alimente les sélecteurs de stratégies et les descriptions du site web. **Ajouter une implémentation ne demande donc aucune modification du frontend** : classe + entrée dans `REGISTRY`, et le site s'adapte.

Chaque nouvel élément doit également être accessible depuis l'API pour pouvoir être testé individuellement et intégré à la chaîne complète.

## 2. Étapes d'implémentation

### Étape 1 : Créer la classe abstraite dans `core/`

La classe abstraite définit le contrat que toutes les implémentations d'une même catégorie doivent respecter.

Elle doit :
- Hériter de `ABC`.
- Définir les méthodes communes à toutes les implémentations à l'aide de `@abstractmethod`.
- Définir les paramètres et les types de retour attendus.

Exemple de structure :

```python
from abc import ABC, abstractmethod

class BaseElement(ABC):

    @abstractmethod
    def process(self, data):
        pass
```

Le nom de la classe et celui des méthodes doivent être adaptés à la catégorie concernée.

### Étape 2 : Créer le wrapper dans `wrappers/`

Le wrapper permet de manipuler les différentes implémentations à travers une interface commune.

Il doit :
- Recevoir une instance d'une implémentation concrète.
- Vérifier ou garantir la compatibilité avec la classe abstraite correspondante.
- Exposer les méthodes permettant d'utiliser l'élément.
- Centraliser, si nécessaire, les opérations communes aux différentes implémentations.

Exemple de structure :

```python
class Element:

    def __init__(self, strategy):
        self.strategy = strategy

    def process(self, data):
        return self.strategy.process(data)
```

Le wrapper ne doit pas contenir la logique métier propre à une implémentation particulière.

### Étape 3 : Créer l'implémentation dans le dossier correspondant

L'implémentation concrète doit être placée dans le dossier dédié à sa catégorie.

Exemples :
- `encoders/` : algorithmes d'encodage.
- `decoders/` : algorithmes de décodage.
- `channels/` : modèles de canaux de transmission.
- Autres dossiers selon les besoins de la chaîne.

Chaque implémentation doit :
- Hériter de la classe abstraite correspondante.
- Implémenter toutes les méthodes abstraites.
- Contenir uniquement la logique métier qui lui est propre.
- Respecter les entrées et sorties définies par la classe abstraite.

Exemple :

```python
from app.core.base_element import BaseElement

class MyElement(BaseElement):

    def process(self, data):
        # Implémentation de l'algorithme
        return data
```

### Étape 4 : Ajouter un endpoint de test dans `routers/tests.py`

Chaque nouvelle implémentation doit disposer d'un endpoint permettant de la tester indépendamment du reste de la chaîne.

Dans `tests.py`, il faut :
1. Importer la nouvelle implémentation.
2. Importer le wrapper correspondant.
3. Ajouter l'implémentation dans le mécanisme de sélection des algorithmes (le registre `REGISTRY` dans `api/app/catalog.py`).
4. Appeler le wrapper pour exécuter le traitement.
5. Retourner le résultat au format JSON.
6. Gérer les erreurs avec des exceptions HTTP adaptées.

L'objectif est de pouvoir vérifier le fonctionnement de chaque composant indépendamment des autres.

Les endpoints de test doivent rester regroupés dans le router dédié aux tests.

### Étape 5 : Mettre à jour l'endpoint de communication globale

Si le nouvel élément intervient dans la chaîne de communication complète, il faut également mettre à jour l'endpoint correspondant dans `routers/communication.py`.

Il faut notamment :
- Importer le wrapper et l'implémentation nécessaires.
- Ajouter l'élément à l'étape appropriée de la chaîne.
- Respecter l'ordre d'exécution des différents traitements.
- Assurer la compatibilité entre les données produites par l'étape précédente et celles attendues par la suivante.
- Adapter les paramètres de configuration de la chaîne si nécessaire.

L'endpoint global doit orchestrer les différents composants sans reproduire leur logique métier.

## 3. Vérifications avant de proposer une Pull Request

Avant de soumettre une modification, vérifier les points suivants :

- [ ] La classe abstraite est présente dans `core/` si une nouvelle catégorie d'élément est créée.
- [ ] Le wrapper est présent dans `wrappers/`.
- [ ] L'implémentation concrète est présente dans le dossier correspondant.
- [ ] Les métadonnées (`slug`, `name`, `description`, `parameters`) sont renseignées et l'implémentation est enregistrée dans `REGISTRY` (`api/app/catalog.py`) — le site web s'adapte automatiquement via `GET /catalog`.
- [ ] Toutes les méthodes abstraites sont implémentées.
- [ ] L'élément est accessible via un endpoint dans `routers/tests.py`.
- [ ] Les entrées et sorties sont correctement validées.
- [ ] Les erreurs sont correctement gérées.
- [ ] L'endpoint global de communication est mis à jour si nécessaire.
- [ ] Les tests individuels et les tests de la chaîne complète sont fonctionnels.
- [ ] La documentation est mise à jour si de nouveaux paramètres ou comportements sont introduits.

## 4. Principes d'architecture à respecter

Quelques règles doivent être conservées tout au long du développement :

- **Séparation des responsabilités :** la logique métier appartient aux implémentations concrètes, pas aux wrappers ni aux endpoints.
- **Modularité :** chaque élément doit pouvoir être développé et testé indépendamment.
- **Extensibilité :** ajouter un nouvel algorithme ne doit pas nécessiter de modifier les implémentations existantes.
- **Réutilisabilité :** les wrappers doivent permettre de manipuler différentes implémentations de manière homogène.
- **Cohérence :** toutes les implémentations d'une même catégorie doivent respecter le contrat défini par leur classe abstraite.

L'objectif est de construire une chaîne de communication modulaire, évolutive et facilement maintenable

## 5. Tests (pytest)

Les tests se trouvent dans `api/tests/`, organisés par catégorie : `test_encoders.py`, `test_decoders.py`, `test_channels.py`, `test_protections.py`, `test_wrappers.py` et `test_api.py` (endpoints).

### Exécuter les tests

```bash
cd api
pip install -r requirements.txt -r requirements-dev.txt
pytest
```

### Conventions de test

1. **Tester via le wrapper**, pas l'implémentation directe : cela garantit que la classe abstraite, le wrapper et l'implémentation sont cohérents ensemble.
2. **Un fichier de test par catégorie** d'élément (`test_<categorie>.py`).
3. Toute nouvelle implémentation doit être couverte par :
   - le comportement nominal (entrées valides, sortie attendue) ;
   - les cas d'invalidité (ValueError attendu) ;
   - un test du wrapper correspondant (délégation) ;
   - un test d'aller-retour si l'élément fait partie de la chaîne (encodage + protection + canal sans erreur + décodage doit restituer le message d'origine) ;
   - un test d'intégration des endpoints dans `test_api.py` si un endpoint existe.

### Ajouter un élément de transmission : checklist

1. Créer la classe abstraite dans `core/` si la catégorie est nouvelle.
2. Créer le wrapper dans `wrappers/`.
3. Créer l'implémentation dans le dossier de la catégorie (`encoders/`, `decoders/`, `channels/`, `protections/`, ...), avec ses métadonnées (`slug`, `name`, `description`, `parameters`).
4. Enregistrer l'implémentation dans `REGISTRY` (`api/app/catalog.py`).
5. `pip install -r requirements-dev.txt` puis écrire `api/tests/test_<categorie>.py` et compléter `test_api.py`.
6. Ajouter l'endpoint de test dans `routers/tests.py` et, si nécessaire, l'étape dans `routers/communication.py`.
7. Lancer `pytest` : les tests existants doivent rester verts (aucune régression des autres implémentations).
8. Ouvrir une Pull Request : la CI (`pytest` + build du frontend) doit passer. À la fusion, le site web affiche automatiquement la nouvelle implémentation via `GET /catalog`.

## 6. Intégration continue (GitHub Actions)

Le workflow `.github/workflows/ci.yml` s'exécute à chaque push, sur toutes les branches du projet, et sur chaque Pull Request. En cas d'exécutions simultanées d'une même branche, la plus ancienne est automatiquement annulée. Il lance trois jobs :

| Job | Contenu |
|---|---|
| `branch-updated` (PR uniquement) | Vérifie que la branche de la PR est à jour avec la branche cible ; passe au rouge sinon |
| `api-tests` | Installation des dépendances (Python 3.12) puis `pytest` sur `api/` |
| `web-build` | Installation des dépendances (Node 22) puis `npm run build` sur `web/` (vérifie que le frontend compile) |

Une Pull Request ne doit être fusionnée que si les trois jobs sont verts.

La documentation détaillée de la CI (fonctionnement, suivi des résultats sur
GitHub, erreurs fréquentes, règles pour les collaborateurs) se trouve dans
[`docs/CI.md`](docs/CI.md).
## 7. Protection LDPC + marqueurs (`bcjr_ldpc`)

Protection adaptée aux canaux à insertions, suppressions et substitutions (par exemple `modele1`).

- **`protect`** : la séquence, précédée d'un en-tête de 32 bits donnant sa longueur, est convertie en bits (A = 00, C = 01, G = 10, T = 11), découpée en blocs, encodée par un code LDPC régulier (matrice construite par l'algorithme PEG), brouillée par un LFSR (1 + x¹⁴ + x¹⁵), puis un marqueur `A` est inséré toutes les `nd` bases.
- **`restore`** : un décodeur BCJR suit la dérive du brin (insertions − suppressions) grâce aux marqueurs et donne la probabilité de chaque base ; ces probabilités sont converties en LLR, puis corrigées par propagation de croyance. La sortie contient aussi `failed_blocks`, la liste des blocs que le décodeur LDPC n'a pas pu corriger.

| Paramètre | Défaut | Rôle |
|---|---|---|
| `n` | 1200 | longueur du mot de code LDPC en bits (pair, multiple de `dc`, et `n/2` multiple de `nd`) |
| `dc` | 6 | degré des nœuds de parité (rendement ≈ 1 − 3/`dc`, soit 1/2 par défaut) |
| `nd` | 10 | nombre de bases de données entre deux marqueurs |
| `pi`, `pd`, `pts` | 0.01 | probabilités d'insertion, de suppression et de substitution supposées par le décodeur BCJR |
| `nb_it` | 50 | nombre maximal d'itérations du décodeur LDPC |

Dans `/communication/run`, la restauration reçoit automatiquement les paramètres du canal choisi (`pi`, `pd`, `pts`, ou `error_rate` pour le canal à substitutions), afin que le décodeur BCJR utilise le même modèle que le canal. La bibliothèque `numpy` est ajoutée à `api/requirements.txt`.
