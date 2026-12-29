import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { detachPromise } from 'kinu';
import { bringUpdate } from './updates';
import { leave } from './watch';

/** What the app does as its person comes and goes: it looks for a newer self, notes how things stood, and opens what a
 *  notice was about. */
export function useComingsAndGoings(): void {
  const router = useRouter();

  useEffect(() => {
    const moved = AppState.addEventListener('change', (state) => {
      if (state === 'active') detachPromise(bringUpdate);

      if (state === 'background') detachPromise(leave);
    });

    const tapped = Notifications.addNotificationResponseReceivedListener(({ notification }) => {
      const workspace = notification.request.content.data?.['workspace'];

      if (typeof workspace === 'string') router.push({ pathname: '/w/[name]', params: { name: workspace } });
    });

    return () => {
      moved.remove();
      tapped.remove();
    };
  }, [router]);
}
