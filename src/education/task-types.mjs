const maxParameter = 1_000_000;
const isPositive = (value) => Number.isSafeInteger(value) && value > 0;

function checkList(answer) {
  if (!Array.isArray(answer)) return 'invalid-input';
  if (answer.length === 0) return 'empty';
  for (const value of answer) {
    if (!isPositive(value)) return 'invalid-input';
  }
  if (new Set(answer).size !== answer.length) return 'duplicates';
  return null;
}

export function countDivisors(number) {
  let count = 0;
  for (let divisor = 1; divisor * divisor <= number; divisor++) {
    if (number % divisor === 0) count += divisor * divisor === number ? 1 : 2;
  }
  return count;
}

function gcd(a, b) {
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

export const taskTypes = new Map([
  ['all-divisors', {
    limits: { number: maxParameter },
    diagnostics: ['not-divisor', 'missing-divisors'],
    evaluate({ number }, answer) {
      const invalid = checkList(answer);
      if (invalid) return invalid;
      if (answer.some((value) => number % value !== 0)) return 'not-divisor';
      return answer.length === countDivisors(number) ? 'correct' : 'missing-divisors';
    },
  }],
  ['positive-multiples', {
    limits: { base: maxParameter, count: 100 },
    diagnostics: ['not-multiple', 'wrong-count'],
    evaluate({ base, count }, answer) {
      const invalid = checkList(answer);
      if (invalid) return invalid;
      if (answer.some((value) => value % base !== 0)) return 'not-multiple';
      return answer.length === count ? 'correct' : 'wrong-count';
    },
  }],
  ['least-common-multiple', {
    limits: { a: maxParameter, b: maxParameter },
    diagnostics: ['not-common-multiple', 'not-least'],
    evaluate({ a, b }, answer) {
      if (answer === null || answer === undefined || answer === '') return 'empty';
      if (!isPositive(answer)) return 'invalid-input';
      if (answer % a !== 0 || answer % b !== 0) return 'not-common-multiple';
      return answer === (a / gcd(a, b)) * b ? 'correct' : 'not-least';
    },
  }],
]);

// The UI supplies normalized numbers or arrays, preserving duplicate entries.
export function evaluateAnswer(task, answer) {
  const code = taskTypes.get(task.type).evaluate(task.params, answer);
  return { correct: code === 'correct', code };
}
