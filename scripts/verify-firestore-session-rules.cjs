// Explicit emulator-only check. Never accepts a remote host or a live project.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const host = process.env.FIRESTORE_RULES_TEST_HOST || '';
assert.match(host, /^127\.0\.0\.1:\d+$/, 'Set FIRESTORE_RULES_TEST_HOST to a local Firestore emulator.');
const project = 'demo-local-audit';
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const uid = 'session-rules-audit-admin';
const authTime = 1700000000;
const record = `admin_revocations/firebase_session_${uid}_${authTime}`;
const order = 'orders/session-rules-audit-order';
const settings = 'settings/session-rules-audit';
const profile = `users/${uid}`;
const ownOrder = 'orders/session-rules-admin-owned';
const customerUid = 'session-rules-profile-owner';
const customerProfile = `users/${customerUid}`;
const accountRecord = `admin_revocations/admin_${uid}`;
const note = 'calendar_notes/session-rules-forged-note';
const preset = 'company_presets/session-rules-forged-preset';
// Server-only collections: customers and administrators reach them through /api/* only.
const serverOnly = ['customer_inbox', 'order_messages', 'finance_email_requests', 'email_sign_in_codes', 'migrations']
  .map(collection => `${collection}/${customerUid}`);
const paths = [record, order, settings, profile, ownOrder, customerProfile, accountRecord, note, preset, ...serverOnly];
let checks = 0;

function token(userId, admin = null, session = authTime, claims = {}) {
  const now = Math.floor(Date.now() / 1000);
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  // Unsigned identities are accepted by the emulator only.
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
    iss: `https://securetoken.google.com/${project}`, aud: project,
    sub: userId, user_id: userId, iat: now, exp: now + 3600,
    auth_time: session, ...(admin === null ? {} : { admin }), ...claims, firebase: { identities: {}, sign_in_provider: 'custom' },
  })}.`;
}

async function request(path, credential, method = 'GET', fields) {
  return fetch(`${base}/${path}`, {
    method, headers: { ...(credential ? { Authorization: `Bearer ${credential}` } : {}), 'Content-Type': 'application/json' },
    ...(fields ? { body: JSON.stringify({ fields }) } : {}), signal: AbortSignal.timeout(10_000),
  });
}
async function expectStatus(path, credential, expected, method, fields) {
  const response = await request(path, credential, method, fields);
  assert.equal(response.status, expected, `${method || 'GET'} ${path}: ${await response.text()}`);
  checks++;
}

async function main() {
  try {
    const loaded = await fetch(`http://${host}/emulator/v1/projects/${project}:securityRules`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: fs.readFileSync(path.resolve(__dirname, '../firestore.rules'), 'utf8') }] } }),
      signal: AbortSignal.timeout(10_000),
    });
    assert.equal(loaded.status, 200, await loaded.text());
    for (const path of paths) await request(path, 'owner', 'DELETE');
    await expectStatus(order, 'owner', 200, 'PATCH', { userId: { stringValue: 'session-rules-owner' } });
    await expectStatus(settings, 'owner', 200, 'PATCH', { value: { stringValue: 'local-fixture' } });
    await expectStatus(profile, 'owner', 200, 'PATCH', { name: { stringValue: 'local-fixture' } });
    await expectStatus(ownOrder, 'owner', 200, 'PATCH', { userId: { stringValue: uid } });
    await expectStatus(order, null, 403);
    await expectStatus(order, token('session-rules-owner'), 200);
    await expectStatus(order, token('session-rules-other'), 403);
    await expectStatus(order, token(uid, true), 200);
    await expectStatus(order, token(uid, true), 403, 'PATCH', { status: { stringValue: 'billed' } });
    await expectStatus(order, token('session-rules-owner'), 403, 'PATCH', { totalAmount: { integerValue: '1' } });
    await expectStatus(settings, token(uid, true), 200, 'PATCH', { value: { stringValue: 'before-logout' } });

    const customer = token(customerUid, null, authTime, { email: 'Customer@Example.invalid', email_verified: true });
    // Audit L8: a profile may only carry the signed-in account's own email.
    await expectStatus(customerProfile, customer, 403, 'PATCH', {
      uid: { stringValue: customerUid }, name: { stringValue: 'Synthetic customer' },
      email: { stringValue: 'victim@example.invalid' },
    });
    await expectStatus(customerProfile, token(customerUid), 403, 'PATCH', {
      uid: { stringValue: customerUid }, name: { stringValue: 'Synthetic customer' },
      email: { stringValue: 'customer@example.invalid' },
    });
    // Audit L7: notes and presets are written only through the API.
    await expectStatus(note, customer, 403, 'PATCH', {
      userId: { stringValue: customerUid }, userName: { stringValue: 'Admin' }, text: { stringValue: 'forged' },
    });
    await expectStatus(preset, customer, 403, 'PATCH', { userId: { stringValue: customerUid } });
    await expectStatus(note, 'owner', 200, 'PATCH', { userId: { stringValue: customerUid }, text: { stringValue: 'server note' } });
    await expectStatus(note, customer, 200);
    await expectStatus(note, customer, 403, 'DELETE');
    const profileFields = {
      uid: { stringValue: customerUid },
      name: { stringValue: 'Synthetic customer' },
      email: { stringValue: 'customer@example.invalid' },
    };
    await expectStatus(customerProfile, customer, 403, 'PATCH', { ...profileFields, role: { stringValue: 'admin' } });
    await expectStatus(customerProfile, customer, 403, 'PATCH', { ...profileFields, uid: { stringValue: uid } });
    await expectStatus(customerProfile, customer, 200, 'PATCH', profileFields);
    await expectStatus(customerProfile, null, 403);
    await expectStatus(customerProfile, token(uid, true), 403);
    await expectStatus(customerProfile, customer, 403, 'DELETE');
    const legacy = { ...profileFields, fcmToken: { stringValue: 'synthetic-device' }, legacyFlag: { booleanValue: true } };
    await expectStatus(customerProfile, 'owner', 200, 'PATCH', legacy);
    await expectStatus(customerProfile, customer, 200, 'PATCH', {
      ...legacy, name: { stringValue: 'Updated customer' }, notifyOrderStatus: { booleanValue: false },
    });
    await expectStatus(customerProfile, customer, 403, 'PATCH', {
      ...legacy, notifyOrderStatus: { stringValue: 'false' },
    });
    await expectStatus(customerProfile, customer, 403, 'PATCH', {
      ...legacy, fcmToken: { stringValue: 'another-device' },
    });
    // billingAddress (PR #119): owner may save up to 1000 chars; longer or cross-user writes are denied.
    await expectStatus(customerProfile, customer, 200, 'PATCH', {
      ...legacy, billingAddress: { stringValue: 'A'.repeat(1000) },
    });
    await expectStatus(customerProfile, customer, 403, 'PATCH', {
      ...legacy, billingAddress: { stringValue: 'A'.repeat(1001) },
    });
    await expectStatus(customerProfile, token('session-rules-other'), 403, 'PATCH', {
      ...legacy, billingAddress: { stringValue: 'Not my profile' },
    });

    // savedLocations: up to 30 saved places, stored as maps (the shape the profile screen writes).
    const savedLocations = count => ({ arrayValue: { values: Array.from({ length: count }, (_, i) => ({
      mapValue: { fields: {
        id: { stringValue: `loc_${i}` }, label: { stringValue: 'Office' },
        address: { stringValue: 'Synthetic address' }, details: { stringValue: 'Level 1' },
        isDefault: { booleanValue: i === 0 },
      } },
    })) } });
    for (const [value, expected] of [
      [savedLocations(0), 200], [savedLocations(1), 200], [savedLocations(30), 200], [savedLocations(31), 403],
      [{ stringValue: 'not a list' }, 403], [{ arrayValue: { values: [{ stringValue: 'not a map' }] } }, 403],
    ]) {
      await expectStatus(customerProfile, customer, expected, 'PATCH', { ...legacy, savedLocations: value });
    }

    for (const path of serverOnly) {
      await expectStatus(path, 'owner', 200, 'PATCH', { userId: { stringValue: customerUid } });
      for (const credential of [null, customer, token(uid, true)]) {
        await expectStatus(path, credential, 403);
        await expectStatus(path, credential, 403, 'PATCH', { userId: { stringValue: customerUid } });
      }
    }

    await expectStatus(record, 'owner', 200, 'PATCH', { uid: { stringValue: uid } });
    await expectStatus(order, token(uid, true), 403);
    await expectStatus(profile, token(uid, true), 403);
    await expectStatus(ownOrder, token(uid, true), 403);
    await expectStatus(order, token(uid, true, authTime + 1), 200);
    await expectStatus(settings, token(uid, true), 403, 'PATCH', { value: { stringValue: 'after-logout' } });
    await expectStatus(settings, token(uid, true, authTime + 1), 200, 'PATCH', { value: { stringValue: 'other-device' } });
    await expectStatus(record, token('session-rules-owner'), 403);
    await expectStatus(order, token('session-rules-owner'), 200);

    // Account-wide revocation (log out all devices, or e-mail removed from ADMIN_EMAILS):
    // every sign-in that started before revokedBefore loses admin access at once; a later
    // sign-in works; the record itself stays unreadable to clients.
    const revokedBefore = (authTime + 100) * 1000;
    await expectStatus(accountRecord, 'owner', 200, 'PATCH', {
      uid: { stringValue: uid }, revokedBefore: { integerValue: String(revokedBefore) },
    });
    await expectStatus(order, token(uid, true, authTime + 1), 403);
    await expectStatus(order, token(uid, true, authTime + 99), 403);
    await expectStatus(order, token(uid, true, authTime + 100), 200);
    await expectStatus(order, token(uid, true, authTime + 200), 200);
    await expectStatus(accountRecord, token(uid, true, authTime + 200), 403);
    await expectStatus(order, token('session-rules-owner'), 200);
    console.log(`PASS: ${checks} emulator assertions; revoked admin reads/writes denied, other sessions and owner access retained.`);
  } finally {
    for (const path of paths) await request(path, 'owner', 'DELETE');
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
