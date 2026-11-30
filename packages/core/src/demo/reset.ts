/**
 * Demo reset: put a DEMO deployment back to a known state. Synthetic data
 * only; refused unless the caller has checked DEMO_MODE and the host.
 *
 * Testers click everything: they cancel the visits, approve the refills,
 * change the demo passwords. A reset:
 *
 *  1. finds (or creates) each demo login in its role table and restores its
 *     name, password and active status;
 *  2. deletes every record that belongs to the demo patient or demo doctor,
 *     plus the extra synthetic patients (other @example.com patients);
 *  3. restores the demo profiles and seeds fresh records dated from today,
 *     so "today" and "upcoming" always mean something.
 *
 * It touches nothing else: other doctors, patients and the template's own
 * sample records stay as they are. Run by scripts/seed-demo.mjs and, on
 * Firebase, nightly by the demo reset function.
 */
import type { DemoLogin } from '../config.js';
import type { KnackClient } from '../knack/client.js';
import type { AppSnapshot } from '../knack/loader.js';
import { connectionIds, type KnackRecord } from '../knack/values.js';
import { ianaZone } from '../model/model.js';
import { addDaysYmd, weekdayOf, zoned } from '../booking/slots.js';

export interface ResetResult {
  deleted: number;
  created: number;
  logins: string[];
}

/** The extra synthetic patients the seed creates (their accounts are removed on reset). */
const EXTRA_PATIENTS = [
  ['Avery', 'Demo', 'Type 2 diabetes, diet controlled.'],
  ['Riley', 'Sample', 'Asthma, mild intermittent.'],
] as const;
const SEEDED_EXTRA_EMAILS = new Set(EXTRA_PATIENTS.map(([first, last]) => `${first}.${last}@example.com`.toLowerCase()));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Writes are paced to stay well under Knack's ~10 requests/second per app. */
const PACE_MS = 140;

export const resetDemo = async (opts: {
  knack: KnackClient;
  snapshot: AppSnapshot;
  logins: DemoLogin[];
  /** false: only delete the demo records (and leave the logins). */
  seed?: boolean;
  log?: (line: string) => void;
}): Promise<ResetResult> => {
  const { knack, snapshot, logins } = opts;
  const log = opts.log ?? (() => {});
  const seed = opts.seed ?? true;
  if (!logins.length) throw new Error('No demo logins (DEMO_LOGINS) to reset.');

  const obj = (name: string) => {
    const o = snapshot.objects.find((x) => x.name === name);
    if (!o) throw new Error(`No Knack table "${name}".`);
    const f = (field: string) => {
      const x = o.fields.find((y) => y.name === field);
      if (!x) throw new Error(`No field "${name}.${field}".`);
      return x.key;
    };
    return { key: o.key, f, has: (field: string) => o.fields.some((y) => y.name === field) };
  };
  const roles = snapshot.template?.roles ?? { patient: 'Patient', doctor: 'Doctor', admin: 'Admin' };
  const O = {
    patients: obj(roles.patient ?? 'Patient'),
    doctors: obj(roles.doctor ?? 'Doctor'),
    admins: obj(roles.admin ?? 'Admin'),
    appts: obj('Appointment'),
    skills: obj('Skills'),
    rates: obj('Rates'),
    docs: obj('Documents'),
    timeOff: obj('Time Off Request'),
    daysOff: obj('Days Off'),
    rx: obj('Prescription'),
    refills: obj('Prescription Refill Request'),
  };
  type O = ReturnType<typeof obj>;

  let created = 0;
  let deleted = 0;
  const create = async (o: O, values: Record<string, unknown>): Promise<string> => {
    await sleep(PACE_MS);
    const r = await knack.create(o.key, values);
    created += 1;
    return r.id;
  };
  const update = async (o: O, id: string, values: Record<string, unknown>) => {
    await sleep(PACE_MS);
    await knack.update(o.key, id, values);
  };
  const where = async (o: O, field: string, value: string): Promise<KnackRecord[]> =>
    (await knack.listAll(o.key, { filters: { match: 'and', rules: [{ field: o.f(field), operator: 'is', value }] } }, 2000)).records;

  // ── 1. Logins ───────────────────────────────────────────────────────────
  const roleTables: Array<[O, string]> = [
    [O.patients, 'patient'],
    [O.doctors, 'doctor'],
    [O.admins, 'admin'],
  ];
  const ids: Record<string, string> = {};
  const loginEmails = new Set(logins.map((l) => l.email.toLowerCase()));
  for (const login of logins) {
    const email = login.email.toLowerCase();
    // The role is the table that already holds this email, else the one the label names.
    let table: [O, string] | undefined;
    let existing: KnackRecord | undefined;
    for (const t of roleTables) {
      [existing] = await where(t[0], 'Email', email);
      if (existing) {
        table = t;
        break;
      }
    }
    table ??= roleTables.find(([, role]) => login.label.toLowerCase().includes(role));
    if (!table) {
      log(`  skip ${email}: no role table matches "${login.label}"`);
      continue;
    }
    const [o, role] = table;
    const values = {
      [o.f('Name')]: { first: 'Demo', last: login.label.replace(/^demo\s+/i, '') || role },
      [o.f('Email')]: email,
      [o.f('Password')]: login.password,
      [o.f('User Status')]: 'active',
    };
    if (existing) await update(o, existing.id, values);
    ids[role] = existing ? existing.id : await create(o, values);
    log(`  ${existing ? 'reset  ' : 'created'} ${login.label} login`);
  }
  const P = ids.patient;
  const D = ids.doctor;
  if (!P || !D) throw new Error('The demo logins need a Patient and a Doctor.');

  // ── 2. Delete what belongs to the demo ──────────────────────────────────
  const emailOf = (r: KnackRecord) => {
    const raw = r[`${O.patients.f('Email')}_raw`] as { email?: string } | string | undefined;
    return (typeof raw === 'object' ? (raw?.email ?? '') : String(raw ?? '')).toLowerCase();
  };
  const allPatients = (await knack.listAll(O.patients.key, {}, 5000)).records;
  const extras = allPatients.filter((r) => emailOf(r).endsWith('@example.com') && !loginEmails.has(emailOf(r))).map((r) => r.id);

  const byId = new Map<string, { o: O; id: string }>();
  const mark = (o: O, records: KnackRecord[]) => records.forEach((r) => byId.set(`${o.key}:${r.id}`, { o, id: r.id }));
  for (const who of [P, ...extras]) mark(O.appts, await where(O.appts, 'Patient', who));
  mark(O.appts, await where(O.appts, 'Doctor', D));
  mark(O.rx, await where(O.rx, 'Patient', P));
  mark(O.rx, await where(O.rx, 'Doctor', D));
  const rxIds = new Set([...byId.values()].filter((x) => x.o === O.rx).map((x) => x.id));
  const allRefills = (await knack.listAll(O.refills.key, {}, 5000)).records;
  mark(O.refills, allRefills.filter((r) => connectionIds(r, O.refills.f('Prescription')).some((id) => rxIds.has(id))));
  mark(O.docs, await where(O.docs, 'Patient', P));
  mark(O.docs, await where(O.docs, 'Prescribing Doctor', D));
  mark(O.rates, await where(O.rates, 'Doctor', D));
  mark(O.timeOff, await where(O.timeOff, 'Doctor', D));
  mark(O.daysOff, await where(O.daysOff, 'Doctor', D));
  // Children before parents.
  const order = [O.refills, O.rx, O.docs, O.appts, O.rates, O.timeOff, O.daysOff];
  for (const o of order) {
    for (const { o: oo, id } of byId.values()) {
      if (oo !== o) continue;
      await sleep(PACE_MS);
      await knack.delete(o.key, id).catch(() => undefined);
      deleted += 1;
    }
  }
  for (const id of extras) {
    await sleep(PACE_MS);
    await knack.delete(O.patients.key, id).catch(() => undefined);
    deleted += 1;
  }
  // Deleting a role record leaves its Knack account behind, and account emails
  // are unique: remove the extra patients' accounts too (never a demo login's).
  const accounts = snapshot.objects.find((o) => o.profile_key === 'all_users');
  const accountEmail = accounts?.fields.find((f) => f.type === 'email')?.key;
  if (accounts && accountEmail) {
    const { records } = await knack.listAll(accounts.key, { filters: { match: 'and', rules: [{ field: accountEmail, operator: 'contains', value: '@example.com' }] } }, 500);
    for (const r of records) {
      const raw = r[`${accountEmail}_raw`] as { email?: string } | string | undefined;
      const em = (typeof raw === 'object' ? (raw?.email ?? '') : String(raw ?? '')).toLowerCase();
      if (!em.endsWith('@example.com') || loginEmails.has(em) || !SEEDED_EXTRA_EMAILS.has(em)) continue;
      await sleep(PACE_MS);
      await knack.delete(accounts.key, r.id).catch(() => undefined);
      deleted += 1;
    }
  }
  log(`  deleted ${deleted} demo records`);
  if (!seed) return { deleted, created, logins: Object.keys(ids) };

  // ── 3. Profiles and fresh records, dated from today ─────────────────────
  const tz = ianaZone(snapshot.settings.timezone) ?? 'America/New_York';
  const today = zoned(Date.now(), tz).ymd;
  const day = (offset: number) => addDaysYmd(today, offset);
  /** Nearest weekday, moving away from today, so visits fall in office hours. */
  const workday = (offset: number) => {
    let o = offset;
    while ([0, 6].includes(weekdayOf(day(o)))) o += offset < 0 ? -1 : 1;
    return o;
  };
  const us = (ymd: string) => `${ymd.slice(5, 7)}/${ymd.slice(8, 10)}/${ymd.slice(0, 4)}`;
  const at = (offset: number, h: number, m = 0) => ({
    date: us(day(offset)),
    hours: String(h % 12 === 0 ? 12 : h % 12),
    minutes: String(m).padStart(2, '0'),
    am_pm: h < 12 ? 'AM' : 'PM',
  });
  const span = (offset: number, h: number, m: number, minutes: number) => {
    const end = h * 60 + m + minutes;
    return { ...at(offset, h, m), to: at(offset, Math.floor(end / 60), end % 60) };
  };
  const dateOnly = (offset: number) => ({ date: us(day(offset)) });

  const pf = O.patients.f;
  await update(O.patients, P, {
    [pf('Phone')]: '(555) 010-2030',
    [pf('Birthdate')]: { date: '04/12/1986' },
    [pf('Health Conditions')]: 'Seasonal allergies. Mild hypertension (monitoring).',
    [pf('Treatment and Medicines')]: 'Loratadine 10 mg as needed. Home blood pressure log.',
    [pf('Allergies')]: 'Penicillin (rash).',
  });
  const skills = (await knack.listAll(O.skills.key, {}, 500)).records;
  const skill = (name: string) => skills.find((s) => s[O.skills.f('Skills Name')] === name)?.id;
  const df = O.doctors.f;
  await update(O.doctors, D, {
    [df('Specialty')]: 'Family medicine',
    [df('Phone')]: '(555) 010-4000',
    [df('Address')]: { street: '200 Demo Clinic Road', city: 'Springfield', state: 'VT', zip: '05156' },
    [df('Description')]: 'Demo family physician (synthetic profile). Preventive care, chronic disease management and same-week visits.',
    [df('Skills')]: ['Clinical Examination', 'Chronic Disease Management', 'Vaccination', 'Prescription Management'].map(skill).filter(Boolean),
  });

  const rf = O.rates.f;
  for (const [name, price] of [['Standard visit (30 min)', 90], ['New patient visit', 150], ['Telehealth follow-up', 60]] as const) {
    await create(O.rates, { [rf('Rates Name')]: name, [rf('Price')]: price, [rf('Doctor')]: [D] });
  }

  const extra: string[] = [];
  for (const [first, last, cond] of EXTRA_PATIENTS) {
    extra.push(
      await create(O.patients, {
        [pf('Name')]: { first, last },
        [pf('Email')]: `${first}.${last}@example.com`.toLowerCase(),
        [pf('User Status')]: 'inactive',
        [pf('Health Conditions')]: cond,
        [pf('Phone')]: '(555) 010-9999',
      }),
    );
  }

  const af = O.appts.f;
  const other = (await knack.listAll(O.doctors.key, {}, 100)).records.find((d) => d.id !== D)?.id;
  const appt = (who: string, doc: string, offset: number, h: number, m: number, minutes: number, notes: string) =>
    create(O.appts, { [af('Date/Time')]: span(workday(offset), h, m, minutes), [af('Doctor')]: [doc], [af('Patient')]: [who], [af('Notes')]: notes });
  const aPhysical = await appt(P, D, -45, 9, 0, 60, 'Annual physical. Fasting labs.');
  const aAllergy = await appt(P, D, -14, 14, 0, 30, 'Allergies flaring this spring; refill check.');
  if (other) await appt(P, other, -30, 11, 0, 30, 'Second opinion on knee pain.');
  await appt(extra[0]!, D, 0, 10, 0, 30, 'Diabetes check-in.');
  await appt(extra[1]!, D, 0, 15, 30, 30, 'Asthma follow-up.');
  await appt(P, D, 3, 9, 30, 30, 'Blood pressure follow-up.');
  await appt(extra[0]!, D, 3, 11, 0, 30, 'Review A1C results.');
  await appt(P, D, 21, 13, 0, 30, 'Allergy season plan.');

  const xf = O.rx.f;
  const rx = (apptId: string, offset: number, med: string, qty: number, notes: string) =>
    create(O.rx, {
      [xf('Medication Given')]: med,
      [xf('Appointment')]: [apptId],
      [xf('Doctor')]: [D],
      [xf('Patient')]: [P],
      [xf('Date')]: dateOnly(workday(offset)),
      [xf('Quantity')]: qty,
      [xf('Notes')]: notes,
    });
  const rLisinopril = await rx(aPhysical, -45, 'Lisinopril 10 mg', 30, 'One tablet by mouth daily. Recheck BP in 6 weeks.');
  const rLoratadine = await rx(aAllergy, -14, 'Loratadine 10 mg', 30, 'One tablet daily as needed for allergies.');
  await rx(aAllergy, -14, 'Fluticasone nasal spray 50 mcg', 1, 'Two sprays each nostril daily during allergy season.');
  const qf = O.refills.f;
  await create(O.refills, { [qf('Prescription')]: [rLisinopril], [qf('Yes/No')]: false, [qf('Date')]: dateOnly(-1) });
  await create(O.refills, { [qf('Prescription')]: [rLoratadine], [qf('Yes/No')]: true, [qf('Date')]: dateOnly(-7) });

  const of = O.docs.f;
  const doc = async (name: string, filename: string, title: string, lines: string[], offset: number) => {
    await sleep(PACE_MS);
    const asset = await knack.uploadAsset('file', demoPdf(title, lines), filename);
    return create(O.docs, { [of('Name')]: name, [of('File')]: asset.id, [of('Prescribing Doctor')]: [D], [of('Patient')]: [P], [of('Date/Time')]: dateOnly(offset) });
  };
  await doc('Lab results - annual physical', 'demo-lab-results.pdf', 'DEMO LAB RESULTS', ['CBC: within normal limits', 'LDL 128 mg/dL', 'A1C 5.4%'], -43);
  await doc('Allergy action plan', 'demo-allergy-plan.pdf', 'DEMO ALLERGY ACTION PLAN', ['Daily: loratadine 10 mg as needed', 'Nasal spray during pollen season', 'Avoid penicillin'], -14);

  const tf = O.timeOff.f;
  await create(O.timeOff, {
    [tf('Reason')]: 'Medical conference (demo)',
    [tf('Doctor')]: [D],
    [tf('Accepted')]: false,
    [tf('Date/Time')]: { ...at(workday(10), 0, 0), to: at(workday(10) + 1, 23, 59) },
  });
  const yf = O.daysOff.f;
  await create(O.daysOff, { [yf('Days Off Name')]: 'Personal day (demo)', [yf('Doctor')]: [D], [yf('Date/Time')]: { ...at(workday(7), 0, 0), to: at(workday(7), 23, 59) } });

  log(`  created ${created} records`);
  return { deleted, created, logins: Object.keys(ids) };
};

/** A one-page PDF stamped as synthetic. */
const demoPdf = (title: string, lines: string[]): Blob => {
  const text = [title, '', ...lines, '', 'DEMO DOCUMENT - SYNTHETIC DATA - NOT A REAL RECORD'];
  const stream = `BT /F1 14 Tf 72 720 Td 18 TL ${text.map((l) => `(${l.replace(/[()\\]/g, '')}) Tj T*`).join(' ')} ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });
};
