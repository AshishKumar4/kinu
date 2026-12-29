import { setting } from '~/look/settings';

/** A browser is never opened to look after anything. */
export const watchSetting = setting('watch', ['off', 'on'], 'off');

export const leave = () => Promise.resolve();

export const setWatch = () => Promise.resolve(false);
