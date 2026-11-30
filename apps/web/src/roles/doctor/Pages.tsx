import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowPathIcon,
  CalendarDaysIcon,
  ChevronLeftIcon,
  ClipboardDocumentListIcon,
  ClockIcon,
  EnvelopeIcon,
  ListBulletIcon,
  PhoneIcon,
  SunIcon,
  UserGroupIcon,
} from '@heroicons/react/24/outline';
import { cx, PageHeader, SearchInput, StatTile, Tabs } from '@fmc/knack-ui';
import { useSession } from '../../lib/session';
import { asBool, asText, rangeEnd, refName, refs, useList, useRecord, type ListParams, type Rec } from '../../lib/records';
import { entityOf, useSchema, type EntityInfo } from '../../lib/schema';
import { addDays, age, dayKey, formatDate, formatDateLong, formatRange, formatTime, greeting, isPast, minutesBetween, todayKey } from '../../lib/format';
import { useDebounced, useTitle } from '../../lib/hooks';
import { RecordFields } from '../../components/fields';
import { RecordDrawer } from '../../components/RecordDrawer';
import { Avatar, Empty, InlineError, Page, Panel, Section, SkeletonRows, StatusPill, TextLink } from '../../components/ui';
import { AppointmentRow, IconBubble, Row, apptEnd, isCancelled } from '../shared/cards';
import { ScheduleCalendar, type CalendarView, type TimedEvent } from '../shared/Calendar';
import { DetailList, useEntity } from '../shared/common';
import { NotAvailable } from '../shared/EntityPages';
import { personName } from '../patient/Doctors';
import { PrescriptionDrawer, PrescriptionRow } from './Prescriptions';

const useMyAppointments = (enabled: boolean, source: string) => useList('appointment', { rows: 1000, sort: 'dateTime', order: 'asc', source }, enabled);

// ── Today ─────────────────────────────────────────────────────────────────

export const DoctorToday = () => {
  useTitle('Today');
  const { me } = useSession();
  const { data: schema } = useSchema();
  const appts = entityOf(schema, 'appointment');
  const refillEntity = entityOf(schema, 'prescription-refill-request');
  const list = useMyAppointments(Boolean(appts?.can.read), 'doctor-today');
  const refills = useList('prescription-refill-request', { rows: 1000, source: 'doctor-today' }, Boolean(refillEntity?.can.read && refillEntity.listable));
  const [openId, setOpenId] = useState<string | null>(null);

  const today = todayKey();
  const all = (list.data?.records ?? []).filter((a) => !isCancelled(a));
  const todays = all.filter((a) => dayKey(a.dateTime) === today);
  const weekEnd = addDays(today, 7);
  const upcoming = all.filter((a) => dayKey(a.dateTime) > today);
  const week = all.filter((a) => {
    const d = dayKey(a.dateTime);
    return d >= today && d < weekEnd;
  });
  const nextUp = todays.find((a) => !isPast(apptEnd(a) ?? a.dateTime));
  const pending = (refills.data?.records ?? []).filter((r) => !asBool(r.yesNo)).length;

  if (!schema) return null;
  const links = [
    appts?.can.read && { label: 'My schedule', to: '/doctor/schedule', icon: CalendarDaysIcon },
    refillEntity?.can.read && { label: 'Refill requests', to: '/doctor/refills', icon: ArrowPathIcon },
    entityOf(schema, 'time-off-request')?.can.create && { label: 'Request time off', to: '/doctor/time-off', icon: SunIcon },
    entityOf(schema, 'patient')?.can.read && { label: 'Patients', to: '/doctor/patients', icon: UserGroupIcon },
  ].filter(Boolean) as Array<{ label: string; to: string; icon: typeof SunIcon }>;

  return (
    <Page>
      <header>
        <p className="text-sm font-medium text-brand-700">{formatDateLong(new Date().toISOString())}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
          {greeting()}, {me?.user.name}
        </h1>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatTile label="Today" value={todays.length} icon={<CalendarDaysIcon className="h-5 w-5" />} loading={list.isLoading} />
        <StatTile label="Next 7 days" value={week.length} icon={<ClockIcon className="h-5 w-5" />} loading={list.isLoading} />
        {refillEntity?.can.read && refillEntity.listable && (
          <StatTile label="Pending refill requests" value={pending} icon={<ArrowPathIcon className="h-5 w-5" />} loading={refills.isLoading} />
        )}
      </div>

      {links.length > 0 && (
        <nav aria-label="Quick links" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className="flex items-center gap-3 rounded-2xl border border-steel-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <IconBubble icon={l.icon} />
              <span className="text-sm font-medium text-steel-800">{l.label}</span>
            </Link>
          ))}
        </nav>
      )}

      {appts?.can.read && (
        <div className="grid gap-6 lg:grid-cols-5">
          <Section title="Today’s appointments" action={<TextLink to="/doctor/schedule">Full schedule</TextLink>} className="lg:col-span-3">
            {list.isLoading ? (
              <SkeletonRows rows={3} />
            ) : list.error ? (
              <InlineError error={list.error} onRetry={() => void list.refetch()} />
            ) : todays.length === 0 ? (
              <Empty icon={<CalendarDaysIcon className="h-6 w-6" />} title="Nothing on the books today">
                {upcoming.length ? `Your next appointment is ${formatDate(upcoming[0]!.dateTime)}.` : 'No upcoming appointments.'}
              </Empty>
            ) : (
              <Panel>
                <ol>
                  {todays.map((a) => (
                    <li key={a.id} className={cx(nextUp?.id === a.id && 'bg-brand-50/60')}>
                      <Row onClick={() => setOpenId(a.id)}>
                        <div className="w-24 shrink-0">
                          <p className="text-sm font-semibold tabular-nums text-steel-900">{formatTime(a.dateTime)}</p>
                          {apptEnd(a) && <p className="text-xs text-steel-500">until {formatTime(apptEnd(a))}</p>}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium text-steel-900">
                            {refName(a.patient) || 'Patient'}
                            {nextUp?.id === a.id && <span className="ml-2 rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-semibold text-white">Next</span>}
                          </p>
                          <p className="truncate text-sm text-steel-500">{asText(a.notes)}</p>
                        </div>
                      </Row>
                    </li>
                  ))}
                </ol>
              </Panel>
            )}
          </Section>
          <Section title="Upcoming" className="lg:col-span-2">
            {list.isLoading ? (
              <SkeletonRows rows={3} />
            ) : upcoming.length === 0 ? (
              <Empty title="No upcoming appointments" />
            ) : (
              <Panel>
                {upcoming.slice(0, 5).map((a) => (
                  <AppointmentRow key={a.id} appt={a} showPatient showDoctor={false} onOpen={() => setOpenId(a.id)} />
                ))}
              </Panel>
            )}
          </Section>
        </div>
      )}
      {appts && <AppointmentDrawer entity={appts} id={openId} onClose={() => setOpenId(null)} />}
    </Page>
  );
};

/** Appointment details for doctors: edit (patient, time, doctor, notes) and delete if the server allows. */
export const AppointmentDrawer = ({ entity, id, onClose }: { entity: EntityInfo; id: string | null; onClose: () => void }) => (
  <RecordDrawer
    entity={entity}
    id={id}
    onClose={onClose}
    source="doctor-appointment"
    title={(r) => `${refName(r.patient) || 'Appointment'} · ${formatTime(r.dateTime)}`}
    editFields={['patient', 'dateTime', 'doctor', 'notes']}
    renderBody={(r) => (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <StatusPill value={r.status} />
          <span className="text-sm text-steel-500">{formatDateLong(r.dateTime)}</span>
        </div>
        <DetailList
          items={[
            ['When', formatRange(r.dateTime, rangeEnd(r, 'dateTime'))],
            ['Length', minutesBetween(r.dateTime, rangeEnd(r, 'dateTime')) ? `${minutesBetween(r.dateTime, rangeEnd(r, 'dateTime'))} minutes` : ''],
            ['Patient', refs(r.patient).length ? <PatientLink r={r} /> : ''],
            ['Doctor', refName(r.doctor)],
            ['Notes', asText(r.notes)],
          ]}
        />
      </div>
    )}
  />
);

const PatientLink = ({ r }: { r: Rec }) => {
  const { entity } = useEntity('patient');
  const p = refs(r.patient)[0];
  if (!p) return null;
  return entity?.can.read ? (
    <Link to={`/doctor/patients/${p.id}`} className="font-medium text-brand-700 hover:underline">
      {p.identifier}
    </Link>
  ) : (
    <>{p.identifier}</>
  );
};

// ── Schedule ──────────────────────────────────────────────────────────────

export const DoctorSchedule = () => {
  useTitle('My schedule');
  const { data: schema } = useSchema();
  const entity = entityOf(schema, 'appointment');
  const list = useMyAppointments(Boolean(entity?.can.read), 'doctor-schedule');
  const [mode, setMode] = useState<'calendar' | 'list'>('calendar');
  const [view, setView] = useState<CalendarView>('week');
  const [date, setDate] = useState(todayKey());
  const [openId, setOpenId] = useState<string | null>(null);
  const records = list.data?.records ?? [];

  const events = useMemo<TimedEvent[]>(
    () =>
      records.map((a) => ({
        id: a.id,
        start: asText(a.dateTime),
        end: apptEnd(a),
        label: refName(a.patient) || 'Appointment',
        sublabel: asText(a.notes) || undefined,
        tone: isCancelled(a) ? 'danger' : isPast(apptEnd(a) ?? a.dateTime) ? 'neutral' : 'info',
      })),
    [records],
  );
  const upcoming = records.filter((a) => !isPast(apptEnd(a) ?? a.dateTime));

  if (!schema) return null;
  if (!entity?.can.read) return <NotAvailable />;
  return (
    <Page>
      <PageHeader
        title="My schedule"
        actions={
          <div className="inline-flex rounded-xl bg-steel-100 p-1">
            {(['calendar', 'list'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setMode(v)}
                aria-pressed={mode === v}
                className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium', mode === v ? 'bg-white shadow-sm' : 'text-steel-600')}
              >
                {v === 'calendar' ? <CalendarDaysIcon className="h-4 w-4" /> : <ListBulletIcon className="h-4 w-4" />}
                {v === 'calendar' ? 'Calendar' : 'Upcoming'}
              </button>
            ))}
          </div>
        }
      />
      {list.error && <InlineError error={list.error} onRetry={() => void list.refetch()} />}
      {mode === 'calendar' ? (
        <ScheduleCalendar view={view} onViewChange={setView} date={date} onDateChange={setDate} events={events} loading={list.isLoading} onEventClick={setOpenId} />
      ) : list.isLoading ? (
        <SkeletonRows rows={5} />
      ) : upcoming.length === 0 ? (
        <Empty icon={<CalendarDaysIcon className="h-6 w-6" />} title="No upcoming appointments" />
      ) : (
        <Panel>
          {upcoming.map((a) => (
            <AppointmentRow key={a.id} appt={a} showPatient showDoctor={false} onOpen={() => setOpenId(a.id)} />
          ))}
        </Panel>
      )}
      <AppointmentDrawer entity={entity} id={openId} onClose={() => setOpenId(null)} />
    </Page>
  );
};

// ── Patients ──────────────────────────────────────────────────────────────

export const DoctorPatients = () => {
  useTitle('Patients');
  const { schema, entity } = useEntity('patient');
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const q = useDebounced(search, 300);
  const list = useList('patient', { rows: 200, sort: entity?.readFields.includes('name') ? 'name' : undefined, order: 'asc', q, source: 'doctor-patients' }, Boolean(entity?.can.read && entity.listable));
  if (!schema) return null;
  if (!entity?.can.read || !entity.listable) return <NotAvailable />;
  const records = list.data?.records ?? [];
  return (
    <Page>
      <PageHeader title="Patients" description={list.data ? `${list.data.total} patient${list.data.total === 1 ? '' : 's'}` : undefined} />
      <SearchInput value={search} onChange={setSearch} placeholder="Search by name…" className="max-w-md" />
      {list.isLoading ? (
        <SkeletonRows rows={5} />
      ) : list.error ? (
        <InlineError error={list.error} onRetry={() => void list.refetch()} />
      ) : records.length === 0 ? (
        <Empty icon={<UserGroupIcon className="h-6 w-6" />} title={q ? `No patients match “${q}”` : 'No patients yet'} />
      ) : (
        <Panel>
          {records.map((p) => {
            const name = personName(p.name) || 'Patient';
            const a = age(p.birthdate);
            return (
              <Row key={p.id} onClick={() => navigate(`/doctor/patients/${p.id}`)}>
                <Avatar name={name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-steel-900">{name}</p>
                  <p className="truncate text-sm text-steel-500">
                    {[a !== null ? `${a} yrs` : '', asText(p.birthdate) && `Born ${formatDate(p.birthdate)}`, asText(p.phone), asText(p.email)].filter(Boolean).join(' · ')}
                  </p>
                </div>
              </Row>
            );
          })}
        </Panel>
      )}
    </Page>
  );
};

/**
 * List params for `entity` records belonging to a patient: under the patient
 * when the role's pages list them that way, otherwise a filter on the
 * role's own list (the server's scope still applies). Null when neither works.
 */
const byPatient = (entity: EntityInfo | undefined, patientId: string, base: ListParams): ListParams | null => {
  if (!entity?.can.read) return null;
  if (entity.parents.includes('patient')) return { ...base, parent: { field: 'patient', id: patientId } };
  if (entity.listable && entity.readFields.includes('patient')) return { ...base, filters: [{ field: 'patient', operator: 'is', value: patientId }] };
  return null;
};

export const PatientRecord = () => {
  const { id = '' } = useParams();
  const { data: schema } = useSchema();
  const patients = entityOf(schema, 'patient');
  const appts = entityOf(schema, 'appointment');
  const rx = entityOf(schema, 'prescription');
  const q = useRecord('patient', id, 'doctor-patient-record');
  const [params, setParams] = useSearchParams();
  const p = q.data?.record;
  const name = personName(p?.name) || 'Patient';
  useTitle(p ? name : 'Patient');

  const apptParams = byPatient(appts, id, { rows: 500, sort: 'dateTime', order: 'desc', source: 'doctor-patient-appointments' });
  const rxParams = byPatient(rx, id, { rows: 500, sort: rx?.readFields.includes('date') ? 'date' : undefined, order: 'desc', source: 'doctor-patient-prescriptions' });
  const apptList = useList('appointment', apptParams ?? {}, Boolean(apptParams));
  const rxList = useList('prescription', rxParams ?? {}, Boolean(rxParams));
  const [openAppt, setOpenAppt] = useState<string | null>(null);
  const [openRx, setOpenRx] = useState<string | null>(null);

  const tabs = [
    { id: 'details', label: 'Details' },
    ...(apptParams ? [{ id: 'appointments', label: 'Appointments', count: apptList.data?.total }] : []),
    ...(rxParams ? [{ id: 'prescriptions', label: 'Prescriptions', count: rxList.data?.total }] : []),
  ];
  const active = tabs.some((t) => t.id === params.get('tab')) ? params.get('tab')! : 'details';

  if (!schema) return null;
  if (!patients?.can.read) return <NotAvailable />;
  const a = age(p?.birthdate);
  return (
    <Page>
      <Link to="/doctor/patients" className="no-print inline-flex items-center gap-1 text-sm font-medium text-steel-500 hover:text-steel-800">
        <ChevronLeftIcon className="h-4 w-4" /> Patients
      </Link>
      {q.error && <InlineError error={q.error} onRetry={() => void q.refetch()} />}
      {q.isLoading && <div className="h-36 animate-pulse rounded-2xl bg-steel-100" />}
      {p && (
        <>
          <Panel className="p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <Avatar name={name} size="xl" />
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-2xl font-semibold tracking-tight text-steel-900">{name}</h1>
                <p className="mt-0.5 text-sm text-steel-600">{[a !== null ? `${a} years old` : '', asText(p.birthdate) && `Born ${formatDate(p.birthdate)}`].filter(Boolean).join(' · ')}</p>
                <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-steel-600">
                  {asText(p.phone) && (
                    <li className="flex items-center gap-1.5">
                      <PhoneIcon className="h-4 w-4 text-steel-400" aria-hidden="true" />
                      <a href={`tel:${asText(p.phone).replace(/[^\d+]/g, '')}`} className="hover:underline">
                        {asText(p.phone)}
                      </a>
                    </li>
                  )}
                  {asText(p.email) && (
                    <li className="flex items-center gap-1.5">
                      <EnvelopeIcon className="h-4 w-4 text-steel-400" aria-hidden="true" />
                      {asText(p.email)}
                    </li>
                  )}
                </ul>
              </div>
            </div>
            {asText(p.allergies) && (
              <p className="mt-5 rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-900">
                <span className="font-medium">Allergies:</span> {asText(p.allergies)}
              </p>
            )}
          </Panel>
          <Tabs tabs={tabs} active={active} onChange={(t) => setParams({ tab: t }, { replace: true })} />
          {active === 'details' && (
            <Panel className="p-6">
              <RecordFields entity={patients} record={p} only={['healthConditions', 'treatmentAndMedicines', 'allergies']} />
              {!['healthConditions', 'treatmentAndMedicines', 'allergies'].some((f) => asText(p[f])) && <p className="text-sm text-steel-500">No health details recorded.</p>}
            </Panel>
          )}
          {active === 'appointments' && appts && (
            <PatientTab query={apptList} empty="No appointments for this patient" icon={CalendarDaysIcon}>
              {(apptList.data?.records ?? []).map((r) => (
                <AppointmentRow key={r.id} appt={r} onOpen={() => setOpenAppt(r.id)} />
              ))}
            </PatientTab>
          )}
          {active === 'prescriptions' && rx && (
            <PatientTab query={rxList} empty="No prescriptions for this patient" icon={ClipboardDocumentListIcon}>
              {(rxList.data?.records ?? []).map((r) => (
                <PrescriptionRow key={r.id} r={r} showPatient={false} onOpen={() => setOpenRx(r.id)} />
              ))}
            </PatientTab>
          )}
          {appts && <AppointmentDrawer entity={appts} id={openAppt} onClose={() => setOpenAppt(null)} />}
          {rx && <PrescriptionDrawer entity={rx} id={openRx} onClose={() => setOpenRx(null)} />}
        </>
      )}
    </Page>
  );
};

const PatientTab = ({
  query,
  empty,
  icon: Icon,
  children,
}: {
  query: { isLoading: boolean; error: unknown; refetch: () => unknown; data?: { records: Rec[] } };
  empty: string;
  icon: typeof CalendarDaysIcon;
  children: React.ReactNode;
}) =>
  query.isLoading ? (
    <SkeletonRows rows={3} />
  ) : query.error ? (
    <InlineError error={query.error} onRetry={() => void query.refetch()} />
  ) : !query.data?.records.length ? (
    <Empty icon={<Icon className="h-6 w-6" />} title={empty} />
  ) : (
    <Panel>{children}</Panel>
  );

