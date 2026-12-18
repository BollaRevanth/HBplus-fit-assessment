import { maskEmail } from '../src/lib/emailMasker.js';

test.each([
  [' Jane@GMAIL.COM ', 'j***@gmail.com'], ['a@hbplus.fit', 'a***@hbplus.fit'],
  ['🚲@hbplus.fit', '🚲***@hbplus.fit'], ['full email', '***'],
  ['name@other@hbplus.fit', '***'], [undefined, '***'], ['x@domain secret', '***'],
])('masks %p', (email, masked) => expect(maskEmail(email)).toBe(masked));
