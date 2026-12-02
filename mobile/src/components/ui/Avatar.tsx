import { View } from 'react-native';
import { Image } from 'expo-image';
import { colors, shadow } from '@/theme';
import { initials } from '@/utils/format';
import { AppText } from './AppText';

/** Avatar rond pêche avec initiales (comme "DT" sur les écrans de référence). */
export function Avatar({ name, url, size = 44, online }: { name?: string | null; url?: string | null; size?: number; online?: boolean }) {
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.peach, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: colors.white }, shadow.soft]}>
      {url ? (
        <Image source={{ uri: url }} style={{ width: size - 5, height: size - 5, borderRadius: size / 2 }} contentFit="cover" transition={200} />
      ) : (
        <AppText color={colors.white} style={{ fontFamily: 'Nunito_700Bold', fontSize: size * 0.36 }}>{initials(name)}</AppText>
      )}
      {online ? (
        <View style={{ position: 'absolute', right: 0, bottom: 0, width: size * 0.28, height: size * 0.28, borderRadius: size, backgroundColor: colors.success, borderWidth: 2, borderColor: colors.white }} />
      ) : null}
    </View>
  );
}
