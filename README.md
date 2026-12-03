# 🎳 Super Bowling — site du tournoi

Site du tournoi, avec inscription en direct : chacun peut venir ajouter son prénom,
rejoindre une équipe existante ou en créer une nouvelle avec le nom de son choix.
Thème néon rétro, countdown en direct jusqu'au tournoi, animations au scroll.

## Architecture

Trois services Docker :

```
web  (nginx)     -> sert la page statique (index.html/css/js) + relaie /api/ vers "api"
api  (Node/Express) -> logique d'inscription, parle à Postgres
db   (Postgres)  -> stocke les équipes et les participants
```

```
index.html, css/, js/     -> le site (front)
Dockerfile, nginx.conf     -> image "web"
api/                       -> code et Dockerfile du service "api"
db/init.sql                -> schéma Postgres (créé automatiquement au premier démarrage)
docker-compose.yml          -> pour lancer les 3 services en local (build depuis les sources)
docker-compose.prod.yml     -> pour le VPS (tire les images déjà construites par la CI)
```

## Personnaliser le contenu statique

- **Date / heure / lieu** : section `#date` et `#lieu` dans `index.html`, et dans `js/script.js`
  la constante `EVENT_DATE` pilote le compte à rebours.
- **Catégories** : section `#categories` dans `index.html`, un bloc `.cat-card` par catégorie.
- **Équipes et participants** ne se modifient plus dans le HTML : ce sont les gens qui
  s'inscrivent eux-mêmes via le formulaire de la section `#participants`, stocké dans Postgres.

## Lancer en local

```bash
docker compose up -d --build
```

Le site est sur `http://localhost:8080` (port modifiable dans `docker-compose.yml`), avec
une base Postgres vide au premier lancement — mot de passe par défaut `bowling` pour le dev local.

Pour repartir d'une base vide (supprime toutes les inscriptions) :

```bash
docker compose down -v
docker compose up -d
```

## Déployer sur le VPS

La CI construit et pousse deux images sur `ghcr.io` à chaque push sur `main` :
`super-bowling` (web) et `super-bowling-api` (api).

Sur le VPS :

1. Copier `docker-compose.prod.yml`, `db/init.sql` et un fichier `.env` (voir `.env.example`)
   avec un vrai mot de passe dans `POSTGRES_PASSWORD`.
2. S'assurer que les packages `super-bowling` et `super-bowling-api` sont accessibles depuis
   le VPS sur GHCR (publics, ou `docker login ghcr.io` avec un token `read:packages`).
3. Lancer :

```bash
docker compose -f docker-compose.prod.yml up -d
```

## Mettre à jour le site en prod

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

(`pull_policy: always` force la récupération de la dernière image `latest` poussée par la CI.)

## Sauvegarder les inscriptions

Les données vivent dans le volume Docker `db-data`. Pour une sauvegarde manuelle :

```bash
docker exec super-bowling-db pg_dump -U bowling bowling > backup.sql
```
