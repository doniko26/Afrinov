import { PERMISSIONS, PermissionKey, SYSTEM_ROLES } from '../../src/common/constants/permissions';

type T = { fr: string; en: string; pt: string };
const t = (fr: string, en: string, pt: string): T => ({ fr, en, pt });

const ALL = Object.values(PERMISSIONS) as PermissionKey[];

export const ROLES: { key: string; name: string; description: string; permissions: PermissionKey[] }[] = [
  { key: SYSTEM_ROLES.SUPER_ADMIN, name: 'Super administrateur', description: 'Tous les droits, y compris la gestion des rôles', permissions: ALL },
  {
    key: SYSTEM_ROLES.ADMIN,
    name: 'Administrateur',
    description: 'Gestion complète de la plateforme sauf rôles et attribution de rôles',
    permissions: ALL.filter((p) => p !== PERMISSIONS.ROLES_MANAGE && p !== PERMISSIONS.USERS_ROLES),
  },
  {
    key: SYSTEM_ROLES.MODERATOR,
    name: 'Modérateur',
    description: 'Modération des annonces, avis, signalements ; suspension des comptes',
    permissions: [
      PERMISSIONS.DASHBOARD_VIEW, PERMISSIONS.USERS_VIEW, PERMISSIONS.USERS_SUSPEND, PERMISSIONS.USERS_VERIFY_IDENTITY,
      PERMISSIONS.LISTINGS_VIEW_ALL, PERMISSIONS.LISTINGS_MODERATE, PERMISSIONS.REPORTS_VIEW, PERMISSIONS.REPORTS_HANDLE,
      PERMISSIONS.REVIEWS_MODERATE, PERMISSIONS.BANNED_TERMS_MANAGE, PERMISSIONS.PROS_MODERATE,
    ],
  },
  {
    key: SYSTEM_ROLES.SUPPORT,
    name: 'Support client',
    description: 'Consultation et accompagnement des utilisateurs, commandes et livraisons',
    permissions: [
      PERMISSIONS.DASHBOARD_VIEW, PERMISSIONS.USERS_VIEW, PERMISSIONS.LISTINGS_VIEW_ALL, PERMISSIONS.ORDERS_VIEW_ALL,
      PERMISSIONS.DELIVERIES_VIEW_ALL, PERMISSIONS.REPORTS_VIEW, PERMISSIONS.COURIERS_MANAGE,
    ],
  },
];

/** Termes surveillés (FLAG = mise en revue). L'admin complète la liste. */
export const BANNED_TERMS: { term: string; action: 'FLAG' | 'REJECT' }[] = [
  { term: 'western union', action: 'FLAG' },
  { term: 'moneygram', action: 'FLAG' },
  { term: 'mandat cash', action: 'FLAG' },
  { term: 'transcash', action: 'FLAG' },
  { term: 'carte pcs', action: 'FLAG' },
  { term: 'gift card', action: 'FLAG' },
  { term: 'carte cadeau', action: 'FLAG' },
  { term: 'paiement par avance', action: 'FLAG' },
  { term: 'faux billets', action: 'REJECT' },
  { term: 'counterfeit money', action: 'REJECT' },
  { term: 'arme à feu', action: 'FLAG' },
  { term: 'firearm', action: 'FLAG' },
  { term: 'kalachnikov', action: 'REJECT' },
  { term: 'cocaine', action: 'REJECT' },
  { term: 'cocaïne', action: 'REJECT' },
];

export const PROMOTION_PLANS = [
  { key: 'bump', type: 'BUMP' as const, name: t('Remontée en tête', 'Bump to top', 'Subir ao topo'), description: t('Votre annonce repasse en tête des résultats', 'Your listing goes back to the top', 'O seu anúncio volta ao topo'), durationDays: 1, price: 1000, currencyCode: 'XOF', sortOrder: 1 },
  { key: 'urgent_7', type: 'URGENT' as const, name: t('Badge Urgent — 7 jours', 'Urgent badge — 7 days', 'Selo Urgente — 7 dias'), description: t('Un badge « Urgent » attire l\'œil sur la carte', 'An "Urgent" badge on the card', 'Um selo «Urgente» no cartão'), durationDays: 7, price: 1500, currencyCode: 'XOF', sortOrder: 2 },
  { key: 'featured_7', type: 'FEATURED' as const, name: t('À la une — 7 jours', 'Featured — 7 days', 'Destaque — 7 dias'), description: t("Affichée dans le carrousel de l'accueil", 'Shown in the home carousel', 'Mostrado no carrossel inicial'), durationDays: 7, price: 3000, currencyCode: 'XOF', sortOrder: 3 },
  { key: 'featured_30', type: 'FEATURED' as const, name: t('À la une — 30 jours', 'Featured — 30 days', 'Destaque — 30 dias'), description: t('Visibilité maximale pendant un mois', 'Maximum visibility for a month', 'Visibilidade máxima durante um mês'), durationDays: 30, price: 9000, currencyCode: 'XOF', sortOrder: 4 },
];
