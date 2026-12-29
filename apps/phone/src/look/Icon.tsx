import { SymbolView, type SFSymbol, type SymbolWeight } from 'expo-symbols';
import type { ComponentProps } from 'react';
import { usePalette } from './theme';

type Material = NonNullable<Extract<ComponentProps<typeof SymbolView>['name'], object>['web']>;

/** Apple's symbol on the phone; its nearest kin where the app is looked at in a browser. */
const ICONS = {
  home: ['house.fill', 'home'], library: ['folder.fill', 'folder'], mail: ['envelope.fill', 'mail'], you: ['person.crop.circle.fill', 'account_circle'],
  offline: ['wifi.slash', 'wifi_off'], back: ['chevron.left', 'chevron_left'], next: ['chevron.right', 'chevron_right'], down: ['chevron.down', 'keyboard_arrow_down'], close: ['xmark', 'close'],
  plus: ['plus', 'add'], send: ['arrow.up', 'arrow_upward'], stop: ['stop.fill', 'stop'], microphone: ['mic.fill', 'mic'], keyboard: ['keyboard', 'keyboard'],
  photo: ['photo.on.rectangle', 'photo_library'], camera: ['camera.fill', 'photo_camera'], file: ['doc', 'description'], folder: ['folder', 'folder'], attach: ['paperclip', 'attach_file'],
  check: ['checkmark', 'check'], more: ['ellipsis', 'more_horiz'], search: ['magnifyingglass', 'search'], copy: ['doc.on.doc', 'content_copy'], share: ['square.and.arrow.up', 'ios_share'],
  trash: ['trash', 'delete'], edit: ['pencil', 'edit'], undo: ['arrow.uturn.backward', 'undo'], retry: ['arrow.clockwise', 'refresh'], fork: ['arrow.triangle.branch', 'fork_right'],
  up: ['hand.thumbsup', 'thumb_up'], poor: ['hand.thumbsdown', 'thumb_down'], upFilled: ['hand.thumbsup.fill', 'thumb_up'], poorFilled: ['hand.thumbsdown.fill', 'thumb_down'],
  run: ['terminal', 'terminal'], program: ['bolt', 'bolt'], files: ['doc.text', 'article'], agents: ['person.2', 'group'], memory: ['brain', 'psychology'], tasks: ['checklist', 'checklist'],
  web: ['globe', 'language'], report: ['chart.line.uptrend.xyaxis', 'monitoring'], tool: ['wrench.and.screwdriver', 'build'], think: ['sparkle', 'auto_awesome'],
  warning: ['exclamationmark.triangle.fill', 'warning'], failed: ['exclamationmark.circle.fill', 'error'], done: ['checkmark.circle.fill', 'check_circle'], shield: ['exclamationmark.shield.fill', 'gpp_maybe'],
  question: ['questionmark.bubble.fill', 'help'], plan: ['list.bullet.clipboard', 'assignment'], machine: ['desktopcomputer', 'computer'], app: ['macwindow', 'web_asset'], changes: ['plusminus', 'difference'],
  activity: ['waveform.path.ecg', 'timeline'], settings: ['gearshape', 'settings'], model: ['cpu', 'memory'], usage: ['gauge.with.dots.needle.50percent', 'speed'], key: ['key', 'key'], plugins: ['puzzlepiece.extension', 'extension'],
  look: ['circle.lefthalf.filled', 'contrast'], bell: ['bell', 'notifications'], update: ['arrow.down.circle', 'download'], out: ['rectangle.portrait.and.arrow.right', 'logout'], server: ['server.rack', 'dns'],
  link: ['arrow.up.right', 'arrow_outward'], clock: ['clock', 'schedule'], pin: ['pin', 'push_pin'], star: ['star', 'star'], write: ['square.and.pencil', 'edit_square'], reply: ['arrowshape.turn.up.left', 'reply'], explore: ['safari', 'explore'],
} as const satisfies Record<string, readonly [SFSymbol, Material]>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 18, color, weight = 'medium' }: { name: IconName; size?: number; color?: string; weight?: SymbolWeight }) {
  const palette = usePalette();
  const [ios, web] = ICONS[name];

  return <SymbolView name={{ ios, android: web, web }} size={size} weight={weight} tintColor={color ?? palette.text2} style={{ width: size + 3, height: size + 3 }} />;
}
