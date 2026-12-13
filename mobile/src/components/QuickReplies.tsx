import { ScrollView } from 'react-native';
import Animated, { FadeInRight, FadeOut } from 'react-native-reanimated';
import type { ListingType } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { AppText } from './ui/AppText';
import { PressableScale } from './ui/PressableScale';

export type QuickRole = 'BUYER' | 'SELLER';

/** Choisit la liste de réponses rapides selon le rôle et le type d'annonce. */
export function quickRepliesKey(role: QuickRole, listing?: { type?: ListingType; rootCategorySlug?: string } | null): string {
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
  onPick,
  dense,
}: {
  role: QuickRole;
  listing?: { type?: ListingType; rootCategorySlug?: string } | null;
  onPick: (text: string) => void;
  dense?: boolean;
}) {
  const { tl } = useT();
  const replies = tl(quickRepliesKey(role, listing));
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
