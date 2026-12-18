import { ATTEMPT_WINDOW, COOLDOWN, recordRejection, retryAfter } from '../src/lib/rateLimitLogic.js';

test('five rejections within the window start a 30 second cooldown', () => {
  const first = 1000;
  let counter = null;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    counter = recordRejection(counter, first + attempt);
    expect(retryAfter(counter, first + attempt)).toBe(0);
  }
  counter = recordRejection(counter, first + 4);
  expect(retryAfter(counter, first + 4)).toBe(30);
  expect(recordRejection(counter, first + 5)).toEqual(counter);
  expect(retryAfter(counter, first + 4 + COOLDOWN - 1)).toBe(1);
  expect(retryAfter(counter, first + 4 + COOLDOWN)).toBe(0);
  expect(recordRejection(counter, first + 4 + COOLDOWN).count).toBe(1);
});

test('a rejection at the window boundary starts a new count', () => {
  const first = recordRejection(undefined, 0);
  expect(recordRejection(first, ATTEMPT_WINDOW - 1).count).toBe(2);
  expect(recordRejection(first, ATTEMPT_WINDOW).count).toBe(1);
  expect(retryAfter(undefined, 0)).toBe(0);
});
