import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAllInviteCodes,
  buildDefaultUserCode,
  buildLegacyDefaultUserCode,
  isShortAlphanumericCode,
  resolveInviteCodeMatch,
} from '../api/_invites-service.js';

test('buildDefaultUserCode generates uppercase 8-char alphanumeric codes', () => {
  const c1 = buildDefaultUserCode({ id: 'did:privy:user1', username: 'lucas' });
  const c2 = buildDefaultUserCode({ id: 'did:privy:user2', username: 'mauricio' });

  assert.equal(isShortAlphanumericCode(c1), true);
  assert.equal(isShortAlphanumericCode(c2), true);
  assert.match(c1, /^[A-Z0-9]{8}$/);
  assert.match(c2, /^[A-Z0-9]{8}$/);
  assert.notEqual(c1, c2);
  assert.equal(buildLegacyDefaultUserCode({ id: 'did:privy:user1', username: 'lucas' }), 'KORE-LUCAS');
});

test('buildAllInviteCodes produces unique 8-char codes even under forced seed overlap', () => {
  const seedDup = buildDefaultUserCode({ id: 'did:privy:u1' });
  const list = buildAllInviteCodes(
    {
      codes: [
        {
          id: 'inv_1',
          code: seedDup,
          legacyCodes: ['KORE-LUCAS'],
          ownerUserId: 'did:privy:other',
          ownerLabel: 'Existing',
          maxUses: null,
          active: true,
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      redemptions: [],
    },
    [{ id: 'did:privy:u1', username: 'alice' }]
  );

  const generated = list.find((c) => c.ownerUserId === 'did:privy:u1');
  assert.ok(generated);
  assert.match(generated.code, /^[A-Z0-9]{8}$/);
  assert.notEqual(generated.code, seedDup);
});

test('resolveInviteCodeMatch resolves both migrated 8-char code and legacy KORE-* alias', () => {
  const codes = [
    {
      id: 'inv_lucas',
      code: '7K4M9P2X',
      legacyCodes: ['KORE-LUCAS'],
      ownerUserId: 'did:privy:lucas',
      ownerLabel: 'Lucas',
      maxUses: null,
      active: true,
      createdAt: '2026-12-01T00:00:00Z',
    },
  ];

  assert.equal(resolveInviteCodeMatch(codes, '7K4M9P2X')?.id, 'inv_lucas');
  assert.equal(resolveInviteCodeMatch(codes, 'KORE-LUCAS')?.id, 'inv_lucas');
  assert.equal(resolveInviteCodeMatch(codes, 'UNKNOWN'), undefined);
});
