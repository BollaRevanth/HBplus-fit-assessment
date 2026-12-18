import { DOMAIN_ERROR } from './domainValidator';

export const messages = {
  domain_restricted: DOMAIN_ERROR,
  cancelled: 'Sign-in was cancelled. You can try again when you’re ready.',
  network: 'Unable to reach the sign-in service. Please try again.',
  expired: 'Your session has expired. Please sign in again.',
  invalid_callback: 'This sign-in request expired or was interrupted. Please start again.',
  rate_limited: 'Too many sign-in attempts. Please wait before trying again.',
  native_build: 'Open the HB+ development build to sign in.',
};
