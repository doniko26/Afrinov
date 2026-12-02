import { useState } from 'react';
import { FlatList, Modal, Pressable, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ListingImage } from '@/api/types';
import { useT } from '@/i18n';
import { colors, radius } from '@/theme';
import { AppText, Pill } from '@/components/ui';

/** Galerie plein écran avec pagination, étiquette de pièce et visionneuse. */
export function Gallery({ images, height = 340, fallbackColor }: { images: ListingImage[]; height?: number; fallbackColor: string }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { te } = useT();
  const [index, setIndex] = useState(0);
  const [viewer, setViewer] = useState(false);

  if (!images.length) {
    return (
      <View style={{ height, backgroundColor: fallbackColor, alignItems: 'center', justifyContent: 'center' }}>
        <MaterialCommunityIcons name="image-off-outline" size={64} color={colors.white} />
      </View>
    );
  }

  const label = (img: ListingImage) => (img.roomLabel ? te(`rooms.${img.roomLabel}`) : null);

  return (
    <View style={{ height, backgroundColor: fallbackColor }}>
      <FlatList
        data={images}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        keyExtractor={(i) => i.id}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        renderItem={({ item }) => (
          <Pressable onPress={() => setViewer(true)}>
            <Image source={{ uri: item.url }} placeholder={{ uri: item.thumbUrl }} style={{ width, height }} contentFit="cover" transition={250} />
          </Pressable>
        )}
      />
      {label(images[index]) ? (
        <View style={{ position: 'absolute', left: 16, bottom: 44 }}>
          <Pill label={label(images[index])!} icon="door-open" color={colors.inkStrong} bg={colors.white} />
        </View>
      ) : null}
      <View style={{ position: 'absolute', bottom: 40, right: 16, backgroundColor: 'rgba(43,55,82,0.6)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 }}>
        <AppText variant="tiny" color={colors.white}>{index + 1}/{images.length}</AppText>
      </View>

      <Modal visible={viewer} transparent animationType="fade" onRequestClose={() => setViewer(false)}>
        <View style={{ flex: 1, backgroundColor: '#0E1422' }}>
          <FlatList
            data={images}
            horizontal
            pagingEnabled
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(i) => i.id}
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
        </View>
      </Modal>
    </View>
  );
}
