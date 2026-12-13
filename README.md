# DeckVault

Appli web (installable sur téléphone) pour joueurs et collectionneurs de Pokémon, One Piece, Magic, Yu-Gi-Oh! et Star Wars Unlimited :
collection carte par carte avec la cote Cardmarket mise à jour chaque nuit, classeurs avec assistant de rangement, decks,
journal de tournois avec stats de matchups, amis, échanges et groupes.

- `index.html`, `css/`, `js/`, `vendor/`, `fonts/`, `icons/`, `sw.js` : l'appli (sans étape de compilation)
- `supabase/schema.sql` : la base de données (Supabase)
- `tools/update.py` : téléchargement des fichiers publics de prix Cardmarket
- `tools/nightly.py` : construction du site chaque nuit (GitHub Actions)
- `.github/workflows/deploy.yml` : la tâche planifiée

Projet de fans, non affilié à Cardmarket, Bandai, The Pokémon Company, Wizards of the Coast, Konami ou Fantasy Flight Games / Disney.
