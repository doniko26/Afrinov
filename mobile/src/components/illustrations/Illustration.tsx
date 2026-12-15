import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { colors } from '@/theme';

export type IllustrationKind = 'publish' | 'search' | 'messages' | 'favorites' | 'orders' | 'notifications' | 'delivery' | 'talents' | 'listing' | 'success' | 'lock';

const W = 300;
const H = 230;

/** Capsules diagonales grises en arrière-plan (signature des écrans vides). */
function Blobs() {
  const caps = [
    { x: 40, y: 70, w: 150, r: -45 },
    { x: 120, y: 120, w: 210, r: -45 },
    { x: 205, y: 40, w: 70, r: -45 },
    { x: 15, y: 140, w: 70, r: -45 },
    { x: 225, y: 175, w: 70, r: -45 },
  ];
  return (
    <G>
      {caps.map((c, i) => (
        <Rect key={i} x={c.x} y={c.y} width={c.w} height={58} rx={29} fill={colors.blob} transform={`rotate(${c.r} ${c.x + c.w / 2} ${c.y + 29})`} />
      ))}
    </G>
  );
}

function Hexagon({ cx = 150, cy = 112, r = 64, children }: { cx?: number; cy?: number; r?: number; children?: React.ReactNode }) {
  const pts = (rr: number, dy = 0) =>
    Array.from({ length: 6 })
      .map((_, i) => {
        const a = (Math.PI / 3) * i - Math.PI / 2;
        return `${cx + rr * Math.cos(a)},${cy + dy + rr * Math.sin(a)}`;
      })
      .join(' ');
  return (
    <G>
      <Polygon points={pts(r, 7)} fill="#C9D2E1" />
      <Polygon points={pts(r)} fill="url(#hex)" />
      {children}
    </G>
  );
}

function Center({ kind, label }: { kind: IllustrationKind; label?: string }) {
  switch (kind) {
    case 'publish':
    case 'listing':
      return (
        <G>
          <Rect x={104} y={62} width={96} height={118} rx={12} fill={colors.lavender} transform="rotate(-12 152 121)" />
          <Rect x={110} y={56} width={96} height={118} rx={12} fill="#A6ABF8" transform="rotate(-6 158 115)" />
          <Rect x={116} y={50} width={96} height={118} rx={12} fill={colors.primary} />
          <SvgText x={128} y={78} fill={colors.white} fontSize={11} fontFamily="Nunito_800ExtraBold">{label ?? 'Occa’Z Market'}</SvgText>
          <Rect x={128} y={88} width={56} height={6} rx={3} fill={colors.white} opacity={0.85} />
          <Rect x={128} y={100} width={40} height={6} rx={3} fill={colors.white} opacity={0.6} />
          <Rect x={150} y={118} width={78} height={44} rx={10} fill={colors.yellow} />
          <Path d="M163 148 l12 -14 l9 9 l7 -6 l12 11 Z" fill={colors.white} />
          <Circle cx={170} cy={130} r={5} fill={colors.white} />
          <Circle cx={222} cy={168} r={15} fill={colors.success} />
          <Path d="M215 168 h14 M222 161 v14" stroke={colors.white} strokeWidth={3.5} strokeLinecap="round" />
        </G>
      );
    case 'search':
      return (
        <G>
          <Hexagon />
          <Circle cx={140} cy={104} r={30} fill={colors.white} stroke={colors.primary} strokeWidth={9} />
          <Rect x={160} y={124} width={36} height={14} rx={7} fill={colors.primary} transform="rotate(45 178 131)" />
          <Rect x={127} y={98} width={26} height={6} rx={3} fill={colors.primaryTint} />
          <Rect x={127} y={109} width={18} height={6} rx={3} fill={colors.primaryTint} />
        </G>
      );
    case 'messages':
      return (
        <G>
          <Hexagon />
          <Rect x={104} y={78} width={86} height={52} rx={18} fill={colors.primary} />
          <Path d="M120 128 l-6 16 l20 -14 Z" fill={colors.primary} />
          <Rect x={118} y={96} width={52} height={6} rx={3} fill={colors.white} />
          <Rect x={118} y={108} width={34} height={6} rx={3} fill={colors.white} opacity={0.7} />
          <Rect x={150} y={118} width={62} height={40} rx={15} fill={colors.mint} />
          <Path d="M196 156 l8 12 l-20 -10 Z" fill={colors.mint} />
          <Circle cx={168} cy={138} r={4} fill={colors.white} />
          <Circle cx={181} cy={138} r={4} fill={colors.white} />
          <Circle cx={194} cy={138} r={4} fill={colors.white} />
        </G>
      );
    case 'favorites':
      return (
        <G>
          <Hexagon />
          <Path d="M150 152 C 108 124 104 98 118 86 C 131 75 145 82 150 94 C 155 82 169 75 182 86 C 196 98 192 124 150 152 Z" fill={colors.danger} />
          <Path d="M124 96 C 128 90 134 88 139 90" stroke={colors.white} strokeWidth={5} strokeLinecap="round" fill="none" opacity={0.8} />
        </G>
      );
    case 'orders':
      return (
        <G>
          <Hexagon />
          <Path d="M110 96 l40 -18 l40 18 l-40 18 Z" fill={colors.yellow} />
          <Path d="M110 96 v44 l40 20 v-46 Z" fill="#E7A93E" />
          <Path d="M190 96 v44 l-40 20 v-46 Z" fill="#F7CE7A" />
          <Path d="M130 87 l40 18 v12" stroke={colors.white} strokeWidth={6} fill="none" opacity={0.85} />
        </G>
      );
    case 'delivery':
      return (
        <G>
          <Hexagon />
          <Rect x={150} y={80} width={40} height={36} rx={6} fill={colors.yellow} />
          <Path d="M150 98 h40" stroke="#E7A93E" strokeWidth={4} />
          <Path d="M104 132 h50 l14 -18 h22" stroke={colors.primary} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <Rect x={110} y={112} width={34} height={18} rx={8} fill={colors.coral} />
          <Circle cx={116} cy={142} r={13} fill={colors.navy} />
          <Circle cx={116} cy={142} r={5} fill={colors.white} />
          <Circle cx={186} cy={142} r={13} fill={colors.navy} />
          <Circle cx={186} cy={142} r={5} fill={colors.white} />
        </G>
      );
    case 'notifications':
      return (
        <G>
          <Hexagon />
          <Path d="M150 72 c 22 0 34 16 34 38 v18 l10 12 h-88 l10 -12 v-18 c 0 -22 12 -38 34 -38 Z" fill={colors.primary} />
          <Circle cx={150} cy={148} r={10} fill={colors.primaryDark} />
          <Circle cx={180} cy={80} r={11} fill={colors.danger} />
        </G>
      );
    case 'talents':
      return (
        <G>
          <Hexagon />
          <Circle cx={150} cy={96} r={22} fill={colors.peach} />
          <Path d="M128 92 c 2 -18 42 -22 44 0 c -10 -6 -30 -6 -44 0 Z" fill={colors.navy} />
          <Path d="M112 162 c 4 -30 72 -30 76 0 Z" fill={colors.mint} />
          <Rect x={168} y={128} width={40} height={30} rx={7} fill={colors.yellow} />
          <Rect x={180} y={122} width={16} height={8} rx={3} fill="none" stroke="#E7A93E" strokeWidth={3} />
        </G>
      );
    case 'lock':
      return (
        <G>
          <Hexagon />
          <Rect x={120} y={104} width={60} height={50} rx={12} fill={colors.primary} />
          <Path d="M132 104 v-12 c 0 -24 36 -24 36 0 v12" stroke={colors.primary} strokeWidth={9} fill="none" />
          <Circle cx={150} cy={126} r={7} fill={colors.white} />
          <Rect x={147} y={128} width={6} height={14} rx={3} fill={colors.white} />
        </G>
      );
    case 'success':
    default:
      return (
        <G>
          <Hexagon />
          <Circle cx={150} cy={112} r={40} fill={colors.success} />
          <Path d="M131 112 l13 13 l26 -27" stroke={colors.white} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </G>
      );
  }
}

/** Confetti flottant (points et bâtonnets pastel animés). */
function Piece({ x, y, color, bar, rot = 0, delay }: { x: number; y: number; color: string; bar?: boolean; rot?: number; delay: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withRepeat(withSequence(withTiming(1, { duration: 1700, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 1700, easing: Easing.inOut(Easing.quad) })), -1));
  }, [t, delay]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -8 * t.value }, { rotate: `${rot + t.value * 14}deg` }] }));
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, backgroundColor: color, borderRadius: 10 },
        bar ? { width: 34, height: 11 } : { width: 16, height: 16 },
        style,
      ]}
    />
  );
}

export function Illustration({ kind, label, size = 260 }: { kind: IllustrationKind; label?: string; size?: number }) {
  const float = useSharedValue(0);
  useEffect(() => {
    float.value = withRepeat(withSequence(withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 2200, easing: Easing.inOut(Easing.sin) })), -1);
  }, [float]);
  const floating = useAnimatedStyle(() => ({ transform: [{ translateY: -6 * float.value }] }));
  return (
    <View style={{ width: size, height: (size * H) / W, alignSelf: 'center' }}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="hex" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#F6F8FB" />
            <Stop offset="1" stopColor="#DCE3ED" />
          </LinearGradient>
        </Defs>
        <Blobs />
      </Svg>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, floating]}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`}>
          <Defs>
            <LinearGradient id="hex" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#F6F8FB" />
              <Stop offset="1" stopColor="#DCE3ED" />
            </LinearGradient>
          </Defs>
          <Center kind={kind} label={label} />
        </Svg>
      </Animated.View>
      <Piece x={70} y={42} color={colors.pink} bar rot={28} delay={0} />
      <Piece x={232} y={52} color={colors.yellow} delay={300} />
      <Piece x={62} y={120} color={colors.yellow} bar rot={-8} delay={600} />
      <Piece x={240} y={150} color={colors.coral} delay={150} />
      <Piece x={94} y={196} color={colors.lavender} delay={450} />
      <Piece x={210} y={20} color={colors.mint} bar rot={-50} delay={900} />
    </View>
  );
}
