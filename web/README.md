# Occa’Z Market — Administration web (Next.js)

Interface d'administration de la marketplace Occa’Z Market : modération, utilisateurs, catalogue, paramètres. Même charte graphique que l'application mobile, **100 % responsive** (menu en tiroir + barre du bas sur téléphone, barre latérale sur ordinateur), disponible en **français, anglais et portugais**.

## Démarrage

```bash
npm install
cp .env.example .env.local     # NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
npm run dev                    # http://localhost:3001
```

1. Lancez le backend (`afrinov-backend`) et ajoutez `http://localhost:3001` à `CORS_ORIGINS`.
2. Connectez-vous avec un compte ayant au moins une permission d'administration (le seed crée le super-admin).
3. Production : `npm run build && npm start`. Pour un hébergement statique, décommentez `output: 'export'` dans `next.config.ts`.

## Ce que contient l'interface

| Section | Fonctions |
|---|---|
| Tableau de bord | À traiter (liens directs), indicateurs, courbe inscriptions/annonces, catégories et pays, commandes, volume par devise |
| Utilisateurs | Recherche et filtres, fiche détaillée, suspension (avec date de fin), bannissement, réactivation, déconnexion forcée, rôles, vérifications, suppression |
| Pièces d'identité | Recto / verso / selfie (chargés avec le jeton, jamais publics), validation ou refus motivé |
| Annonces | Validation, refus motivé, suspension, rétablissement, suppression, filtre « signalées » |
| Signalements, Avis | Prise en charge, résolution, classement ; masquage d'avis |
| Commandes, Livraisons, Livreurs | Suivi, changement de statut forcé, validation / suspension des livreurs |
| Promotions | Activation après paiement, annulation, gestion des offres |
| Catégories | Arbre, couleurs, types d'annonce, **attributs dynamiques** (3 langues, options, filtres) |
| Pays & villes, Devises | Pays, villes (activation), taux de change vers la devise pivot |
| Rôles & permissions | Création de rôles, permissions groupées |
| Paramètres | Édition JSON, interrupteurs rapides, valeurs par défaut identifiées |
| Termes interdits, Journal d'audit, Notifications | Modération automatique, historique des actions, envoi groupé (cloche + push) avec aperçu |

Le menu n'affiche que les sections autorisées par les permissions du compte, et les boutons d'action sont masqués sans le droit correspondant (l'API reste l'autorité).

## Architecture

- `src/lib/api.ts` : client HTTP, jeton Bearer, **rotation automatique du refresh token**, langue `x-lang`.
- `src/lib/store.ts` : session persistée (Zustand), langue, toasts.
- `src/i18n/` : dictionnaires `fr` (source), `en`, `pt` — mêmes clés obligatoires, vérifiées par TypeScript.
- `src/components/ui.tsx` : composants (boutons, cartes, tableaux qui deviennent des cartes sur mobile, tiroirs, dialogues, états vides).
- `src/app/(admin)/*` : une page par section.

Ajouter une langue ou un libellé : complétez `fr.ts`, puis `en.ts` et `pt.ts` (le build échoue s'il manque une clé).

## Vérifications

`npm run typecheck` et `npm run build` passent sans erreur.

## Logo

`src/components/logo.tsx` (composant) et `src/app/icon.svg` (favicon, servi automatiquement par Next). Logo « Repère » (repère de carte contenant un « A », sur carré clair) ; icônes dans `src/app/` (icon.png, apple-icon.png, favicon.ico) et `public/icons/`. Couleurs : bleu nuit `#17306B`, orange `#F59A23`, fond clair `#EEF1FB`.
