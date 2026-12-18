import { isAllowedEmail } from '../src/lib/domainValidator.js';

describe('staff domain', () => {
  test('accepts an exact domain and normalizes case and outer whitespace', () => {
    expect(isAllowedEmail('  Example@HBPLUS.FIT  ')).toBe(true);
    expect(isAllowedEmail('a@other.example', 'other.example')).toBe(true);
  });

  test.each([
    'hbplus.fit@gmail.com', 'user@fakehbplus.fit', 'user@sub.hbplus.fit',
    'user@hbplus.fit.evil.com', '  ', null, undefined, 'user@else@hbplus.fit',
    '@hbplus.fit', 'user @hbplus.fit', 'user@ hbplus.fit', 'user@hbplus.fit.', 123,
  ])('rejects %p', email => {
    expect(isAllowedEmail(email)).toBe(false);
  });
});
