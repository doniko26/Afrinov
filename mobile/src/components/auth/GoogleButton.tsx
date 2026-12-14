import { ActivityIndicator, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { getGoogleButton } from '@/auth/google';
import { colors, radius, shadow } from '@/theme';
import { AppText, PressableScale } from '@/components/ui';

const HEIGHT = 50;

/**
 * Bouton aux couleurs de Google : le bouton officiel fourni par Google (fond blanc, « G » multicolore)
 * dans l'application installée ; une version blanche équivalente sur le web et dans Expo Go.
 */
export function GoogleButton({ label, onPress, loading, disabled }: { label: string; onPress: () => void; loading?: boolean; disabled?: boolean }) {
  const Official = getGoogleButton();
  if (Official) {
    return (
      <View style={{ height: HEIGHT, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
        {loading ? (
          <ActivityIndicator color="#4285F4" />
        ) : (
          <Official size={Official.Size.Wide} color={Official.Color.Light} onPress={onPress} disabled={disabled} style={{ width: '100%', maxWidth: 360, height: HEIGHT }} />
        )}
      </View>
    );
  }
  return (
    <PressableScale
      onPress={disabled || loading ? undefined : onPress}
      haptic
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        { height: HEIGHT, borderRadius: radius.pill, backgroundColor: colors.white, borderWidth: 1, borderColor: '#DADCE0', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, opacity: disabled ? 0.5 : 1 },
        shadow.soft,
      ]}
    >
      {loading ? (
        <ActivityIndicator color="#4285F4" />
      ) : (
        <>
          <MaterialCommunityIcons name="google" size={20} color="#4285F4" />
          <AppText variant="bodyStrong" color="#3C4043" numberOfLines={1}>{label}</AppText>
        </>
      )}
    </PressableScale>
  );
}
