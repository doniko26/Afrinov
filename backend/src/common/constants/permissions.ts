/**
 * Catalogue des permissions de l'API.
 * Ce catalogue est synchronisé en base par le seed : les RÔLES (et donc qui a
 * quelle permission) restent 100 % paramétrables depuis l'administration.
 */
export const PERMISSIONS = {
  DASHBOARD_VIEW: 'dashboard.view',
  USERS_VIEW: 'users.view',
  USERS_MANAGE: 'users.manage',
  USERS_SUSPEND: 'users.suspend',
  USERS_BAN: 'users.ban',
  USERS_DELETE: 'users.delete',
  USERS_ROLES: 'users.roles',
  USERS_VERIFY_IDENTITY: 'users.verify_identity',
  ROLES_MANAGE: 'roles.manage',
  LISTINGS_VIEW_ALL: 'listings.view_all',
  LISTINGS_MODERATE: 'listings.moderate',
  LISTINGS_DELETE: 'listings.delete',
  CATEGORIES_MANAGE: 'categories.manage',
  GEO_MANAGE: 'geo.manage',
  CURRENCIES_MANAGE: 'currencies.manage',
  REPORTS_VIEW: 'reports.view',
  REPORTS_HANDLE: 'reports.handle',
  REVIEWS_MODERATE: 'reviews.moderate',
  PROS_MODERATE: 'pros.moderate',
  TRADES_MANAGE: 'trades.manage',
  COURIERS_MANAGE: 'couriers.manage',
  DELIVERIES_VIEW_ALL: 'deliveries.view_all',
  ORDERS_VIEW_ALL: 'orders.view_all',
  PROMOTIONS_MANAGE: 'promotions.manage',
  SETTINGS_MANAGE: 'settings.manage',
  BANNED_TERMS_MANAGE: 'banned_terms.manage',
  AUDIT_VIEW: 'audit.view',
  NOTIFICATIONS_BROADCAST: 'notifications.broadcast',
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const PERMISSION_CATALOG: { key: PermissionKey; group: string; description: string }[] = [
  { key: PERMISSIONS.DASHBOARD_VIEW, group: 'dashboard', description: 'Voir le tableau de bord' },
  { key: PERMISSIONS.USERS_VIEW, group: 'users', description: 'Consulter les utilisateurs' },
  { key: PERMISSIONS.USERS_MANAGE, group: 'users', description: 'Modifier les utilisateurs' },
  { key: PERMISSIONS.USERS_SUSPEND, group: 'users', description: 'Suspendre / réactiver un utilisateur' },
  { key: PERMISSIONS.USERS_BAN, group: 'users', description: 'Bannir définitivement un utilisateur' },
  { key: PERMISSIONS.USERS_DELETE, group: 'users', description: 'Supprimer un compte' },
  { key: PERMISSIONS.USERS_ROLES, group: 'users', description: 'Attribuer des rôles' },
  { key: PERMISSIONS.USERS_VERIFY_IDENTITY, group: 'users', description: "Valider les pièces d'identité" },
  { key: PERMISSIONS.ROLES_MANAGE, group: 'roles', description: 'Créer / modifier les rôles et permissions' },
  { key: PERMISSIONS.LISTINGS_VIEW_ALL, group: 'listings', description: 'Voir toutes les annonces (tous statuts)' },
  { key: PERMISSIONS.LISTINGS_MODERATE, group: 'listings', description: 'Valider / refuser / suspendre les annonces' },
  { key: PERMISSIONS.LISTINGS_DELETE, group: 'listings', description: 'Supprimer des annonces' },
  { key: PERMISSIONS.CATEGORIES_MANAGE, group: 'catalog', description: 'Gérer catégories et attributs' },
  { key: PERMISSIONS.GEO_MANAGE, group: 'catalog', description: 'Gérer pays, régions et villes' },
  { key: PERMISSIONS.CURRENCIES_MANAGE, group: 'catalog', description: 'Gérer devises et taux de change' },
  { key: PERMISSIONS.REPORTS_VIEW, group: 'trust', description: 'Voir les signalements' },
  { key: PERMISSIONS.REPORTS_HANDLE, group: 'trust', description: 'Traiter les signalements' },
  { key: PERMISSIONS.REVIEWS_MODERATE, group: 'trust', description: 'Masquer / rétablir des avis' },
  { key: PERMISSIONS.PROS_MODERATE, group: 'trust', description: 'Valider / refuser / suspendre les fiches métiers des artisans' },
  { key: PERMISSIONS.TRADES_MANAGE, group: 'catalog', description: 'Gérer le catalogue des métiers (artisans, techniciens…)' },
  { key: PERMISSIONS.BANNED_TERMS_MANAGE, group: 'trust', description: 'Gérer les termes interdits' },
  { key: PERMISSIONS.COURIERS_MANAGE, group: 'delivery', description: 'Valider / suspendre les livreurs' },
  { key: PERMISSIONS.DELIVERIES_VIEW_ALL, group: 'delivery', description: 'Voir toutes les livraisons' },
  { key: PERMISSIONS.ORDERS_VIEW_ALL, group: 'orders', description: 'Voir toutes les commandes' },
  { key: PERMISSIONS.PROMOTIONS_MANAGE, group: 'monetization', description: 'Gérer les offres de mise en avant' },
  { key: PERMISSIONS.SETTINGS_MANAGE, group: 'system', description: 'Modifier les paramètres de la plateforme' },
  { key: PERMISSIONS.AUDIT_VIEW, group: 'system', description: "Consulter le journal d'audit" },
  { key: PERMISSIONS.NOTIFICATIONS_BROADCAST, group: 'system', description: 'Envoyer des notifications groupées' },
];

/** Rôles système créés par le seed (les permissions sont modifiables ensuite). */
export const SYSTEM_ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  ADMIN: 'ADMIN',
  MODERATOR: 'MODERATOR',
  SUPPORT: 'SUPPORT',
} as const;
