import { ScrollView } from 'react-native';
import Animated, { FadeInRight, FadeOut } from 'react-native-reanimated';
import type { Availability, ListingType, OrderStatus } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { AppText } from './ui/AppText';
import { PressableScale } from './ui/PressableScale';

export type QuickRole = 'BUYER' | 'SELLER';

interface QuickListing {
  type?: ListingType;
  rootCategorySlug?: string;
  availability?: Availability;
}

/** Choisit la liste de réponses rapides selon le rôle, le type d'annonce et l'avancement de la vente. */
export function quickRepliesKey(role: QuickRole, listing?: QuickListing | null, order?: { status: OrderStatus } | null): string {
  // une commande existe : « toujours disponible ? » n'a plus de sens
  if (order) {
    if (order.status === 'COMPLETED') return role === 'SELLER' ? 'messages.quickSellerDone' : 'messages.quickBuyerDone';
    return role === 'SELLER' ? 'messages.quickSellerOrder' : 'messages.quickBuyerOrder';
  }
  // vendu, réservé à quelqu'un d'autre ou retiré
  if (listing?.availability && listing.availability !== 'AVAILABLE') {
    // emploi, service, demande : « un article similaire ? » n'aurait pas de sens, on ne propose rien
    if (listing.type && listing.type !== 'SALE' && listing.type !== 'RENT') return 'messages.none';
    return role === 'SELLER' ? 'messages.quickSellerGone' : 'messages.quickBuyerGone';
  }
  // demande : le « vendeur » de la conversation est celui qui cherche
  if (listing?.type === 'WANTED') return role === 'SELLER' ? 'messages.quickSeeker' : 'messages.quickOfferer';
  if (role === 'SELLER') return 'messages.quickSeller';
  if (listing?.type === 'JOB_OFFER') return 'messages.quickJob';
  if (listing?.type === 'RENT' && listing.rootCategorySlug === 'immobilier') return 'messages.quickHousing';
  return 'messages.quickBuyer';
}

/** Rangée défilante de suggestions : un toucher remplit (ou envoie) le message. */
export function QuickReplies({
  role,
  listing,
  order,
  onPick,
  dense,
}: {
  role: QuickRole;
  listing?: QuickListing | null;
  order?: { status: OrderStatus } | null;
  onPick: (text: string) => void;
  dense?: boolean;
}) {
  const { tl } = useT();
  const replies = tl(quickRepliesKey(role, listing, order));
  if (!replies.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always"
      contentContainerStyle={{ gap: 8, paddingHorizontal: dense ? 12 : 0, paddingVertical: dense ? 8 : 2 }}
    >
      {replies.map((r, i) => (
        <Animated.View key={r} entering={FadeInRight.delay(i * 60).springify().damping(18)} exiting={FadeOut}>
          <PressableScale
            haptic
            onPress={() => onPick(r)}
            accessibilityRole="button"
            style={{
              paddingHorizontal: 14,
              height: 36,
              justifyContent: 'center',
              borderRadius: radius.pill,
              backgroundColor: colors.primarySoft,
              borderWidth: 1,
              borderColor: colors.primaryTint,
            }}
          >
            <AppText variant="smallStrong" color={colors.primaryDark} numberOfLines={1}>
              {r}
            </AppText>
          </PressableScale>
        </Animated.View>
      ))}
    </ScrollView>
  );
}
