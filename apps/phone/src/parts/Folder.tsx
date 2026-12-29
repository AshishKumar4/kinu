import { useState } from 'react';
import { View } from 'react-native';
import { timeAgo } from 'kinu';
import { Search } from '~/look/Field';
import { Icon, type IconName } from '~/look/Icon';
import { bytes } from '~/look/format';
import { Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { SPACE, usePalette, type Palette } from '~/look/theme';

export interface Entry { readonly name: string; readonly type: 'file' | 'dir'; readonly size?: number; readonly at?: number }

type Tint = 'info' | 'success' | 'warning' | 'web' | 'memory' | 'text2' | 'danger';

const KINDS: readonly (readonly [RegExp, IconName, Tint])[] = [
  [/\.(png|jpe?g|gif|webp|svg|heic|avif)$/iu, 'photo', 'web'], [/\.(md|txt|rtf|docx?)$/iu, 'files', 'text2'], [/\.(ts|tsx|js|jsx|mjs|py|rs|go|c|h|cpp|swift|java|rb|sh|css|html|sql)$/iu, 'run', 'warning'],
  [/\.(json|ya?ml|toml|csv|xlsx?)$/iu, 'report', 'success'], [/\.pdf$/iu, 'file', 'danger'],
];

export function fileMark(name: string): readonly [IconName, keyof Palette & Tint] {
  const found = KINDS.find(([pattern]) => pattern.test(name));

  return found === undefined ? ['file', 'text2'] : [found[1], found[2]];
}

/** A folder's things: folders first, then files, and a way to find one by its name. */
export function Folder({ entries, onOpen, onHold }: { entries: readonly Entry[]; onOpen: (entry: Entry) => void; onHold?: (entry: Entry) => void }) {
  const palette = usePalette();
  const [find, setFind] = useState('');
  const shown = entries.filter(({ name }) => name.toLowerCase().includes(find.trim().toLowerCase())).toSorted((a, b) => Number(b.type === 'dir') - Number(a.type === 'dir') || a.name.localeCompare(b.name, undefined, { numeric: true }));

  return (
    <View style={{ gap: 6 }}>
      {entries.length > 8 && <Search label="Find in this folder" value={find} onChange={setFind} />}
      {shown.map((entry) => {
        const [icon, tint] = entry.type === 'dir' ? (['folder', 'info'] as const) : fileMark(entry.name);

        return (
          <Press key={entry.name} look="row" onPress={() => { onOpen(entry); }} {...(onHold !== undefined && { onLongPress: () => { onHold(entry); } })} accessibilityLabel={`${entry.type === 'dir' ? 'Folder' : 'File'} ${entry.name}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, paddingHorizontal: SPACE.edge, paddingVertical: 7 }}>
            <Icon name={icon} size={20} color={palette[tint]} />
            <View style={{ flex: 1 }}>
              <Text kind="row" numberOfLines={1} style={{ fontWeight: '500' }}>{entry.name}</Text>
              {(entry.size !== undefined || entry.at !== undefined) && <Text kind="meta" ink="text3" tabular>{[entry.type === 'file' && entry.size !== undefined ? bytes(entry.size) : null, entry.at === undefined ? null : timeAgo(entry.at)].filter(Boolean).join('  ·  ')}</Text>}
            </View>
            {entry.type === 'dir' && <Icon name="next" size={11} color={palette.text3} />}
          </Press>
        );
      })}
    </View>
  );
}
