import {
  BadgeCheck,
  Bell,
  Activity,
  ServerCog,
  Bike,
  Coins,
  Flag,
  FolderTree,
  Globe2,
  Hammer,
  HardHat,
  KeyRound,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  Plane,
  BadgeDollarSign,
  PanelTop,
  Wallet,
  UserCircle2,
  ScrollText,
  Settings,
  ShieldBan,
  ShoppingBag,
  ShieldCheck,
  Star,
  Tag,
  Truck,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { TKey } from '@/i18n';

export interface NavItem {
  href: string;
  label: TKey;
  icon: LucideIcon;
  permission: string;
}
export interface NavGroup {
  label: TKey | null;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  { label: null, items: [{ href: '/dashboard', label: 'nav.dashboard', icon: LayoutDashboard, permission: 'dashboard.view' }] },
  {
    label: 'nav.group.people',
    items: [
      { href: '/users', label: 'nav.users', icon: Users, permission: 'users.view' },
      { href: '/identity', label: 'nav.identity', icon: BadgeCheck, permission: 'users.verify_identity' },
      { href: '/couriers', label: 'nav.couriers', icon: Bike, permission: 'couriers.manage' },
    ],
  },
  {
    label: 'nav.group.content',
    items: [
      { href: '/listings', label: 'nav.listings', icon: ListChecks, permission: 'listings.view_all' },
      { href: '/reports', label: 'nav.reports', icon: Flag, permission: 'reports.view' },
      { href: '/reviews', label: 'nav.reviews', icon: Star, permission: 'reviews.moderate' },
      { href: '/banned-terms', label: 'nav.bannedTerms', icon: ShieldBan, permission: 'banned_terms.manage' },
    ],
  },
  {
    label: 'nav.group.trade',
    items: [
      { href: '/pros', label: 'nav.pros', icon: HardHat, permission: 'pros.moderate' },
      { href: '/orders', label: 'nav.orders', icon: ShoppingBag, permission: 'orders.view_all' },
      { href: '/deliveries', label: 'nav.deliveries', icon: Truck, permission: 'deliveries.view_all' },
      { href: '/promotions', label: 'nav.promotions', icon: Megaphone, permission: 'promotions.manage' },
      { href: '/payments', label: 'nav.payments', icon: Wallet, permission: 'promotions.manage' },
      { href: '/escrow', label: 'nav.escrow', icon: ShieldCheck, permission: 'orders.view_all' },
      { href: '/promo-codes', label: 'nav.promoCodes', icon: Tag, permission: 'promotions.manage' },
      { href: '/monetization', label: 'nav.monetization', icon: BadgeDollarSign, permission: 'settings.manage' },
      { href: '/ads', label: 'nav.ads', icon: PanelTop, permission: 'promotions.manage' },
    ],
  },
  {
    label: 'nav.group.catalog',
    items: [
      { href: '/categories', label: 'nav.categories', icon: FolderTree, permission: 'categories.manage' },
      { href: '/geo', label: 'nav.geo', icon: Globe2, permission: 'geo.manage' },
      { href: '/packs', label: 'nav.packs', icon: Plane, permission: 'geo.manage' },
      { href: '/trades', label: 'nav.trades', icon: Hammer, permission: 'trades.manage' },
      { href: '/currencies', label: 'nav.currencies', icon: Coins, permission: 'currencies.manage' },
    ],
  },
  {
    label: 'nav.group.system',
    items: [
      { href: '/system', label: 'nav.system', icon: ServerCog, permission: 'dashboard.view' },
      { href: '/analytics', label: 'nav.analytics', icon: Activity, permission: 'dashboard.view' },
      { href: '/roles', label: 'nav.roles', icon: KeyRound, permission: 'roles.manage' },
      { href: '/settings', label: 'nav.settings', icon: Settings, permission: 'settings.manage' },
      { href: '/broadcast', label: 'nav.broadcast', icon: Bell, permission: 'notifications.broadcast' },
      { href: '/audit', label: 'nav.audit', icon: ScrollText, permission: 'audit.view' },
    ],
  },
  // permission vide : visible pour tout compte de gestion
  { label: 'nav.group.account', items: [{ href: '/profile', label: 'nav.profile', icon: UserCircle2, permission: '' }] },
];

/** Raccourcis de la barre du bas sur mobile (les autres entrées passent par « Plus »). */
export const BOTTOM_BAR = ['/dashboard', '/users', '/listings', '/reports'];

