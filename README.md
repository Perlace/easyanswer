# EasyAnswer — Snippets rapides

Insérez vos réponses types dans n'importe quel champ de saisie avec un trigger `//`.

## Structure

```
extension/   → Extension Chrome (Manifest V3)
backend/     → API Flask + interface de gestion
```

## Installation du backend

### Prérequis

Installer [uv](https://docs.astral.sh/uv/getting-started/installation/) :

```bash
curl -LsSf https://astral.sh/uv/install.sh | sh
```

### Lancement

```bash
git clone https://github.com/Perlace/easyanswer.git
cd easyanswer/backend
bash start.sh
```

L'app s'ouvre automatiquement sur `http://localhost:5588`.

`uv` installe Flask automatiquement, pas besoin de `pip install` ni de virtualenv.

### Lancement manuel (sans start.sh)

```bash
cd easyanswer/backend
uv run --with flask app.py
```

## Installation de l'extension Chrome

1. Ouvrir `chrome://extensions`
2. Activer le **mode développeur** (en haut à droite)
3. Cliquer **"Charger l'extension non empaquetée"**
4. Sélectionner le dossier `extension/`

## Utilisation

- Dans l'interface (`localhost:5588`) : créer des catégories et des snippets avec un trigger
- Dans n'importe quel champ web : taper `//` suivi du trigger pour insérer le snippet
