const windows = typeof navigator !== "undefined" && /\bWin/i.test(navigator.platform);
const winKeys: [RegExp, string][] = [
  [/⌘ ?⌃/g, "Ctrl"],
  [/⌃ ?⌘/g, "Ctrl"],
  [/⌘/g, "Ctrl"],
  [/⌃/g, "Ctrl"],
  [/⌥/g, "Alt"],
  [/⇧/g, "Shift"],
  [/⌫/g, "Backspace"],
  [/⏎/g, "Enter"],
];
/**
 * A shortcut as this computer types it: Mac symbols on a Mac (and in tests),
 * Ctrl, Alt and Shift on Windows, so "⌘ ⇧ ]" reads "Ctrl Shift ]".
 */
export function keyLabel(keys: string, onWindows = windows): string {
  if (!onWindows) return keys;
  let out = keys;
  for (const [mac, win] of winKeys) out = out.replace(mac, win);
  // Mac writes modifiers run together ("⇧⌘D"); space them out on Windows.
  out = out.replace(/(Ctrl|Alt|Shift)(?=\S)/g, "$1 ").replace(/ {2,}/g, " ");
  // Windows names modifiers in the order Ctrl, Alt, Shift.
  const order = ["Ctrl", "Alt", "Shift"];
  return out.replace(/\b(?:Ctrl|Alt|Shift)(?: (?:Ctrl|Alt|Shift)\b)+/g, (run) =>
    [...new Set(run.split(" "))].sort((a, b) => order.indexOf(a) - order.indexOf(b)).join(" "),
  );
}

/** Shortcuts Ditto implements, grouped the way Claude Desktop lists them. */
/** A shortcut: its name, its keys and, when Ditto handles it itself, an id
 * that Settings → Keyboard shortcuts can turn off. */
export type Shortcut = [name: string, keys: string, id?: string];
export const shortcutGroups = (sendEnter: boolean): [string, Shortcut[]][] => [
  [
    "General",
    [
      ["Show keyboard shortcuts", "⌘ /", "shortcuts"],
      ["New session", "⌘ N", "new"],
      ["Search", "⌘ K", "search"],
      ["Find in conversation", "⌘ F", "find"],
      ["Find next / previous", "⌘ G / ⌘ ⇧ G"],
      ["Quick entry (from any app)", "⌥ Space", "quick-entry"],
      ["Quick write (hold, from any app)", "⌃ ⌥ Space"],
      ["Open project", "⌘ O", "project"],
      ["Toggle sidebar", "⌘ B", "sidebar"],
      ["Settings", "⌘ ,", "settings"],
      ["Zoom in", "⌘ +", "zoom-in"],
      ["Zoom out", "⌘ −", "zoom-out"],
      ["Actual size", "⌘ 0", "zoom-reset"],
    ],
  ],
  [
    "Sessions",
    [
      ["Close session", "⌘ W", "close-session"],
      ["Next session", "⌘ ⇧ ]", "next-session"],
      ["Previous session", "⌘ ⇧ [", "previous-session"],
      ["Switch sessions", "⌃ Tab", "cycle-sessions"],
      ["Open in split view", "⌥ Click session"],
      ["Open in new window", "⌘ Click session"],
      ["Leave split view", "⌘ ⌃ W", "close-split"],
      ["Rename session", "Double-click title or F2"],
      ["Session options", "Right-click session"],
      ["Select several sessions", "⇧ Click session"],
      ["Move between sessions in the sidebar", "↑ ↓"],
      ["Delete session in the sidebar", "Delete or ⌘ ⌫"],
      ["Cycle transcript view", "⌃ O", "transcript-view"],
    ],
  ],
  [
    "Composer",
    [
      ["Send message", sendEnter ? "Enter" : "⌘ Enter"],
      ["New line", sendEnter ? "⇧ Enter" : "Enter"],
      ["Stop response", "Esc", "stop"],
      ["Slash commands", "/"],
      ["Permission mode menu", "⌘ ⇧ M", "permission-menu"],
      ["Model menu", "⌘ ⇧ I", "model-menu"],
      ["Effort menu", "⌘ ⇧ E", "effort-menu"],
      ["Select item in open menu", "1–9"],
    ],
  ],
  [
    "Panes",
    [
      ["Changes", "⌘ ⇧ D", "changes"],
      ["Browser", "⌘ ⇧ B", "browser"],
      ["Files", "⌘ ⇧ F", "files"],
      ["Terminal", "⌘ J or ⌃ `", "terminal"],
      ["Side chat", "⌘ ;", "side-chat"],
      ["Call companion (Mac)", "⌃ ⌘ T", "duo-call"],
      ["Close focused pane", "⌘ \\", "close-pane"],
    ],
  ],
];
