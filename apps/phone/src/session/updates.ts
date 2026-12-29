import * as Updates from 'expo-updates';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { detachPromise } from 'kinu';

/** Whether a newer app is on this phone, waiting to be opened. */
export function useFresh() {
  const { isUpdatePending, isChecking, isDownloading } = Updates.useUpdates();

  return { ready: isUpdatePending, looking: isChecking || isDownloading };
}

/** Asks Kinu for a newer app and brings it here. True when one now waits. */
export async function bringUpdate(): Promise<boolean> {
  if (!Updates.isEnabled) return false;
  const { isAvailable } = await Updates.checkForUpdateAsync();

  if (!isAvailable) return false;

  return (await Updates.fetchUpdateAsync()).isNew;
}

/** Looks each time the person comes back to the app. An answer that cannot come now comes with the next return. */
export function useUpdatesOnReturn(): void {
  useEffect(() => {
    const seen = AppState.addEventListener('change', (state) => { if (state === 'active') detachPromise(bringUpdate); });

    return () => { seen.remove(); };
  }, []);
}
