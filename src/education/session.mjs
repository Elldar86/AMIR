import { nextHint } from './hints.mjs';
import { evaluateAnswer } from './task-types.mjs';

export function createTaskSession(task) {
  let lastLevel = 0;
  let diagnosis = 'default';
  let completed = false;

  return {
    submit(answer) {
      if (completed) return { correct: true, code: 'correct' };
      const result = evaluateAnswer(task, answer);
      diagnosis = result.code;
      completed = result.correct;
      return result;
    },
    requestHint() {
      const hint = nextHint(task, diagnosis, lastLevel);
      if (hint) lastLevel = hint.level;
      return hint;
    },
  };
}
