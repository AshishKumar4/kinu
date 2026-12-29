import * as Haptics from 'expo-haptics';
import { detachPromise } from 'kinu';

/** What the hand is told. */
export const feel = {
  pick: () => { detachPromise(() => Haptics.selectionAsync()); },
  soft: () => { detachPromise(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft)); },
  tap: () => { detachPromise(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)); },
  send: () => { detachPromise(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)); },
  stop: () => { detachPromise(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)); },
  done: () => { detachPromise(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)); },
  asked: () => { detachPromise(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)); },
};
