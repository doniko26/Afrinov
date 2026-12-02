import { Text, TextProps, TextStyle } from 'react-native';
import { colors, type as typeScale, TypeVariant } from '@/theme';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  color?: string;
  center?: boolean;
  weight?: TextStyle['fontFamily'];
}

export function AppText({ variant = 'body', color, center, weight, style, ...rest }: AppTextProps) {
  return (
    <Text
      allowFontScaling
      maxFontSizeMultiplier={1.35}
      style={[typeScale[variant], color ? { color } : null, center ? { textAlign: 'center' } : null, weight ? { fontFamily: weight } : null, style]}
      {...rest}
    />
  );
}

export const Muted = (p: AppTextProps) => <AppText variant="small" color={colors.inkSoft} {...p} />;
