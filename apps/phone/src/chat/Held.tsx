import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { Share } from 'react-native';
import { detachPromise, rowText, type UIMessage, type WorkspaceRpc } from 'kinu';
import { useAct } from '~/look/Press';
import { Sheet, SheetRow } from '~/look/Sheet';
import { Text } from '~/look/Text';

/** What one message can do, from a long touch on it. */
export function Held({ message, onClose, rpc, own, onDraft, onReverted }: {
  message: UIMessage | null; onClose: () => void; rpc: WorkspaceRpc; own: boolean; onDraft: (draft: string) => void; onReverted: () => void;
}) {
  const router = useRouter();
  const { problem, act } = useAct();
  const words = message === null ? '' : rowText(message);
  const mine = message?.role === 'user';

  return (
    <Sheet open={message !== null} onClose={onClose}>
      <SheetRow icon="copy" label="Copy" onPress={() => { detachPromise(() => Clipboard.setStringAsync(words)); onClose(); }} />
      <SheetRow icon="share" label="Share" onPress={() => { onClose(); detachPromise(() => Share.share({ message: words })); }} />
      {mine && <SheetRow icon="edit" label="Write it again" about="Puts these words in the message box" onPress={() => { onDraft(words); onClose(); }} />}
      {own && message !== null && (
        <SheetRow icon="fork" label="Continue in a copy" about="A new workspace with everything up to here" onPress={() => {
          act(async () => {
            const made = await rpc('forkAgent', [message.id, {}]);

            onClose();
            router.push({ pathname: '/w/[name]', params: { name: made.name } });
          });
        }} />
      )}
      {own && mine && message !== null && (
        <SheetRow icon="undo" label="Go back to before this" about="Undoes this message, what came after it, and its file changes" danger onPress={() => {
          act(async () => {
            await rpc('revertConversation', [message.id]);
            onReverted();
            onDraft(words);
            onClose();
          });
        }} />
      )}
      {problem !== null && <Text kind="quiet" ink="danger" style={{ paddingHorizontal: 20, paddingVertical: 8 }}>{problem}</Text>}
    </Sheet>
  );
}
