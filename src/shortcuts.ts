/** Shortcuts Ditto implements, grouped the way Claude Desktop lists them. */
export const shortcutGroups = (sendEnter: boolean): [string, [string, string][]][] => [
  [
    "General",
    [
      ["Show keyboard shortcuts", "⌘ /"],
      ["New session", "⌘ N"],
      ["Search", "⌘ K"],
      ["Find in conversation", "⌘ F"],
      ["Quick entry (from any app)", "⌥ Space"],
      ["Open project", "⌘ O"],
      ["Toggle sidebar", "⌘ B"],
      ["Settings", "⌘ ,"],
      ["Zoom in", "⌘ +"],
      ["Zoom out", "⌘ −"],
      ["Actual size", "⌘ 0"],
    ],
  ],
  [
    "Sessions",
    [
      ["Close session", "⌘ W"],
      ["Next session", "⌘ ⇧ ]"],
      ["Previous session", "⌘ ⇧ ["],
      ["Switch sessions", "⌃ Tab"],
      ["Open in split view", "⌥ Click session"],
      ["Open in new window", "⌘ Click session"],
      ["Leave split view", "⌘ ⌃ W"],
      ["Rename session", "Double-click title"],
      ["Session options", "Right-click session"],
      ["Cycle transcript view", "⌃ O"],
    ],
  ],
  [
    "Composer",
    [
      ["Send message", sendEnter ? "Enter" : "⌘ Enter"],
      ["New line", sendEnter ? "⇧ Enter" : "Enter"],
      ["Stop response", "Esc"],
      ["Slash commands", "/"],
      ["Permission mode menu", "⌘ ⇧ M"],
      ["Model menu", "⌘ ⇧ I"],
      ["Effort menu", "⌘ ⇧ E"],
      ["Select item in open menu", "1–9"],
    ],
  ],
  [
    "Panes",
    [
      ["Changes", "⌘ ⇧ D"],
      ["Browser", "⌘ ⇧ B"],
      ["Terminal", "⌃ `"],
      ["Close focused pane", "⌘ \\"],
    ],
  ],
];
