/** The only instruction levels that may reach the assistant's instructions. */
export const INSTRUCTION_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type InstructionLevel = (typeof INSTRUCTION_LEVELS)[number];

function asLevel(value: unknown): InstructionLevel | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return (INSTRUCTION_LEVELS as readonly string[]).includes(normalized)
    ? (normalized as InstructionLevel)
    : null;
}

/** Picks the requested level, then the saved one; anything unrecognised becomes "intermediate". */
export function resolveInstructionLevel(requested: unknown, saved: unknown): InstructionLevel {
  return asLevel(requested) ?? asLevel(saved) ?? "intermediate";
}
