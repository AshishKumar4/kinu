import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { account, countOf, workspaceDisplayTitle } from 'kinu';
import { setting } from '~/look/settings';
import { bringUpdate } from './updates';

/**
 * Looks after the workspaces while the app is closed. iOS opens the app for a moment when it sees fit, at most every
 * quarter of an hour, and the app reads the workspaces once and says what is new: what waits on its person, what ended.
 * Apple's own push, which would say it at once, is for paid developer teams.
 */
const WATCH = 'kinu.watch';

const EVERY_MINUTES = 15;

export const watchSetting = setting('watch', ['off', 'on'], 'off');

/** What the last look saw, so one thing is said once. */
const seen = { waiting: 'watch.waiting', working: 'watch.working' } as const;

const recall = (key: string): ReadonlySet<string> => new Set((localStorage.getItem(key) ?? '').split(' ').filter(Boolean));

const say = (workspace: string, title: string, body: string) => Notifications.scheduleNotificationAsync({ content: { title, body, sound: true, data: { workspace } }, trigger: null });

async function look(aloud: boolean): Promise<void> {
  const { entries } = await account.listWorkspaces({ limit: 50 });
  const waiting = entries.filter(({ decisions }) => decisions > 0);
  const working = entries.filter(({ overview }) => overview?.activity === 'working');

  if (aloud) {
    const told = recall(seen.waiting);
    const were = recall(seen.working);

    for (const entry of waiting) if (!told.has(entry.name)) await say(entry.name, workspaceDisplayTitle(entry), `${countOf(entry.decisions, 'thing')} for you to decide`);

    for (const entry of entries) if (were.has(entry.name) && !working.includes(entry) && !waiting.includes(entry)) await say(entry.name, workspaceDisplayTitle(entry), entry.overview?.latestRun?.status === 'error' ? 'It stopped on an error' : 'It is done');
  }

  localStorage.setItem(seen.waiting, waiting.map(({ name }) => name).join(' '));
  localStorage.setItem(seen.working, working.map(({ name }) => name).join(' '));
  await Notifications.setBadgeCountAsync(waiting.length);
}

TaskManager.defineTask(WATCH, async () => {
  await look(true);
  await bringUpdate();

  return BackgroundTask.BackgroundTaskResult.Success;
});

/** Remembers how things stand as the person leaves the app, so only what happens after is said. */
export const leave = () => (watchSetting.get() === 'on' ? look(false) : Promise.resolve());

/** Turns the watch on or off. False when the person does not let this app notify them. */
export async function setWatch(on: boolean): Promise<boolean> {
  if (!on) {
    watchSetting.set('off');
    await BackgroundTask.unregisterTaskAsync(WATCH);

    return true;
  }

  const { granted } = await Notifications.requestPermissionsAsync();

  if (!granted) return false;
  await BackgroundTask.registerTaskAsync(WATCH, { minimumInterval: EVERY_MINUTES });
  watchSetting.set('on');

  return true;
}
