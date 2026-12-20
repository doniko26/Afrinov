<!-- mobile/store-assets/PLAY_CONSOLE_GUIDE.md -->
# Guide de remplissage — Google Play Console (Occa'Z Market)

Réponses prêtes à saisir, cohérentes avec le code. Package : `sarl.occaz.market` (⚠ définitif après la première publication). Même compte développeur « Occa'Z » que l'application Occa'Z GO.

## 0. Avant tout (une seule fois)
1. **Firebase** : ajouter une appli Android au package `sarl.occaz.market`, télécharger `google-services.json`, puis le déclarer à EAS :
   `eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment preview --environment production --visibility secret`
2. **Build de production (AAB)** : `npx eas-cli build --profile production --platform android`
3. Le **premier** envoi se fait à la main : Play Console › Tests › Test interne (ou Production) › Créer une version › téléverser le `.aab`. Ensuite, `eas submit` fonctionne avec une clé de compte de service.
4. Signature : laisser Google gérer la clé (Play App Signing).

## 1. Contenu de l'application › Politique de confidentialité
`https://market.occaz.sarl/privacy` (publique, sans connexion).

## 2. Sécurité des données (Data safety)
- Collecte de données : **Oui**. Chiffrées en transit : **Oui** (HTTPS).
- Suppression à la demande : **Oui** — dans l'application (Réglages › Supprimer mon compte) et sur `https://market.occaz.sarl/delete-account`.

| Catégorie Google | Donnée | Collectée | Partagée | Finalité |
|---|---|---|---|---|
| Infos personnelles | Nom, adresse e-mail, ID utilisateur | Oui | Non | Gestion du compte, fonctionnalités |
| Infos personnelles | Numéro de téléphone / WhatsApp | Oui (vérification) | Non | Gestion du compte, sécurité, contact entre utilisateurs si le vendeur l'affiche |
| Infos personnelles | Autres infos (pièce d'identité, selfie de vérification) | Oui (vendeurs, facultatif selon la configuration) | Non | Vérification d'identité, prévention de la fraude |
| Position | Position approximative / précise | Oui (si autorisée) | Non | Annonces près de moi |
| Photos et vidéos | Photos | Oui | Non | Annonces, profil, boutique |
| Fichiers et documents | Documents (CV, pièces) | Oui | Non | Emploi, vérification |
| Messages | Autres messages dans l'app | Oui | Non | Messagerie acheteur/vendeur |
| Activité dans l'app | Recherches, favoris, historique | Oui | Non | Fonctionnalités, alertes, statistiques vendeur |
| Appareil ou autres ID | Jeton de notifications | Oui | Oui — service de notifications (traitement) | Notifications push |

Aucune donnée n'est vendue ni utilisée pour de la publicité. Les prestataires qui traitent les données pour notre compte (hébergement, e-mail, WhatsApp, push, images) ne comptent pas comme « partage » selon Google. Si une fonction ci-dessus est désactivée dans la version publiée (ex. vérification d'identité), décocher la ligne correspondante.

## 3. Autorisations
Aucune autorisation sensible : pas de localisation en arrière-plan, pas de SMS, contacts ni micro. Utilisées : caméra et photos (annonces, documents), localisation au premier plan (annonces proches), notifications. Pas de formulaire spécial à remplir.

## 4. Contenu généré par les utilisateurs (règle Google UGC)
L'application contient des annonces et une messagerie : déclarer les mécanismes en place — signalement d'une annonce ou d'un utilisateur dans l'application, blocage, modération par l'équipe (file de signalements dans l'administration), suspension des comptes, règles d'usage dans les conditions. Tester le bouton de signalement avant l'envoi.

## 5. Classification du contenu (IARC)
- Catégorie : « Utilitaire, productivité, communication ou autre » (ou « Réseau social / Shopping » si le choix est proposé).
- Violence, sexe, langage cru, drogues, jeux d'argent : **Non**. Interaction entre utilisateurs : **Oui**. Partage de position : **Non**. Achats numériques : **Non**.

## 6. Autres déclarations
- Public cible : **18 ans et plus**. Annonces publicitaires : **Non**. Applications d'actualités / gouvernementales / COVID : **Non**. Identifiant publicitaire : **Non**.
- Fonctions financières : **aucune** (pas de paiement dans l'application).
- ⚠ Si un jour l'application vend des services numériques (mises en avant, abonnements Pro) **dans** l'application, Google impose Google Play Billing. Tant que tout est gratuit dans l'appli, rien à faire.

## 7. Tests et mise en production
- **Compte organisation** (avec D-U-N-S) : pas de test fermé obligatoire. **Compte personnel** : 12 testeurs inscrits 14 jours d'affilée (prévoir 14).
- Pays de distribution : Guinée d'abord (ajouter Sénégal, Mali, Côte d'Ivoire, etc. plus tard).

## 8. Avant d'envoyer pour examen
- [ ] `https://market.occaz.sarl/privacy`, `/terms` et `/delete-account` répondent sans connexion
- [ ] `support@occaz.sarl` reçoit les e-mails
- [ ] L'API `https://api-market.occaz.sarl` répond **vite** (un serveur gratuit endormi qui renvoie 502 fait échouer l'examen : prendre un plan qui ne s'endort pas avant la soumission)
- [ ] Compte de démonstration créé et annonces d'exemple validées (voir `listing-fr.md`)
- [ ] Captures d'écran prises sur le build de production
- [ ] Nom légal et adresse identiques à ceux du D-U-N-S et du profil de paiement
