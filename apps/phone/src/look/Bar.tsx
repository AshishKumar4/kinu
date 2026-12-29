import { View } from 'react-native';
import { Text } from './Text';
import { usePalette } from './theme';

function inkOf(share: number) {
  if (share > 0.9) return 'danger';

  return share > 0.7 ? 'warning' : 'accent';
}

/** How much of something is used. */
export function Bar({ share, thin = false }: { share: number; thin?: boolean }) {
  const palette = usePalette();
  const width = Math.min(100, Math.max(share > 0 ? 1.5 : 0, share * 100));

  return <View style={{ height: thin ? 4 : 6, borderRadius: 3, backgroundColor: palette.fill, overflow: 'hidden' }}><View style={{ height: '100%', borderRadius: 3, width: `${width}%`, backgroundColor: palette[inkOf(share)] }} /></View>;
}

/** One figure and what it is; a few stand side by side. */
export function Figure({ value, label }: { value: string; label: string }) {
  const palette = usePalette();

  return <View style={{ flex: 1, padding: 14, borderRadius: 20, borderCurve: 'continuous', backgroundColor: palette.surface, gap: 2 }}><Text kind="title" tabular numberOfLines={1} adjustsFontSizeToFit>{value}</Text><Text kind="meta" ink="text3">{label}</Text></View>;
}
