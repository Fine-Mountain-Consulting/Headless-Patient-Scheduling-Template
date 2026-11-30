/**
 * The Patient Scheduling template's patterns, on a small synthetic app:
 * two-step ("parent source") views, Knack action links, calendar date
 * ranges, a booking form on the doctor's page, and an admin role named by
 * the template manifest.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, derivePolicy, Policy, toDto, toKnackValue, type AppSnapshot, type Caller } from '../dist/index.js';

const f = (key: number, name: string, type: string, extra: Record<string, unknown> = {}) => ({ key: `field_${key}`, name, type, ...extra });
const conn = (key: number, name: string, object: string) => f(key, name, 'connection', { relationship: { object, has: 'one' } });

const snapshot = {
  id: 'b'.repeat(24),
  name: 'Scheduling fixture',
  slug: 'sched',
  accountSlug: 'acme',
  settings: { timezone: 'Eastern Time (US & Canada)' },
  takenAt: '2026-01-01T00:00:00Z',
  template: { template: 'patient-scheduling', roles: { patient: 'Patient', doctor: 'Doctor', admin: 'Admin' }, entities: {} },
  objects: [
    { key: 'object_1', name: 'Accounts', user: true, profile_key: 'all_users', identifier: 'field_1', fields: [f(1, 'Name', 'name'), f(2, 'Email', 'email')] },
    { key: 'object_2', name: 'Patient', user: true, profile_key: 'profile_2', identifier: 'field_3', fields: [f(3, 'Name', 'name'), f(4, 'Email', 'email')] },
    { key: 'object_3', name: 'Doctor', user: true, profile_key: 'profile_3', identifier: 'field_5', fields: [f(5, 'Name', 'name'), f(6, 'Email', 'email')] },
    { key: 'object_4', name: 'Appointment', identifier: 'field_7', fields: [
      f(7, 'Date/Time', 'date_time', { format: { calendar: true, time_format: 'HH:MM am' } }),
      conn(8, 'Doctor', 'object_3'), conn(9, 'Patient', 'object_2'), f(10, 'Notes', 'paragraph_text') ] },
    { key: 'object_5', name: 'Prescription', identifier: 'field_11', fields: [
      f(11, 'Medication Given', 'short_text'), conn(12, 'Appointment', 'object_4'), conn(13, 'Doctor', 'object_3'),
      conn(14, 'Patient', 'object_2'), f(15, 'Quantity', 'number'), f(16, 'Date', 'date_time', { format: { time_format: 'Ignore Time' } }) ] },
    { key: 'object_6', name: 'Prescription Refill Request', identifier: 'field_17', fields: [
      conn(17, 'Prescription', 'object_5'), f(18, 'Yes/No', 'boolean'), f(19, 'Date', 'date_time', { format: { time_format: 'Ignore Time' } }) ] },
    { key: 'object_7', name: 'Admin', user: true, profile_key: 'profile_7', identifier: 'field_20', fields: [f(20, 'Name', 'name'), f(21, 'Email', 'email')] },
  ],
  scenes: [
    { key: 'scene_1', slug: 'patient-login', name: 'Patient login', views: [{ key: 'view_1', type: 'login', limit_profile_access: true, allowed_profiles: ['profile_2'] }] },
    { key: 'scene_2', slug: 'doctors', name: 'Doctors', parent: 'patient-login', views: [
      { key: 'view_2', type: 'list', source: { object: 'object_3' }, columns: [{ groups: [{ columns: [[{ type: 'field', key: 'field_5' }]] }] }] } ] },
    { key: 'scene_3', slug: 'book', name: 'Book', parent: 'doctors', object: 'object_3', views: [
      { key: 'view_3', type: 'form', action: 'insert', source: { object: 'object_4', connection_key: 'field_8', relationship_type: 'foreign' },
        groups: [{ columns: [{ inputs: [{ field: { key: 'field_7' } }, { field: { key: 'field_10' } }] }] }],
        rules: { records: [{ action: 'record', criteria: [], connection: 'object_3.field_8', values: [{ type: 'user', field: 'field_9' }] }] } } ] },
    { key: 'scene_4', slug: 'my-prescriptions', name: 'My prescriptions', parent: 'patient-login', views: [
      { key: 'view_4', type: 'table',
        source: { object: 'object_5', connection_key: 'field_12', relationship_type: 'foreign', authenticated_user: true, parent_source: { object: 'object_2', connection: 'field_9' } },
        columns: [{ field: { key: 'field_11' } },
          { type: 'action_link', link_text: 'action', action_rules: [{ key: '5', criteria: [], link_text: 'Request', record_rules: [
            { action: 'insert', connection: 'object_6.field_17', values: [{ type: 'value', field: 'field_18', value: '' }, { type: 'current_date', field: 'field_19' }] } ] }] }] } ] },
    { key: 'scene_5', slug: 'doctor-login', name: 'Doctor login', views: [{ key: 'view_5', type: 'login', limit_profile_access: true, allowed_profiles: ['profile_3'] }] },
    { key: 'scene_6', slug: 'refills', name: 'Refills', parent: 'doctor-login', views: [
      { key: 'view_6', type: 'table',
        source: { object: 'object_6', connection_key: 'field_17', relationship_type: 'foreign', authenticated_user: true, parent_source: { object: 'object_3', connection: 'field_13' } },
        columns: [{ field: { key: 'field_17' } }, { field: { key: 'field_18' } },
          { type: 'action_link', link_text: 'action', action_rules: [{ key: '1', link_text: 'Approve request',
            criteria: [{ field: 'field_18', value: true, operator: 'is not' }],
            record_rules: [
              { action: 'record', values: [{ type: 'value', field: 'field_18', value: true }] },
              { action: 'insert', connection: 'object_5.field_17', values: [
                { type: 'connection', field: 'field_12', connection_field: 'field_17-field_12' },
                { type: 'user', field: 'field_13' },
                { type: 'connection', field: 'field_11', connection_field: 'field_17-field_11' },
                { type: 'current_date', field: 'field_16' } ] },
              { action: 'email', email: {} } ] }] }] } ] },
  ],
};

const snap = snapshot as unknown as AppSnapshot;
const model = buildModel(snap);
const derived = derivePolicy(snap, model);
const policy = new Policy(model, derived);

const id = (n: number) => n.toString(16).padStart(24, '0');
const patient: Caller = { accountId: id(1), email: 'p@x', name: 'P', profiles: ['all_users', 'profile_2'], records: { object_1: id(1), object_2: id(11) } };
const doctor: Caller = { accountId: id(2), email: 'd@x', name: 'D', profiles: ['all_users', 'profile_3'], records: { object_1: id(2), object_3: id(21) } };
const admin: Caller = { accountId: id(3), email: 'a@x', name: 'A', profiles: ['all_users', 'profile_7'], records: { object_1: id(3), object_7: id(31) } };

// Appointment 41 is patient 11's with doctor 21; 42 is someone else's.
// Prescription 51 is on appointment 41 by doctor 21; 52 on appointment 42 by doctor 99.
const records: Record<string, Record<string, Record<string, unknown>>> = {
  object_4: {
    [id(41)]: { id: id(41), field_8_raw: [{ id: id(21) }], field_9_raw: [{ id: id(11) }] },
    [id(42)]: { id: id(42), field_8_raw: [{ id: id(99) }], field_9_raw: [{ id: id(12) }] },
  },
  object_5: {
    [id(51)]: { id: id(51), field_12_raw: [{ id: id(41) }], field_13_raw: [{ id: id(21) }] },
    [id(52)]: { id: id(52), field_12_raw: [{ id: id(42) }], field_13_raw: [{ id: id(99) }] },
  },
};
const matchesRule = (rec: Record<string, unknown>, rule: { field: string; value: unknown }) =>
  ((rec[`${rule.field}_raw`] as Array<{ id: string }> | undefined) ?? []).some((c) => c.id === rule.value);
const knack = {
  get: async (o: string, i: string) => (records[o]?.[i] as never) ?? null,
  listAll: async (o: string, opts: { filters?: { rules: Array<{ field: string; value: unknown }> } }) => ({
    records: Object.values(records[o] ?? {}).filter((r) => (opts.filters?.rules ?? []).every((rule) => matchesRule(r, rule))),
    truncated: false,
  }),
} as never;

const prescriptions = model.byObject.get('object_5')!;
const refills = model.byObject.get('object_6')!;
const appts = model.byObject.get('object_4')!;

test('the admin role comes from the template manifest', () => {
  assert.equal(policy.isAdmin(admin), true);
  assert.equal(policy.can(admin, 'object_6', 'delete'), true);
  assert.equal(policy.isAdmin(doctor), false);
});

test('a parent-source view becomes a two-step grant', () => {
  assert.deepEqual(policy.resolve(patient, 'object_5', 'read').grants, [
    [{ type: 'via', field: 'field_12', viaObject: 'object_4', viaField: 'field_9', userObject: 'object_2' }],
  ]);
});

test('two-step single-record checks follow the chain', async () => {
  assert.equal(await policy.canRead(patient, prescriptions, id(51), knack), true);
  assert.equal(await policy.canRead(patient, prescriptions, id(52), knack), false);
});

test('two-step lists filter on the caller’s in-between records', async () => {
  const scope = await policy.listScope(patient, prescriptions, null, knack);
  assert.deepEqual(scope, { kind: 'filter', match: 'and', rules: [{ field: 'field_12', operator: 'is', value: id(41) }] });
  const doctorScope = await policy.listScope(doctor, refills, null, knack);
  assert.deepEqual(doctorScope, { kind: 'filter', match: 'and', rules: [{ field: 'field_17', operator: 'is', value: id(51) }] });
});

test('a two-step list with no in-between records is empty, not an error', async () => {
  const lonely: Caller = { ...patient, records: { object_1: id(5), object_2: id(77) } };
  const scope = await policy.listScope(lonely, prescriptions, null, knack);
  assert.equal(scope.kind, 'filter');
  assert.equal(scope.kind === 'filter' && scope.rules[0]!.value, '000000000000000000000000');
});

test('action links are mirrored with their conditions, updates and inserts', () => {
  const [approve] = policy.actionsFor(doctor, 'object_6');
  assert.equal(approve!.label, 'Approve request');
  assert.deepEqual(approve!.criteria, [{ type: 'match', field: 'field_18', operator: 'is not', value: true }]);
  assert.deepEqual(approve!.update, [{ type: 'value', field: 'field_18', value: true }]);
  assert.equal(approve!.inserts[0]!.object, 'object_5');
  assert.equal(approve!.inserts[0]!.link, undefined, 'field_17 is on the row, not the new prescription');
  assert.deepEqual(approve!.inserts[0]!.rules.map((r) => r.type), ['copy', 'user', 'copy', 'now']);
  assert.ok(derived.warnings.some((w) => w.includes('sends an email')));

  const [request] = policy.actionsFor(patient, 'object_5');
  assert.equal(request!.label, 'Request');
  assert.equal(request!.inserts[0]!.link, 'field_17', 'the new refill request points back at the prescription');
  assert.equal(policy.actionsFor(patient, 'object_6').length, 0);
});

test('an action runs only on rows its table shows, matching its condition', async () => {
  const [approve] = policy.actionsFor(doctor, 'object_6');
  const mine = { id: id(61), field_17_raw: [{ id: id(51) }], field_18_raw: false };
  const theirs = { id: id(62), field_17_raw: [{ id: id(52) }], field_18_raw: false };
  const done = { id: id(63), field_17_raw: [{ id: id(51) }], field_18_raw: true };
  assert.equal(await policy.canRunAction(doctor, refills, mine as never, approve!, knack), true);
  assert.equal(await policy.canRunAction(doctor, refills, theirs as never, approve!, knack), false);
  assert.equal(await policy.canRunAction(doctor, refills, done as never, approve!, knack), false);
});

test('a booking form on the doctor’s page needs the doctor as parent and sets the patient', () => {
  const [grant] = policy.resolve(patient, 'object_4', 'create').grants;
  assert.deepEqual(grant, [{ type: 'parent', field: 'field_8', parentObject: 'object_3' }]);
  assert.deepEqual(policy.rulesFor(patient, appts, 'create', grant!), [{ type: 'user', field: 'field_9', userObject: 'object_2' }]);
});

test('calendar date fields read and write a start and an end', () => {
  const date = appts.byKey.get('field_7')!;
  assert.equal(date.range, true);
  assert.deepEqual(toKnackValue(date, '2026-03-02T09:00/2026-03-02T09:30'), {
    date: '03/02/2026', hours: '9', minutes: '00', am_pm: 'AM',
    to: { date: '03/02/2026', hours: '9', minutes: '30', am_pm: 'AM' },
  });
  const dto = toDto(
    { id: id(41), field_7_raw: { iso_timestamp: '2026-03-02T14:00:00.000Z', to: { iso_timestamp: '2026-03-02T14:30:00.000Z' } } } as never,
    appts,
    new Set(['field_7']),
  );
  assert.equal(dto.dateTime, '2026-03-02T14:00:00.000Z');
  assert.deepEqual(dto._ends, { dateTime: '2026-03-02T14:30:00.000Z' });
});
