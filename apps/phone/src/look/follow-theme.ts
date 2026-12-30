import { useEffect } from 'react';
import { AppState } from 'react-native';
import { detachPromise, getWornTheme, setAccountTheme, type ThemeName } from 'kinu';
import { paletteSetting } from './settings';

async function follow(): Promise<void> {
  paletteSetting.set((await getWornTheme()).theme);
}

/** The app wears what its person picked on any of their surfaces, else what the platform set: read as it opens and as it
 *  is come back to. */
export function useFollowedTheme(): void {
  useEffect(() => {
    detachPromise(follow);
    const back = AppState.addEventListener('change', (state) => { if (state === 'active') detachPromise(follow); });

    return () => { back.remove(); };
  }, []);
}

/** The person's pick, for the site and their other surfaces too: worn at once, and put back if it could not be kept. */
export async function pickTheme(theme: ThemeName): Promise<void> {
  const worn = paletteSetting.get();

  paletteSetting.set(theme);

  try {
    await setAccountTheme(theme);
  } catch (cause) {
    paletteSetting.set(worn);
    throw cause;
  }
}
