import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { native } from '~/chat/dictation';

/** Brings a file of Kinu's to the phone and shows it in the system's own viewer, from which it can be shared or kept. */
export async function lookAt(link: string, name: string): Promise<void> {
  if (Platform.OS === 'web') {
    await WebBrowser.openBrowserAsync(link);

    return;
  }

  const kept = await File.downloadFileAsync(link, new File(Paths.cache, `${String(Date.now())}-${name}`), { idempotent: true });

  if (native === null) await Sharing.shareAsync(kept.uri);
  else await native.lookAt(kept.uri, name);
}
