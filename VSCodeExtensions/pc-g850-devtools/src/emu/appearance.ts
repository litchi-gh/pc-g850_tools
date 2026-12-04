// The look of the machine in the emulator panel, decided as the PC-G850 emulator decides it
// (Emulator/src/ui/HardwareSettings.cs LookFor, Emulator/src/shared/Core.cs SuggestedAppearance):
// the look chosen for the ROM's kind of glass, else the one the ROM names, else the default of its kind.
// パネルの本体の外観。エミュレータと同じ決め方：設定で選んだもの（ROM の液晶の作りで選べるもの）、
// なければ ROM から分かるもの、なければその液晶の作りの既定。

/** The looks by the glass the ROM drives (HardwareSettings.AppearancesOf). */
export const APPEARANCES = {
  /** Six lines of dots: the PC-G850 series. */
  g850: ["PC-G850", "PC-G850S", "PC-G850V", "PC-G850VS"],
  /** Characters in cells with gaps: the E200 series and the G813's case. */
  gapped: ["PC-E200", "PC-E220", "PC-G801", "PC-G802", "PC-G811", "PC-G803", "PC-G805", "PC-G813", "PC-G820", "PC-G830"],
  /** Dots with no gaps: the PC-G815. */
  g815: ["PC-G815"]
} as const;

/** Every look, for the setting pcG850.appearance (after "auto"). */
export const ALL_APPEARANCES: readonly string[] = [...APPEARANCES.g850, ...APPEARANCES.gapped, ...APPEARANCES.g815];

/** The looks a ROM of g850dbg's family can take. */
export function appearancesOf(family: string | undefined): readonly string[] {
  if (family === "G815") return APPEARANCES.g815;
  if (family === "G813" || family === "G802" || family === "E200/E220") return APPEARANCES.gapped;
  return APPEARANCES.g850;
}

/** What the ROM says of itself (Core.SuggestedAppearance; g850dbg's family already tells the G813, G815 and G802 apart). */
export function suggestedAppearance(family: string | undefined): string | undefined {
  switch (family) {
    case "G813": return "PC-G813";
    case "G815": return "PC-G815";
    case "G802": return "PC-G802";
    // A ROM of the E200 series that names the PC-E220, or none: the emulator's default of the kind is the PC-E220 either way.
    case "E200/E220": return "PC-E220";
    default: return undefined;
  }
}

/** The default look of the kind (HardwareSettings: Appearance PC-G850V, AppearanceE200 PC-E220). */
function defaultOf(family: string | undefined): string {
  return family === "G815" ? "PC-G815" : appearancesOf(family) === APPEARANCES.gapped ? "PC-E220" : "PC-G850V";
}

/**
 * The look for a machine of g850dbg's family and the setting pcG850.appearance:
 * the setting when the ROM's kind of glass can take it, else what the ROM names, else the kind's default.
 */
export function appearanceFor(family: string | undefined, setting: string | undefined): string {
  const choices = appearancesOf(family);
  if (setting && setting !== "auto" && choices.includes(setting)) return setting;
  const suggested = suggestedAppearance(family);
  return suggested && choices.includes(suggested) ? suggested : defaultOf(family);
}
