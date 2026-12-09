import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRainHostedApplication, rainOnboardingError } from '../src/utils/rainOnboarding.ts';

test('hosted initiation never sends invented occupation, income, IP or consent', () => {
  const input = { firstName: ' Example ', lastName: ' Person ', email: ' PERSON@EXAMPLE.COM ', occupation: 'SELF_EMPLOYED', annualSalary: '60000' };
  const result = buildRainHostedApplication(input);
  assert.equal(result.path, '/issuing/applications/user/initiate');
  assert.deepEqual(result.payload, { firstName: 'Example', lastName: 'Person', email: 'person@example.com' });
});
test('preserves actual identity and uses only an explicitly supplied wallet', () => {
  const result = buildRainHostedApplication({ firstName: 'Example', lastName: 'Person', email: 'person@example.com', walletAddress: ' 0x123 ' });
  assert.equal(result.payload.lastName, 'Person');
  assert.equal(result.payload.walletAddress, '0x123');
});
test('missing names and invalid email do not create an application', () => {
  for (const input of [{ firstName: '', lastName: 'Person', email: 'person@example.com' },
    { firstName: 'Example', lastName: '', email: 'person@example.com' },
    { firstName: 'Example', lastName: 'Person', email: 'invalid' }]) assert.throws(() => buildRainHostedApplication(input));
});
test('the observed Rain occupation rejection is explained instead of generic HTTP 400', () => {
  const raw = JSON.stringify({ statusCode: 400, code: 'FST_ERR_VALIDATION', error: 'Bad Request', message: "body/occupation must be equal to one of the allowed values, body must have required property 'key', body must match exactly one schema in oneOf" });
  assert.match(rainOnboardingError(400, raw), /ocupação profissional/);
  assert.doesNotMatch(rainOnboardingError(400, raw), /oneOf|property 'key'/);
});
test('upstream response values and unexpected content are not exposed to the applicant', () => {
  assert.doesNotMatch(rainOnboardingError(400, 'body/nationalId invalid value SECRET_DOCUMENT'), /SECRET_DOCUMENT/);
  assert.doesNotMatch(rainOnboardingError(400, '<html>SECRET_TOKEN</html>'), /SECRET_TOKEN/);
});
test('limit, duplicate and temporary outage have distinct recovery messages', () => {
  assert.match(rainOnboardingError(400, 'Tenant is in production testing mode, and has exceeded limit on approved users'), /limite/);
  assert.match(rainOnboardingError(409, ''), /recuperar/);
  assert.match(rainOnboardingError(503, ''), /temporariamente/);
});
