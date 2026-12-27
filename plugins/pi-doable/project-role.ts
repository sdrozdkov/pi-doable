// Pi Roam 1.12 Workspace ticks by minimum rung, not custom thing ticks.
// Pass the current answerOf({ workspace: project, thing: project, callerKey }).
// Also require the action tick on the local hold AND on the project-local thing:
// neither a thing-only grant nor a higher role in a child workspace suffices.
const workspaceTick = {
  viewer: 'present',
  participant: 'request',
  editor: 'move',
  admin: 'share',
} as const

/** People only. Agents have a separate native permission and delegation model. */
export function projectRole(
  member: { ticks: readonly string[] } | null | undefined,
  minimum: keyof typeof workspaceTick,
): boolean {
  return member?.ticks.includes('present') === true && member.ticks.includes(workspaceTick[minimum])
}
