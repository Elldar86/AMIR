// The session supplies the level of the last displayed hint for this task.
export function nextHint(task, diagnosis, lastLevel = 0) {
  if (diagnosis === 'correct') return null;
  for (let level = lastLevel + 1; level <= 4; level++) {
    const matching = task.hintSteps.find((hint) => hint.level === level && hint.when === diagnosis);
    const fallback = task.hintSteps.find((hint) => hint.level === level && hint.when === 'default');
    if (matching || fallback) return matching ?? fallback;
  }
  return null;
}
