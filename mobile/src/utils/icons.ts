import type { ComponentProps } from 'react';
import type { MaterialCommunityIcons } from '@expo/vector-icons';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

/** Icônes "lucide" renvoyées par l'API → MaterialCommunityIcons. */
const MAP: Record<string, IconName> = {
  home: 'home-city-outline',
  car: 'car-side',
  forklift: 'forklift',
  smartphone: 'cellphone',
  sofa: 'sofa-outline',
  baby: 'baby-carriage',
  shirt: 'tshirt-crew-outline',
  briefcase: 'briefcase-outline',
  wrench: 'hammer-wrench',
  apple: 'food-apple-outline',
  'more-horizontal': 'dots-horizontal',
};

export const categoryIcon = (icon?: string | null): IconName => (icon && MAP[icon]) || 'shape-outline';
