import { useEffect, useRef } from 'react';
import { Modal, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { AppText, Button, IconButton, ToastHost } from '@/components/ui';

const FRAME = 250;

/** Caméra plein écran avec cadre et ligne de balayage. `onRead` renvoie `false` si le QR n'est pas le bon. */
export function ScannerModal({ visible, onClose, onRead }: { visible: boolean; onClose: () => void; onRead: (data: string) => boolean }) {
  const { t } = useT();
  const insets = useSafeAreaInsets();
  const [permission, request] = useCameraPermissions();
  const pausedUntil = useRef(0);
  const y = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    pausedUntil.current = 0;
    y.value = 0;
    y.value = withRepeat(withTiming(FRAME - 8, { duration: 1600, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [visible, y]);
  const line = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));

  // la caméra lit le même QR plusieurs fois par seconde : une seule réaction à la fois
  const scanned = (data: string) => {
    if (Date.now() < pausedUntil.current) return;
    pausedUntil.current = Date.now() + 2500;
    if (onRead(data)) pausedUntil.current = Number.MAX_SAFE_INTEGER;
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#0F1524' }}>
        {visible && permission?.granted ? (
          <CameraView style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={(r) => scanned(r.data)} />
        ) : null}
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24 }}>
          {permission?.granted ? (
            <>
              <View style={{ width: FRAME, height: FRAME, borderRadius: radius.lg, borderWidth: 3, borderColor: colors.white, overflow: 'hidden' }}>
                <Animated.View style={[{ height: 3, marginHorizontal: 14, borderRadius: 2, backgroundColor: colors.success }, line]} />
              </View>
              <AppText variant="bodyStrong" color={colors.white} center>{t('handover.scanHint')}</AppText>
            </>
          ) : (
            <>
              <AppText variant="bodyStrong" color={colors.white} center>{t('handover.permission')}</AppText>
              <Button full={false} icon="camera-outline" label={t('handover.allow')} onPress={() => void request()} />
            </>
          )}
        </View>
        <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconButton icon="close" onPress={onClose} accessibilityLabel={t('common.close')} />
          <AppText variant="title" color={colors.white}>{t('handover.scanTitle')}</AppText>
        </View>
        <ToastHost />
      </View>
    </Modal>
  );
}
