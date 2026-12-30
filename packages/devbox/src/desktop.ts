import { DESKTOP_PANEL_HEIGHT, WALLPAPER_PY, type DesktopColours } from './desktop-wallpaper';

export const DESKTOP_PORT = 6080;

/** Where the desktop's parts write what went wrong. */
export const DESKTOP_LOG = '/tmp/devbox-desktop.log';

const LOG = DESKTOP_LOG;

/** The session's own files: its two launchers and its panel's configuration. */
const SESSION = '/usr/local/share/devbox/desktop';

/** The screen, which the client scales to its frame. 768 high: no vision model Kinu serves resizes a screenshot this size,
 *  so an agent's points are the screen's own pixels (D89). */
export const DESKTOP_SIZE = { width: 1280, height: 768 } as const;

/**
 * How `computer.watch` tiles its frames (D89): each at `percent` of the screen's width and height, scrot's own thumbnail,
 * `columns[n - 1]` to a row for `n` frames, in reading order; as many frames as `columns` has at most. Measured: four
 * half-size frames read as well as four screenshots and cost what one does; eight at a third lost small text.
 */
export const WATCH_SHEET = { percent: 50, columns: [1, 2, 2, 2, 4, 4, 4, 4] } as const;

/** Chromium's managed policies: every JSON file here applies, merged by key, and refreshes in a running browser. */
export const CHROMIUM_POLICIES = '/etc/chromium/policies/managed';

/**
 * The box's own Chromium policy, rewritten at every start; any other file in {@link CHROMIUM_POLICIES} is left alone, so a
 * host or an eval layers its own beside it under keys of its own. `CACertificates` names exactly this start's intercept CA
 * (Chromium 132+ on Linux): Chromium's own roots, and Certificate Transparency, still judge everything else. Debian's
 * Chromium reads none of the system bundle, so before this every intercepted site showed `ERR_CERT_AUTHORITY_INVALID`.
 */
export const BOX_CHROMIUM_POLICY = `${CHROMIUM_POLICIES}/kinu-box.json`;

/** Every key {@link BOX_CHROMIUM_POLICY} holds, as the trust step writes it (`TRUST`), and all it may: an eval that
 *  audits the browser allows the box these and no more (evals/tasks/minecraft.ts). */
export const BOX_CHROMIUM_POLICY_KEYS = ['CACertificates', 'CADistrustedCertificates', 'CommandLineFlagSecurityWarningsEnabled'] as const;

/** The desktop's Chromium profiles: the browser runs as root, in its default user data directory. */
export const CHROMIUM_PROFILES = '/root/.config/chromium';

const launcher = (name: string, exec: string, icon: string) => ['[Desktop Entry]', 'Type=Application', `Name=${name}`, `Exec=${exec}`, `Icon=${icon}`]
  .map((line) => `'${line}'`).join(' ');

/**
 * tint2: launchers (terminal, then browser), the open windows, a clock. The padding fixes the launchers' centres. Its
 * backgrounds come first: an id is resolved as it is read, and one not yet defined is the transparent 0, a black panel.
 */
const panel = (colours: DesktopColours) => `rounded = 0
border_width = 1
border_sides = T
background_color = ${colours.panel} 100
border_color = ${colours.line} 100
rounded = 6
border_width = 2
border_sides = B
background_color = ${colours.overlay} 100
border_color = ${colours.accent} 100
rounded = 6
border_width = 0
background_color = ${colours.fill} 100
border_color = #000000 0
panel_items = LTC
panel_size = 100% ${String(DESKTOP_PANEL_HEIGHT)}
panel_position = bottom center horizontal
panel_padding = 6 4 6
panel_background_id = 1
panel_layer = top
strut_policy = follow_size
wm_menu = 1
launcher_padding = 4 2 8
launcher_background_id = 0
launcher_icon_size = 22
launcher_item_app = ${SESSION}/terminal.desktop
launcher_item_app = ${SESSION}/browser.desktop
taskbar_mode = single_desktop
taskbar_padding = 6 0 4
task_text = 1
task_icon = 1
task_maximum_size = 220 28
task_padding = 10 2 6
task_font = DejaVu Sans 9
task_font_color = ${colours.quiet} 100
task_active_font_color = ${colours.text} 100
task_background_id = 0
task_active_background_id = 2
mouse_hover = 1
task_hover_background_id = 3
time1_format = %H:%M
time1_font = DejaVu Sans 9
clock_font_color = ${colours.quiet} 100
clock_padding = 10 0`;

/** Openbox's frames in the same darks: a quiet title bar, the open window's title in the light text. */
const windows = (colours: DesktopColours) => `border.width: 1
padding.width: 8
padding.height: 5
window.handle.width: 0
window.client.padding.width: 0
window.client.padding.height: 0
window.label.text.justify: left
window.active.border.color: ${colours.line}
window.inactive.border.color: ${colours.line}
window.active.client.color: ${colours.ground}
window.inactive.client.color: ${colours.ground}
window.active.title.bg: flat solid
window.active.title.bg.color: ${colours.surface}
window.inactive.title.bg: flat solid
window.inactive.title.bg.color: ${colours.panel}
window.active.title.separator.color: ${colours.line}
window.inactive.title.separator.color: ${colours.line}
window.active.label.bg: parentrelative
window.inactive.label.bg: parentrelative
window.active.label.text.color: ${colours.text}
window.inactive.label.text.color: ${colours.quiet}
window.active.button.unpressed.bg: parentrelative
window.active.button.unpressed.image.color: ${colours.soft}
window.active.button.hover.bg: flat solid
window.active.button.hover.bg.color: ${colours.overlay}
window.active.button.hover.image.color: ${colours.text}
window.active.button.pressed.bg: flat solid
window.active.button.pressed.bg.color: ${colours.fill}
window.active.button.pressed.image.color: ${colours.accent}
window.active.button.disabled.bg: parentrelative
window.active.button.disabled.image.color: ${colours.faint}
window.active.button.toggled.unpressed.bg: parentrelative
window.active.button.toggled.unpressed.image.color: ${colours.accent}
window.inactive.button.unpressed.bg: parentrelative
window.inactive.button.unpressed.image.color: ${colours.faint}
window.inactive.button.hover.bg: flat solid
window.inactive.button.hover.bg.color: ${colours.fill}
window.inactive.button.hover.image.color: ${colours.soft}
window.inactive.button.pressed.bg: flat solid
window.inactive.button.pressed.bg.color: ${colours.overlay}
window.inactive.button.pressed.image.color: ${colours.text}
window.inactive.button.disabled.bg: parentrelative
window.inactive.button.disabled.image.color: ${colours.line}
window.inactive.button.toggled.unpressed.bg: parentrelative
window.inactive.button.toggled.unpressed.image.color: ${colours.quiet}
window.active.handle.bg: flat solid
window.active.handle.bg.color: ${colours.surface}
window.inactive.handle.bg: flat solid
window.inactive.handle.bg.color: ${colours.panel}
window.active.grip.bg: flat solid
window.active.grip.bg.color: ${colours.surface}
window.inactive.grip.bg: flat solid
window.inactive.grip.bg.color: ${colours.panel}
menu.border.width: 1
menu.border.color: ${colours.line}
menu.separator.color: ${colours.line}
menu.title.bg: flat solid
menu.title.bg.color: ${colours.surface}
menu.title.text.color: ${colours.text}
menu.title.text.justify: left
menu.items.bg: flat solid
menu.items.bg.color: ${colours.panel}
menu.items.text.color: ${colours.text}
menu.items.disabled.text.color: ${colours.faint}
menu.items.active.bg: flat solid
menu.items.active.bg.color: ${colours.overlay}
menu.items.active.text.color: ${colours.text}
menu.items.active.disabled.text.color: ${colours.faint}
osd.border.width: 1
osd.border.color: ${colours.line}
osd.bg: flat solid
osd.bg.color: ${colours.panel}
osd.label.text.color: ${colours.text}
osd.hilight.bg: flat solid
osd.hilight.bg.color: ${colours.accent}
osd.unhilight.bg: flat solid
osd.unhilight.bg.color: ${colours.line}`;

/** Every xterm on the desktop, the launcher's and an agent's, on the desktop's ground. */
const terminals = (colours: DesktopColours) => `XTerm*faceName: Monospace
XTerm*faceSize: 11
XTerm*background: ${colours.ground}
XTerm*foreground: ${colours.text}
XTerm*cursorColor: ${colours.accent}
XTerm*internalBorder: 8`;

/**
 * The first open starts the session; a later one finds it running. A window manager, a panel with a terminal and a
 * browser to launch, and the wallpaper, so a fresh desktop is a desktop and not a black screen (D80, D88). Its first
 * argument is the mark the wallpaper centres, an SVG document, or empty for none.
 */
const desktopStart = (colours: DesktopColours) => `cd /
if ! pgrep -x Xkasmvnc >/dev/null; then
  # No GPU here: SwiftShader is WebGL's only rasteriser, and the container, not Chromium's sandbox, is the boundary.
  printf '%s\\n' 'export CHROMIUM_FLAGS="$CHROMIUM_FLAGS --no-sandbox --disable-gpu --enable-unsafe-swiftshader --disable-dev-shm-usage --disable-component-update --no-first-run --no-default-browser-check"' > /etc/chromium.d/devbox
  mkdir -p ${SESSION} /usr/local/share/themes/Kinu/openbox-3
  printf '%s\\n' ${launcher('Terminal', 'sh -c "cd /workspace 2>/dev/null; exec xterm"', '/usr/share/pixmaps/xterm-color_48x48.xpm')} > ${SESSION}/terminal.desktop
  printf '%s\\n' ${launcher('Browser', 'chromium', '/usr/share/icons/hicolor/48x48/apps/chromium.png')} > ${SESSION}/browser.desktop
  cat > ${SESSION}/tint2rc <<'PANEL'
${panel(colours)}
PANEL
  cat > /usr/local/share/themes/Kinu/openbox-3/themerc <<'WINDOWS'
${windows(colours)}
WINDOWS
  cat > ${SESSION}/Xresources <<'TERMINALS'
${terminals(colours)}
TERMINALS
  cat > ${SESSION}/wallpaper.py <<'WALLPAPER'
${WALLPAPER_PY}
WALLPAPER
  printf '%s' "\${1-}" > ${SESSION}/mark.svg
  sed '/<theme>/,/<\\/theme>/ s#<name>[^<]*</name>#<name>Kinu</name>#' /etc/xdg/openbox/rc.xml > ${SESSION}/rc.xml
  # No X runs, so a display 0 lock is the last start's: a stop ends X with the container and its disk keeps /tmp, and X
  # refused every later start, "Server is already active for display 0" (the container tier's restart, 2026-10-16).
  rm -f /tmp/.X0-lock /tmp/.X11-unix/X0
  setsid Xkasmvnc :0 -geometry ${String(DESKTOP_SIZE.width)}x${String(DESKTOP_SIZE.height)} -depth 24 -interface 0.0.0.0 -websocketPort ${String(DESKTOP_PORT)} \\
    -DisableBasicAuth 1 -sslOnly 0 -SecurityTypes None -AlwaysShared -publicIP 127.0.0.1 >${LOG} 2>&1 </dev/null &
  server=$!
fi
until (exec 3<>/dev/tcp/127.0.0.1/${String(DESKTOP_PORT)}) 2>/dev/null; do
  pgrep -x Xkasmvnc >/dev/null || { [ -n "\${server-}" ] && kill -0 "$server" 2>/dev/null; } || { tail -n 20 ${LOG} >&2; exit 1; }
  sleep 0.05
done
[ -z "\${server-}" ] || DISPLAY=:0 xrdb -nocpp -merge ${SESSION}/Xresources
if ! pgrep -x openbox >/dev/null; then
  DISPLAY=:0 setsid openbox --config-file ${SESSION}/rc.xml >/dev/null 2>&1 </dev/null &
  wm=$!
  until pgrep -x openbox >/dev/null; do kill -0 "$wm" 2>/dev/null || exit 1; sleep 0.01; done
fi
[ -z "\${server-}" ] || DISPLAY=:0 setsid python3 ${SESSION}/wallpaper.py ${SESSION}/mark.svg '${colours.ground}' '${colours.panel}' \\
  '${colours.accent}' ${String(DESKTOP_PANEL_HEIGHT)} >>${LOG} 2>&1 </dev/null &
if ! pgrep -x tint2 >/dev/null; then
  DISPLAY=:0 setsid tint2 -c ${SESSION}/tint2rc >>${LOG} 2>&1 </dev/null &
  panel=$!
  until DISPLAY=:0 xdotool search --class tint2 >/dev/null 2>&1; do kill -0 "$panel" 2>/dev/null || { tail -n 20 ${LOG} >&2; exit 1; }; sleep 0.02; done
fi`;

/** The start, which brings back any part of the session that died, then the screen's size as X reports it, and `fresh`
 *  when this run started X: a screen nobody has seen. */
export const desktopCheck = (colours: DesktopColours) => `${desktopStart(colours)}
DISPLAY=:0 xdotool getdisplaygeometry
[ -z "\${server-}" ] || echo fresh`;
