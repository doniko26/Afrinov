# Occa’Z Market — application mobile

Application mobile (Android, iOS et web) de la marketplace Occa’Z Market, branchée sur l'API NestJS `afrinov-backend`.

**Stack** : Expo SDK 58 · React Native 0.88 · Expo Router · TypeScript strict · TanStack Query · Zustand · Reanimated 4 · Socket.IO · police Nunito

---

## 1. Démarrage

```bash
npm install
copy .env.example .env      # Windows (cp sous macOS/Linux)
# → EXPO_PUBLIC_API_URL = adresse de l'API Occa’Z Market
npx expo start
```

- **Téléphone réel** : installez **Expo Go**, scannez le QR code. Le téléphone et le PC doivent être sur le même Wi-Fi, et `EXPO_PUBLIC_API_URL` doit utiliser l'IP locale du PC (ex. `http://192.168.1.10:4000/api/v1`). Ajoutez `http://<IP>:8081` dans `CORS_ORIGINS` côté backend.
- **Émulateur Android** : `http://10.0.2.2:4000/api/v1`.
- **Web** : `npx expo start --web`.

Tous les modules utilisés sont inclus dans Expo Go : aucun build natif n'est nécessaire pour développer.

Contrôles : `npm run typecheck` (TypeScript), `npx expo-doctor` (dépendances).

---

## 2. Design system (repris de tes captures)

| Élément | Valeur |
|---|---|
| Couleur principale (bandeau, onglet actif) | `#8288F6` |
| Texte (titres et libellés) | bleu ardoise `#4A5E7F` |
| Bouton d'action | pilule verte `#63C070`, texte blanc ExtraBold |
| Bouton secondaire | pilule blanche, texte vert, ombre douce |
| Fond / cartes | `#F7F8FA` / blanc, coins arrondis à 20 |
| Interrupteur | vert olive `#7A9E3A` |
| Contrôle segmenté | pastille grise `#DDE0E7` animée |
| Police | **Nunito** (Regular 400, SemiBold 600, Bold 700, ExtraBold 800) |
| Tailles | titre d'écran 20, grand titre 24, ligne de réglage 18, texte 16–17, onglets 12–13 |
| Écrans vides | illustration hexagonale + capsules grises + confettis pastel animés |

Tout est centralisé dans `src/theme/index.ts`.

**Animations** : cartes qui apparaissent en cascade, effet de rebond au toucher, cœur qui « pop », icône d'onglet qui grossit, contrôle segmenté et interrupteur animés, feuilles du bas en ressort, illustrations flottantes, squelettes de chargement.

---

## 3. Écrans

| Onglet / écran | Contenu |
|---|---|
| **Accueil** | bandeau indigo avec avatar, recherche flottante, choix du pays, « Autour de moi », raccourcis catégories (cercles bleu marine), carte « Publier », annonces à la une, annonces récentes, conseils de sécurité |
| **Rechercher** | texte libre, catégorie (arbre comme Leboncoin), pays et ville, rayon GPS, tri, filtres (type, prix dans ta devise, état, pro ou particulier, livraison, urgent) + **critères dynamiques de la catégorie** ; création d'une alerte |
| **Annonce** | galerie plein écran avec étiquette de pièce, prix converti, caractéristiques, localisation (ouverture dans Maps), vendeur avec étoiles et badges ; contacter, afficher le numéro / WhatsApp, acheter, postuler ; signaler, partager ; gestion par le propriétaire (modifier, vendue, remettre en ligne, booster, archiver, supprimer) |
| **Publier** | assistant en 6 étapes avec barre de progression : catégorie et type → description et attributs dynamiques → prix, devise et unité → ville, quartier, point de repère, GPS, téléphone → photos (galerie ou appareil photo, **pièce du logement**) → aperçu. Sert aussi à **modifier** une annonce |
| **Messages** | conversations avec badges non lus et statut en ligne ; discussion en temps réel avec « en train d'écrire », accusés de lecture, photos, **offres de prix** (accepter / refuser) et « Acheter à ce prix » |
| **Compte** | profil et avatar, statistiques, avis à donner, mes annonces, favoris, alertes, commandes, espace livreur, profil pro & CV, talents, notifications, langue / devise / pays, déconnexion |
| **Commandes** | achats et ventes, frise de suivi, actions selon le rôle (accepter, refuser, expédier, livrer, confirmer, litige, paiement mobile money), recherche d'un livreur, avis |
| **Espace livreur** | candidature, disponibilité, courses disponibles et en cours |
| **Suivi de livraison** | historique, position en direct, validation avec le code du destinataire, renvoi du code, avis sur le livreur |
| **Auth** | parcours façon Leboncoin : e-mail → connexion ou inscription → code de confirmation ; mot de passe oublié |

Les **visiteurs** naviguent librement. Une action protégée (publier, écrire, acheter, noter, mettre en favori) ouvre la connexion, puis revient à l'écran d'origine.

---

## 4. Architecture

```
src/
  app/                 routes Expo Router (un fichier = un écran)
    (tabs)/            Accueil, Rechercher, Publier, Messages, Compte
    auth/              e-mail, connexion, inscription, vérification, mot de passe oublié
    listing/[id]       publish/new   chat/[id]   orders/   checkout/[id]
    courier/           delivery/[id] user/[id]   review/new …
  api/                 client HTTP (renouvellement automatique du token, en-têtes x-lang / x-currency), endpoints, types
  components/ui/       Button, Card, Input, ListRow, Segmented, Toggle, Sheet, EmptyState…
  components/listing/  ListingCard, Gallery, CategoryPicker, LocationPicker, AttributeField…
  components/illustrations/   illustrations SVG animées
  i18n/                fr / en / pt (clés vérifiées par TypeScript : une traduction manquante = erreur de compilation)
  store/               session (stockage chiffré SecureStore), préférences, toasts
  realtime/            Socket.IO (messages, notifications, commandes, livraisons)
  theme/               couleurs, typographie, ombres
```

---

## 5. Connexion Google, notifications push et messagerie

> ⚠️ Ces deux fonctions utilisent du code natif : elles **ne marchent pas dans Expo Go**.
> Il faut un **build de développement** (une seule fois, puis le rechargement à chaud fonctionne comme d'habitude) :
>
> ```bash
> npm i -g eas-cli && eas login
> eas init                                   # crée le projet EAS → copiez l'ID dans EAS_PROJECT_ID
> eas build --profile development -p android # ou : npx expo run:android (Android Studio installé)
> npx expo start --dev-client
> ```
> Pour les builds EAS (dans le cloud), déclarez aussi les variables : `eas env:create --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value ...` (idem pour `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, `EAS_PROJECT_ID`), car le fichier `.env` n'est pas envoyé.
>
> Dans Expo Go, le bouton Google affiche simplement un message explicatif et le push est ignoré : l'appli reste utilisable.

### Connexion Google
1. [Google Cloud Console](https://console.cloud.google.com) → *API et services* → *Écran de consentement OAuth* (type Externe).
2. *Identifiants* → créer **3 ID client OAuth** :
   - **Application Web** → à mettre dans `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` (mobile) **et** dans `GOOGLE_CLIENT_IDS` (backend) ;
   - **Android** → package `sarl.occaz.market` + empreinte **SHA-1** (`eas credentials` l'affiche, ou `cd android && ./gradlew signingReport`). Rien à copier dans l'appli ;
   - **iOS** → bundle `sarl.occaz.market` → `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` (le schéma d'URL est ajouté automatiquement par `app.config.ts`).
3. Parcours : bouton → choix du compte Google → `idToken` → `POST /auth/google` → compte créé ou lié à l'e-mail existant → vérification d'e-mail inutile (Google l'a déjà vérifié).

### Notifications push
- **Android** : créez un projet [Firebase](https://console.firebase.google.com), ajoutez l'appli `sarl.occaz.market`, téléchargez `google-services.json` **à la racine du dossier `mobile/`** (déjà ignoré par git).
  - Le fichier étant ignoré par git, **EAS ne le reçoit pas** : envoyez-le comme variable de type fichier
    `eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment preview --environment production --visibility secret`
    (`app.config.ts` lit `GOOGLE_SERVICES_JSON` en priorité, puis le fichier local).
  - Firebase → *Paramètres du projet* → *Comptes de service* → *Générer une clé privée* (JSON), puis `eas credentials` → Android → `production`/`preview` → *Google Service Account* → *Push Notifications (FCM V1)* → importez ce JSON. Ne le commitez jamais.
  - Rebuild obligatoire après ajout du fichier (`eas build --profile preview -p android`).
- **iOS** : `eas build -p ios` crée la clé APNs automatiquement (compte Apple Developer requis).
- Ce qui est branché :
  - après connexion, l'appli demande l'autorisation, récupère le jeton Expo et l'enregistre (`POST /notifications/push-tokens`) ; il est supprimé à la déconnexion ;
  - 3 canaux Android : *Messages*, *Commandes & livraisons*, *Occa’Z Market* ;
  - toucher une notification ouvre directement la **conversation**, la **commande**, la **livraison** ou l'**annonce** (même appli fermée) ;
  - pas de bannière pour la conversation déjà ouverte à l'écran ;
  - badge de l'icône = notifications + messages non lus ;
  - carte « Activer les notifications » dans l'écran Notifications, et réglage dans *Préférences*.

### Messagerie acheteur ↔ vendeur
- Depuis une annonce : **Écrire au vendeur** → message pré-rempli + **réponses rapides** adaptées (logement : visite, caution… ; emploi : CV, horaires… ; sinon : disponibilité, prix, livraison…).
- Dans la discussion : temps réel (Socket.IO), « écrit… », accusés de lecture ✓✓, photos, **offre de prix** acceptée/refusée par le vendeur puis achat au prix négocié.
- Le vendeur a ses propres réponses rapides (« Oui, toujours disponible », « Je peux livrer »…), affichées en début d'échange ou quand un message attend une réponse.
- Chaque nouveau message déclenche un **push** au destinataire.

---

## 6. À brancher pour la production

- **Carte intégrée** (optionnel) : `react-native-maps`. Ce module demande un build de développement.
- **Publication sur les stores** : `eas build -p android --profile production` (ou `ios`), puis `eas submit`.

## Identité visuelle (logo)

Logo « Repère » : repère de carte bleu nuit (`#17306B`) contenant un « A », cercles orange (`#F59A23`) à sa pointe, sur carré clair `#EEF1FB`. Sources vectorielles dans `assets/brand/` ; icônes générées dans `assets/` (icône, Android adaptatif + monochrome, splash, favicon, icône de notification). Composant `<Logo />` (`src/components/ui/Logo.tsx`) utilisé sur la connexion et les réglages.

L'interface garde l'indigo/vert de la charte Tiime. Pour passer toute l'application au bleu nuit + orange, modifiez les couleurs dans `src/theme` (`primary`, `success`/accents) : tout le reste en découle.
