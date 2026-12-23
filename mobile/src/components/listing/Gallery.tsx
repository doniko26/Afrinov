import { useEffect, useState } from 'react';
import { FlatList, Modal, Pressable, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ListingImage } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { usePrefs } from '@/store/prefs';
import { AppText, IconButton, Pill } from '@/components/ui';

/**
 * Galerie avec pagination, étiquette de pièce et visionneuse. `onDelete` affiche la corbeille (auteur / modération).
 * [22/12/2026] Hauteur adaptée à l'écran (≈ 0,68 × la largeur, bornée à 200–260 et à 38 % de la hauteur) au lieu de 340 fixes : la photo ne
 * mange plus la moitié de l'écran, surtout en paysage ou sur petit écran. La photo est affichée ENTIÈRE (contain) sur un fond flou de la même
 * photo, pour ne plus couper les textes ou les bords des photos de produits.
 * [23/12/2026] La photo est centrée dans la zone VISIBLE : sous la barre d'état et les boutons (retour, partage…) en haut, et au-dessus du
 * bord arrondi de la fiche en bas. Avant, elle commençait tout en haut de l'écran, collée sous l'heure et la batterie.
 */
export function Gallery({ images, height: heightProp, fallbackColor, onDelete }: { images: ListingImage[]; height?: number; fallbackColor: string; onDelete?: (img: ListingImage) => void }) {
  const { width, height: windowHeight } = useWindowDimensions();
  const height = heightProp ?? Math.round(Math.min(Math.max(width * 0.68, 200), 260, windowHeight * 0.38));
  const insets = useSafeAreaInsets();
  const TOP_GAP = 8; // respiration sous la barre d'état
  const BOTTOM_GAP = 34; // la fiche arrondie remonte de 26 px sur la galerie
  const photoHeight = height - TOP_GAP - BOTTOM_GAP;
  const frameHeight = height + insets.top; // la galerie passe sous la barre d'état : on lui ajoute sa hauteur
  const { t, te } = useT();
  const dataSaver = usePrefs((s) => s.dataSaver);
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState(false);
  // après une suppression, l'index peut dépasser la dernière photo restante
  const clamp = (i: number) => Math.max(0, Math.min(i, images.length - 1));
  const current = clamp(index);
  const [viewerIndex, setViewerIndex] = useState(0);
  const viewed = clamp(viewerIndex);

  useEffect(() => {
    if (!images.length) {
      setViewer(false);
      setIndex(0);
    }
  }, [images.length]);

  if (!images.length) {
    return (
      <View style={{ height: frameHeight, paddingTop: insets.top, backgroundColor: fallbackColor, alignItems: 'center', justifyContent: 'center' }}>
        <MaterialCommunityIcons name="image-off-outline" size={64} color={colors.white} />
      </View>
    );
  }

  const label = (img: ListingImage) => (img.roomLabel ? te(`rooms.${img.roomLabel}`) : null);

  return (
    <View style={{ height: frameHeight, backgroundColor: fallbackColor }}>
      <FlatList
        key={images.length}
        data={images}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={current}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        keyExtractor={(i) => i.id}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <Pressable onPress={() => { setViewerIndex(current); setViewer(true); }}>
            <View style={{ width, height: frameHeight, backgroundColor: fallbackColor, paddingTop: insets.top + TOP_GAP }}>
              <Image source={{ uri: item.thumbUrl }} style={{ position: 'absolute', width, height: frameHeight }} contentFit="cover" blurRadius={24} />
              <Image source={{ uri: dataSaver ? item.thumbUrl : item.url }} placeholder={{ uri: item.thumbUrl }} style={{ width, height: photoHeight }} contentFit="contain" transition={250} />
            </View>
          </Pressable>
        )}
      />
      {label(images[current]) ? (
        <View style={{ position: 'absolute', left: 16, bottom: 44 }}>
          <Pill label={label(images[current])!} icon="door-open" color={colors.inkStrong} bg={colors.white} />
        </View>
      ) : null}
      <View style={{ position: 'absolute', bottom: 40, right: 16, backgroundColor: 'rgba(43,55,82,0.6)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
        <AppText variant="tiny" color={colors.white}>{current + 1}/{images.length}</AppText>
      </View>
      {onDelete ? (
        <View style={{ position: 'absolute', bottom: 74, right: 16 }}>
          <IconButton icon="trash-can-outline" color={colors.dangerDark} onPress={() => onDelete(images[current])} accessibilityLabel={t('listing.deletePhoto')} />
        </View>
      ) : null}

      <Modal visible={viewer} transparent animationType="fade" onRequestClose={() => setViewer(false)}>
        <View style={{ flex: 1, backgroundColor: '#0E1422' }}>
          <FlatList
            key={images.length}
            data={images}
            horizontal
            pagingEnabled
            initialScrollIndex={viewed}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(i) => i.id}
            onMomentumScrollEnd={(e) => setViewerIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => (
              <View style={{ width, flex: 1, justifyContent: 'center' }}>
                <Image source={{ uri: item.url }} style={{ width, height: '80%' }} contentFit="contain" />
                {label(item) ? <AppText variant="bodyStrong" color={colors.white} center>{label(item)}</AppText> : null}
              </View>
            )}
          />
          <Pressable onPress={() => setViewer(false)} style={{ position: 'absolute', top: insets.top + 10, right: 16, padding: 8 }} accessibilityLabel="close">
            <MaterialCommunityIcons name="close" size={32} color={colors.white} />
          </Pressable>
          {onDelete ? (
            <Pressable onPress={() => onDelete(images[viewed])} style={{ position: 'absolute', top: insets.top + 10, left: 16, padding: 8 }} accessibilityLabel={t('listing.deletePhoto')}>
              <MaterialCommunityIcons name="trash-can-outline" size={30} color={colors.white} />
            </Pressable>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}
