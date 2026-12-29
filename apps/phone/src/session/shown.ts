import { Directory, File, Paths } from 'expo-file-system';
import { detachPromise, keepOn } from 'kinu';

/** What this phone showed last, in the folder iOS empties when it needs the room and leaves out of backups. */
const folder = (path: readonly string[] = []) => new Directory(Paths.cache, 'shown', ...path);

const last = (path: readonly string[]) => new File(folder(path), 'last.json');

export function keepShown(): void {
  keepOn({
    read: (path) => {
      const file = last(path);

      return file.exists ? file.textSync() : null;
    },
    write: (path, text) => {
      folder(path).create({ intermediates: true, idempotent: true });
      detachPromise(() => last(path).write(text));
    },
  });
}

/** Another person, or another Kinu, sees nothing of the last one's. */
export function forgetShown(): void {
  const shown = folder();

  if (shown.exists) shown.delete();
}
