import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { detachPromise, serverUrl, type ShownAttachment } from 'kinu';
import { feel } from '~/look/feel';
import { Bare } from '~/look/Field';
import { BOX } from '~/look/Foot';
import { Glass } from '~/look/Glass';
import { Icon, type IconName } from '~/look/Icon';
import { IconButton, Press } from '~/look/Press';
import { Text } from '~/look/Text';
import { clear, usePalette } from '~/look/theme';
import { useDictation } from './dictation';
import { pickFiles, takePhoto, pickPhotos } from './pick';

export interface ComposerProps {
  readonly draft: string;
  readonly onDraft: (draft: string) => void;
  readonly placeholder: string;
  readonly onSend: () => void;
  /** Absent while nothing runs. */
  readonly onStop?: (() => void) | undefined;
  readonly attachments: readonly ShownAttachment[];
  readonly onAttach: (files: readonly File[]) => void;
  readonly onDetach: (index: number) => void;
  /** Names the phone should spell as they are written here when it hears them. */
  readonly names: readonly string[];
  /** Drawn on top of the box: what the chat has to say, what waits on its person. */
  readonly above?: ReactNode;
  readonly plan?: boolean;
  /** Absent where there is nobody yet to plan. */
  readonly onPlan?: (plan: boolean) => void;
  readonly autoFocus?: boolean;
  readonly busy?: boolean;
}

function Attached({ item, onRemove }: { item: ShownAttachment; onRemove: () => void }) {
  const palette = usePalette();
  const { state } = item;
  const icon = item.mediaType.startsWith('image/') ? 'photo' : 'file';

  return (
    <View style={{ height: 58, minWidth: 58, maxWidth: 190, borderRadius: 14, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: palette.fill, flexDirection: 'row', alignItems: 'center' }}>
      {item.preview !== null
        ? <Image source={{ uri: serverUrl(item.preview) }} style={{ width: 58, height: 58 }} contentFit="cover" />
        : <View style={{ width: 44, alignItems: 'center' }}>{state.kind === 'uploading' ? <ActivityIndicator size="small" color={palette.accent} /> : <Icon name={state.kind === 'failed' ? 'failed' : icon} size={17} color={state.kind === 'failed' ? palette.danger : palette.text2} />}</View>}
      {item.preview === null && <View style={{ flexShrink: 1, paddingRight: 30 }}><Text kind="label" numberOfLines={1}>{item.name}</Text>{state.kind === 'uploading' && <Text kind="meta" ink="text3" tabular>{Math.round(state.share * 100)}%</Text>}</View>}
      <Press onPress={onRemove} accessibilityLabel={`Remove ${item.name}`} hitSlop={8} style={{ position: 'absolute', top: 4, right: 4, width: 21, height: 21, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: clear('#000000', 0.62) }}><Icon name="close" size={9} color="#ffffff" weight="bold" /></Press>
    </View>
  );
}

function TrayTile({ icon, label, tint, chosen = false, onPress }: { icon: IconName; label: string; tint: string; chosen?: boolean; onPress: () => void }) {
  const palette = usePalette();

  return (
    <Press onPress={onPress} accessibilityState={{ selected: chosen }} accessibilityLabel={label} style={{ flex: 1, height: 66, gap: 5, borderRadius: 18, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: chosen ? clear(tint, 0.2) : clear(palette.text, 0.055) }}>
      <Icon name={icon} size={19} color={tint} /><Text kind="label" ink="text2">{label}</Text>
    </Press>
  );
}

/** What a message can take with it, and whether its work is planned first. */
function Tray({ onPick, plan, onPlan }: { onPick: (from: () => Promise<readonly File[]>) => void; plan: boolean; onPlan: ((plan: boolean) => void) | undefined }) {
  const palette = usePalette();

  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 9, paddingBottom: 9 }}>
      <TrayTile icon="photo" label="Photos" tint={palette.accent} onPress={() => { onPick(pickPhotos); }} />
      <TrayTile icon="camera" label="Camera" tint={palette.accent} onPress={() => { onPick(takePhoto); }} />
      <TrayTile icon="file" label="Files" tint={palette.accent} onPress={() => { onPick(pickFiles); }} />
      {onPlan !== undefined && <TrayTile icon="plan" label="Plan first" tint={palette.info} chosen={plan} onPress={() => { onPlan(!plan); }} />}
    </View>
  );
}

/** Where one writes: the box, what goes with it, and one way on. Nothing stands under it. */
export function Composer(props: ComposerProps) {
  const palette = usePalette();
  const [focused, setFocused] = useState(false);
  const [adding, setAdding] = useState(false);
  const { draft, onDraft, attachments, onStop, onPlan } = props;
  const dictation = useDictation({ names: props.names, draft, onDraft });
  const empty = draft.trim() === '' && attachments.length === 0;

  const add = (from: () => Promise<readonly File[]>) => {
    setAdding(false);
    detachPromise(async () => {
      const files = await from();

      if (files.length > 0) props.onAttach(files);
    });
  };

  const send = () => {
    if (empty) return;
    feel.send();
    dictation.stop();
    props.onSend();
  };

  return (
    <View style={{ gap: 8 }}>
      {props.above}
      <Glass line={dictation.listening ? palette.accent : clear(palette.text, focused ? 0.2 : 0.1)} style={{ borderRadius: BOX.radius, borderCurve: 'continuous' }}>
        {attachments.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, padding: 10, paddingBottom: 2 }}>
            {attachments.map((item, at) => <Attached key={item.key} item={item} onRemove={() => { props.onDetach(at); }} />)}
          </ScrollView>
        )}
        {props.plan === true && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingTop: 11, paddingLeft: 17 }}><Icon name="plan" size={12} color={palette.info} /><Text kind="meta" ink="info" style={{ fontWeight: '600' }}>Plan first</Text></View>}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', padding: BOX.inset }}>
          <IconButton name={adding ? 'close' : 'plus'} label={adding ? 'Close' : 'Add a photo or file'} size={BOX.round} ground={clear(palette.text, 0.07)} color={palette.text2} onPress={() => { setAdding(!adding); }} />
          <View style={{ flex: 1, minHeight: BOX.round, justifyContent: 'center' }}>
            <Bare label="Message" testID="composer" value={draft} onChangeText={onDraft} multiline placeholder={dictation.listening ? 'Listening…' : props.placeholder} autoFocus={props.autoFocus === true} onFocus={() => { setFocused(true); }} onBlur={() => { setFocused(false); }}
              style={{ maxHeight: 176, paddingVertical: 8, paddingHorizontal: BOX.words }} />
          </View>
          {dictation.can && <IconButton name="microphone" label={dictation.listening ? 'Stop dictating' : 'Dictate'} size={BOX.round} color={dictation.listening ? palette.accentOn : palette.text2} ground={dictation.listening ? palette.accentFill : undefined} onPress={dictation.toggle} />}
          {onStop !== undefined && empty
            ? <IconButton name="stop" label="Stop" size={BOX.round} ground={palette.danger} color={palette.dangerOn} onPress={() => { feel.stop(); onStop(); }} />
            : <Press onPress={send} disabled={empty || props.busy === true} accessibilityLabel="Send" testID="send" style={{ width: BOX.round, height: BOX.round, borderRadius: BOX.round / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: empty ? clear(palette.text, 0.07) : palette.accentFill }}>
              {props.busy === true ? <ActivityIndicator size="small" color={palette.accentOn} /> : <Icon name="send" size={17} color={empty ? palette.text3 : palette.accentOn} weight="bold" />}
            </Press>}
        </View>
        {adding && <Tray onPick={add} plan={props.plan === true} onPlan={onPlan === undefined ? undefined : (plan) => { setAdding(false); onPlan(plan); }} />}
      </Glass>
      {dictation.problem !== null && <Text kind="meta" ink="danger" style={{ paddingHorizontal: 16 }}>{dictation.problem}</Text>}
    </View>
  );
}
