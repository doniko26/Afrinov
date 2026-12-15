# Occa’Z Market — API backend

Marketplace d'annonces pour l'Afrique de l'Ouest (dans l'esprit de Leboncoin) : immobilier, terrains, véhicules, motos, tricycles, emploi et CV, artisans, techniciens, ingénieurs, produits du quotidien, et mise en relation avec des livreurs externes.

**Stack** : NestJS 11 · Prisma 6 · PostgreSQL 16 · Socket.IO · Argon2 · Sharp · Swagger

---

## 1. Démarrage rapide (Windows / macOS / Linux)

```bash
# 1. dépendances
npm install

# 2. base de données (Docker) — ou un PostgreSQL déjà installé
docker compose up -d

# 3. variables d'environnement
copy .env.example .env        # Windows (cp sous macOS/Linux)
#   → changer JWT_ACCESS_SECRET, TOKEN_PEPPER, ADMIN_EMAIL, ADMIN_PASSWORD

# 4. schéma + données initiales
npx prisma migrate dev --name init
npx prisma db seed

# 5. lancer
npm run start:dev
```

- API : `http://localhost:4000/api/v1`
- Documentation interactive (Swagger) : `http://localhost:4000/docs`
- Temps réel : `ws://localhost:4000/realtime` (Socket.IO, `auth: { token }`)

Le seed crée le compte **super-administrateur** défini par `ADMIN_EMAIL` / `ADMIN_PASSWORD` (10 caractères minimum). Il peut être relancé sans risque : il ne remplace ni les réglages ni les taux modifiés par l'admin.

---

## 2. Principes

| Principe | Mise en œuvre |
|---|---|
| **Aucune donnée en dur** | Catégories, attributs de formulaire, pays, villes, devises, taux, rôles, permissions, paramètres, termes interdits et offres payantes sont en base et gérables via `/admin/*`. |
| **Navigation libre** | Les visiteurs voient annonces, catégories, profils, livreurs et talents sans compte. Le compte est exigé pour publier, écrire, acheter, noter ou signaler. |
| **Inscription simple** | Comme Leboncoin : `check-email` → connexion ou inscription (e-mail + mot de passe + pseudo), code à 6 chiffres reçu par e-mail. Connexion Google possible. |
| **Multilingue FR / EN / PT** | En-tête `x-lang` (ou `Accept-Language`). Erreurs, notifications, e-mails, catégories et attributs sont traduits. |
| **Multidevise** | Chaque annonce garde sa devise (GNF, XOF, NGN…) + un prix pivot pour trier et filtrer entre pays. En-tête `x-currency` → `displayPrice` converti. |
| **Sécurité** | Argon2id, JWT court + refresh token haché avec rotation et détection de vol, verrouillage après échecs, limitation de débit, Helmet, validation stricte (whitelist), EXIF/GPS retirés des photos, position du vendeur arrondie (~1 km), numéro affiché uniquement aux membres connectés (avec quota journalier), journal d'audit. |

---

## 3. Architecture

```
prisma/
  schema.prisma          42 modèles, 28 enums
  seed.ts                seed idempotent
  seed-data/             pays & villes, devises & taux, catégories & attributs, rôles, termes, offres
src/
  auth/                  inscription, connexion, Google, OTP, sessions, gardes JWT + permissions
  users/                 profil, avatar, boutique pro, vérification d'identité, blocage
  categories/            arbre + attributs dynamiques (formulaires et filtres)
  listings/              annonces, photos (pièces du logement), recherche, favoris, alertes
  messaging/             conversations, messages, images, offres de prix
  orders/                achat dans l'application (paiement à la livraison, mobile money…)
  deliveries/            livreurs externes, courses, code de remise, suivi GPS en direct
  reviews/               avis à étoiles (vendeur, acheteur, livreur)
  reports/               signalements + suspension automatique
  jobs/                  profils pro / CV, annuaire de talents, candidatures
  promotions/            À la une, Remontée, Urgent
  admin/                 tableau de bord, utilisateurs, rôles, identité, paramètres, audit
  moderation/            termes interdits (anti-arnaque)
  notifications/         in-app + e-mail + jetons push
  realtime/              passerelle Socket.IO
  currencies/ geo/ settings/ storage/ mail/ sms/ i18n/ audit/ scheduler/ health/
```

---

## 4. Parcours principaux

### Publier une annonce
1. `GET /categories` → arbre traduit avec, pour chaque sous-catégorie, ses **attributs** (surface, pièces, caution, dédouané, cylindrée, document foncier…) pour construire le formulaire.
2. `POST /listings` → brouillon (validation des attributs selon la catégorie).
3. `POST /listings/:id/images` (multipart `files[]` + `roomLabels` : `["living_room","bedroom","kitchen"]`) → photos WebP + miniatures, étiquetées par pièce.
4. `POST /listings/:id/publish` → en ligne ou en modération selon `moderation.mode` (PRE / POST) et les termes détectés.

### Rechercher
`GET /listings?q=villa&category=immobilier&countryCode=GN&cityId=…&minPrice=…&maxPrice=…&priceCurrency=GNF&lat=…&lng=…&radiusKm=10&filters={"rooms":{"min":3},"amenities":["borehole"]}&sort=price_asc`

Les cartes renvoient : photo de couverture, prix converti, `highlights` (attributs marqués `showOnCard`), badges (À la une, Urgent, Livraison, Pro, Vendeur vérifié), couleur de catégorie (cartes pastel animées), favori, distance.

### Contacter / négocier
`POST /conversations` → messagerie temps réel. L'acheteur peut faire une **offre de prix** (`POST /conversations/:id/offers`), que le vendeur accepte ou refuse (`POST /messages/:id/offer-response`). Une offre acceptée peut servir pour la commande (`offerMessageId`).

### Notifications (cloche, temps réel, push, e-mail)
Chaque événement (message, offre, commande, livraison, avis, alerte…) passe par `NotificationsService.notify()` : texte traduit dans la langue du destinataire → enregistré dans la cloche → envoyé en temps réel → **push** sur ses téléphones via le service Expo (`PushService`, lots de 100, jetons morts supprimés automatiquement) → e-mail pour certains types.
- Types envoyés en push : paramètre `notifications.pushTypes` ; types envoyés par e-mail : `notifications.emailTypes`.
- Messages : push à chaque message ; s'il est déjà connecté, le destinataire ne reçoit **que** le push (l'appli masque la bannière si la discussion est ouverte).
- Le push contient les identifiants utiles (`conversationId`, `orderId`, `deliveryId`, `listingId`) pour ouvrir le bon écran.
- `PUSH_ENABLED=false` coupe le push (tests) ; `EXPO_ACCESS_TOKEN` seulement si la sécurité push renforcée est activée sur expo.dev.
- `GET /conversations/:id` renvoie une conversation seule (ouverture depuis un push).

### Acheter et se faire livrer
1. `POST /orders` (retrait, livraison par le vendeur ou par un livreur ; paiement à la livraison, mobile money, virement).
2. Le vendeur accepte (`/accept`, frais de livraison facultatifs) → le stock est réservé.
3. Livraison externe : `POST /deliveries` avec `orderId` → la course est proposée à tous les livreurs validés de la zone, ou envoyée à un livreur choisi (`courierId`).
4. Le livreur accepte (`/accept`) — un seul peut gagner la course (mise à jour atomique) —, récupère le colis (`/pickup`), envoie sa position (`/location`), puis valide la remise avec le **code à 6 chiffres** que seul le destinataire a reçu (`/deliver`).
5. L'acheteur confirme (`/orders/:id/confirm`) — sinon clôture automatique après `orders.autoCompleteDays` — et chacun peut **noter** l'autre.

### Avis (étoiles)
Possibles seulement après une vraie interaction : commande terminée, livraison effectuée, ou conversation réciproque sur une annonce (ancienneté minimale paramétrable). `GET /me/reviews/pending` liste les avis à donner.

### Emploi
- Candidats : `PUT /me/professional-profile` (métiers, compétences, expériences, diplômes) + `POST /me/professional-profile/cv` (PDF).
- Recruteurs et particuliers : `GET /talents?trade=electrician&cityId=…` pour trouver un technicien, un ingénieur ou un jeune diplômé.
- Offres : annonces de type `JOB_OFFER`, candidature `POST /listings/:id/apply`, suivi `PATCH /applications/:id/status`.

---

## 5. Administration et permissions

Rôles système créés par le seed : `SUPER_ADMIN`, `ADMIN`, `MODERATOR`, `SUPPORT`. Leurs permissions (26, voir `src/common/constants/permissions.ts`) se modifient via `PUT /admin/roles`, et on peut créer d'autres rôles.

L'administration couvre :
- tableau de bord (utilisateurs, annonces, commandes, volume par devise, tâches en attente, courbe quotidienne) ;
- utilisateurs : recherche, fiche détaillée, **suspension temporaire ou indéfinie**, réactivation, bannissement (annonces suspendues), déconnexion forcée, rôles, suppression ;
- annonces : approbation, refus motivé, suspension, restauration ;
- signalements, avis, termes interdits, vérification d'identité (pièces stockées en privé) ;
- livreurs (validation), livraisons, commandes et litiges ;
- catégories et attributs, pays et villes, devises et taux, offres de mise en avant, paramètres, journal d'audit, notifications groupées.

Endpoints ajoutés pour l'interface web admin (`afrinov-admin`) :
- `GET /admin/currencies` : toutes les devises (actives ou non) avec leur taux vers la devise pivot ;
- `GET /admin/geo/countries/:code/cities` : villes d'un pays, y compris inactives, avec le nombre d'annonces ;
- `GET /admin/settings` : liste fusionnée des valeurs enregistrées et des valeurs par défaut (drapeau `isDefault`).

L'URL de l'interface admin doit figurer dans `CORS_ORIGINS` (ex. `http://localhost:3001` en développement).

Protections : un admin ne peut pas agir sur son propre compte ; seul un super-admin peut toucher un super-admin ou attribuer ce rôle ; toute action admin est tracée.

---

## 6. Temps réel (Socket.IO)

```js
const socket = io('https://votre-api.onrender.com/realtime', { auth: { token: accessToken } });
socket.on('message:new', ...)          // nouveau message
socket.on('message:updated', ...)      // offre acceptée / refusée
socket.on('conversation:read', ...)    // accusé de lecture
socket.on('conversation:typing', ...)  // "en train d'écrire…"
socket.on('notification:new', ...)     // cloche
socket.on('order:updated', ...)
socket.on('delivery:updated', ...)
socket.on('delivery:location', ...)    // position du livreur
socket.emit('conversation:typing', { conversationId });
```

---

## 7. Paramètres principaux (`/admin/settings`)

`moderation.mode`, `listing.durationDays`, `listing.maxImages`, `listing.maxActivePersonal` / `Professional`, `auth.requireVerifiedEmail`, `listing.requireVerifiedPhone`, `listing.phoneRevealDailyLimit`, `reports.autoSuspendThreshold`, `reviews.minConversationAgeHours`, `auth.maxFailedLogins`, `auth.lockMinutes`, `orders.autoCompleteDays`, `payments.methods`, `payments.mobileMoneyProviders`, `listing.roomLabels`, `currency.pivot`… Les paramètres publics sont lisibles par les applications via `GET /settings/public`.

> ⚠️ Les **taux de change** du seed sont indicatifs (fin 2025). Mettez-les à jour depuis l'admin : `PUT /admin/currencies/:code/rate` (les prix pivots des annonces sont recalculés automatiquement).

---

## 8. Production

- **Fichiers (photos, CV, pièces d'identité)** : jamais `local` sur Render (le disque est effacé à chaque déploiement).
  - `STORAGE_DRIVER=cloudinary` + `CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>` (Cloudinary → *Settings* → *API Keys*). Images publiques en `image/upload`, CV en `raw/upload`, pièces d'identité en type `private` (lues uniquement par l'API via une URL signée). Si les CV PDF renvoient une erreur 401 : Cloudinary → *Settings* → *Security* → cocher *Allow delivery of PDF and ZIP files*.
  - ou `STORAGE_DRIVER=s3` (AWS S3, Cloudflare R2, MinIO…) + CDN pour les images.
  - Au démarrage, le journal affiche `Stockage des fichiers : cloudinary` : c'est la vérification que la variable est bien prise en compte.
- Brancher un fournisseur SMS dans `src/sms/sms.service.ts` (Orange SMS API, Africa's Talking, Twilio…).
- Plusieurs instances : adaptateur Redis pour Socket.IO, `SCHEDULER_ENABLED=true` sur une seule instance.
- Recherche plus rapide sur de gros volumes : extension `pg_trgm` + index GIN sur `Listing.title` / `description` (migration SQL manuelle).
- `docker build -t afrinov-api .` → l'image applique les migrations au démarrage.

---

## 9. Scripts

| Commande | Rôle |
|---|---|
| `npm run start:dev` | développement (rechargement auto) |
| `npm run build` / `npm run start:prod` | build et lancement production |
| `npm run typecheck` | vérification TypeScript |
| `npx prisma migrate dev` | nouvelle migration |
| `npx prisma db seed` | données initiales |
| `npx prisma studio` | explorateur de base |
