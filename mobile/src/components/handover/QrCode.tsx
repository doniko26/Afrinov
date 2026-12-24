import { useMemo } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import qrcode from 'qrcode-generator';
import { colors } from '@/theme';

/** QR dessiné en vectoriel : net sur tous les écrans, sans image ni réseau. */
export function QrCode({ value, size = 190 }: { value: string; size?: number }) {
  const { n, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return { n: count, path: d };
  }, [value]);
  // marge blanche de 2 modules, nécessaire à la lecture
  return (
    <Svg width={size} height={size} viewBox={`-2 -2 ${n + 4} ${n + 4}`}>
      <Rect x={-2} y={-2} width={n + 4} height={n + 4} fill={colors.white} />
      <Path d={path} fill={colors.inkStrong} />
    </Svg>
  );
}
