import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Illustration, IllustrationKind } from '@/components/illustrations/Illustration';
import { AppText } from './AppText';
import { Button } from './Button';

interface Props {
  kind: IllustrationKind;
  title: string;
  body?: string;
  action?: { label: string; onPress: () => void };
  secondary?: { label: string; onPress: () => void };
  label?: string;
}

/** Écran vide illustré : illustration flottante, titre ExtraBold, texte centré, boutons pilule. */
export function EmptyState({ kind, title, body, action, secondary, label }: Props) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 24, paddingHorizontal: 12, gap: 14 }}>
      <Illustration kind={kind} label={label} />
      <Animated.View entering={FadeInDown.delay(120).springify()} style={{ gap: 10, alignItems: 'center' }}>
        <AppText variant="h1" center>{title}</AppText>
        {body ? <AppText variant="body" center style={{ fontSize: 17, lineHeight: 25 }}>{body}</AppText> : null}
      </Animated.View>
      {secondary || action ? (
        <Animated.View entering={FadeInDown.delay(220).springify()} style={{ alignSelf: 'stretch', gap: 14, marginTop: 10, paddingHorizontal: 24 }}>
          {secondary ? <Button variant="secondary" label={secondary.label} onPress={secondary.onPress} /> : null}
          {action ? <Button label={action.label} onPress={action.onPress} /> : null}
        </Animated.View>
      ) : null}
    </View>
  );
}
