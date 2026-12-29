import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from './Icon';
import { Press } from './Press';
import { Text } from './Text';
import { RADIUS, usePalette } from './theme';

/** Something small, asked over the screen it is about. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityLabel="Close" onPress={onClose} style={{ position: 'absolute', inset: 0, backgroundColor: palette.scrim }} />
      <View pointerEvents="box-none" style={{ flex: 1, justifyContent: 'flex-end' }}>
        <View style={{ maxHeight: height * 0.84, backgroundColor: palette.overlay, borderTopLeftRadius: RADIUS.sheet, borderTopRightRadius: RADIUS.sheet, borderCurve: 'continuous' }}>
          <View style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, marginTop: 7, marginBottom: 5, backgroundColor: palette.border }} />
          {title !== undefined && <Text kind="title" style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 6 }}>{title}</Text>}
          <ScrollView bounces={false} contentContainerStyle={{ paddingBottom: insets.bottom + 12 }}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function SheetRow({ icon, label, about, danger = false, onPress }: { icon: IconName; label: string; about?: string; danger?: boolean; onPress: () => void }) {
  const palette = usePalette();

  return (
    <Press look="row" onPress={onPress} accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 15, minHeight: 54, paddingHorizontal: 20, paddingVertical: 8 }}>
      <Icon name={icon} size={19} color={danger ? palette.danger : palette.text2} />
      <View style={{ flex: 1 }}><Text kind="row" ink={danger ? 'danger' : 'text'} style={{ fontWeight: '500' }}>{label}</Text>{about !== undefined && <Text kind="quiet" ink="text3">{about}</Text>}</View>
    </Press>
  );
}
