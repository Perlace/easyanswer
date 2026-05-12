# EasyAnswer — Snippets rapides

Insérez vos réponses types dans n'importe quel champ de saisie avec un trigger `//`.

## Structure

```
extension/   → Extension Chrome (Manifest V3)
backend/     → API Flask + interface de gestion
```

## Backend (Flask)

```bash
cd backend
pip install flask
python app.py
```

Tourne sur `http://localhost:5588`

## Extension Chrome

1. Ouvrir `chrome://extensions`
2. Activer le mode développeur
3. Charger le dossier `extension/`

## Utilisation

- Dans l'interface (`localhost:5588`) : créer des catégories et des snippets avec un trigger
- Dans n'importe quel champ web : taper `//` suivi du trigger pour insérer le snippet
