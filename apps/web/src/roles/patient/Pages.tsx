import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowPathIcon, CalendarDaysIcon, ClipboardDocumentListIcon, PencilSquareIcon, PlusIcon } from '@heroicons/react/24/outline';
import { Button, PageHeader } from '@fmc/knack-ui';
import { useSession } from '../../lib/session';
import { asBool, asText, rangeEnd, refId, refName, refs, useList, useRunAction, useUpdate, type Rec } from '../../lib/records';
import { actionApplies, actionOf, type EntityInfo } from '../../lib/schema';
import { age, formatDate, formatDateLong, formatRange, isPast, minutesBetween, relative, todayKey } from '../../lib/format';
import { useTitle } from '../../lib/hooks';
import { RecordFields, RecordForm } from '../../components/fields';
import { RecordDrawer } from '../../components/RecordDrawer';
import { Avatar, Empty, InlineError, Page, Panel, StatusPill, useToast } from '../../components/ui';
import { AppointmentRow, apptEnd, isCancelled, splitAppointments } from '../shared/cards';
import { ScheduleCalendar, type CalendarView, type TimedEvent } from '../shared/Calendar';
import { DetailList, GroupedByMonth, Loading, Segmented, useBookingInfo, useEntity, useOpenParam } from '../shared/common';
import { AccountSettings } from '../shared/Account';
import { NotAvailable } from '../shared/EntityPages';
import { personName } from './Doctors';

// ── Appointments ──────────────────────────────────────────────────────────

export const PatientAppointments = () => {
  useTitle('My appointments');
  const { schema, entity } = useEntity('appointment');
  const doctors = useEntity('doctor').entity;
  const navigate = useNavigate();
  const [tab, setTab] = useState<'upcoming' | 'past' | 'calendar'>('upcoming');
  const [view, setView] = useState<CalendarView>('month');
  const [date, setDate] = useState(todayKey());
  const [openId, setOpen] = useOpenParam();
  const booking = useBookingInfo();
  const canBook = Boolean(booking.data?.enabled);
  const list = useList('appointment', { rows: 1000, sort: 'dateTime', order: 'asc', source: 'patient-appointments' }, Boolean(entity?.can.read));
  const records = list.data?.records ?? [];
  const { upcoming, past } = useMemo(() => splitAppointments(records), [records]);
  const events = useMemo<TimedEvent[]>(
    () => records.map((a) => ({ id: a.id, start: asText(a.dateTime), end: apptEnd(a), label: refName(a.doctor) || 'Appointment', tone: isCancelled(a) ? 'danger' : isPast(apptEnd(a) ?? a.dateTime) ? 'neutral' : 'info' })),
    [records],
  );
  if (!schema) return null;
  if (!entity?.can.read) return <NotAvailable />;
  const shown = tab === 'upcoming' ? upcoming : past;
  const findDoctor = doctors?.can.read && doctors.listable;

  return (
    <Page>
      <PageHeader
        title="My appointments"
        description={canBook ? 'Your visits. Book a new one from a doctor’s page.' : 'Your visits. To book or change one, call the office.'}
        actions={
          canBook && (
            <Button variant="primary" icon={<PlusIcon className="h-4 w-4" />} onClick={() => navigate(findDoctor ? '/patient/doctors' : '/patient/book')}>
              Book appointment
            </Button>
          )
        }
      />
      <Segmented
        label="Appointments"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'upcoming', label: 'Upcoming', count: upcoming.filter((a) => !isCancelled(a)).length },
          { id: 'past', label: 'Past', count: past.length },
          { id: 'calendar', label: 'Calendar' },
        ]}
      />
      {tab === 'calendar' ? (
        <ScheduleCalendar view={view} onViewChange={setView} date={date} onDateChange={setDate} events={events} loading={list.isLoading} onEventClick={setOpen} />
      ) : list.isLoading ? (
        <Loading />
      ) : list.error ? (
        <InlineError error={list.error} onRetry={() => void list.refetch()} />
      ) : shown.length === 0 ? (
        <Empty
          icon={<CalendarDaysIcon className="h-6 w-6" />}
          title={tab === 'upcoming' ? 'No upcoming appointments' : 'No past appointments'}
          action={
            tab === 'upcoming' &&
            canBook && (
              <Button variant="primary" onClick={() => navigate(findDoctor ? '/patient/doctors' : '/patient/book')}>
                Find a doctor
              </Button>
            )
          }
        >
          {tab === 'upcoming' ? (canBook ? 'Choose a doctor and pick a time that works for you.' : 'When a visit is booked, it shows up here.') : undefined}
        </Empty>
      ) : (
        <GroupedByMonth records={shown} dateKey="dateTime" render={(a) => <AppointmentRow key={a.id} appt={a} onOpen={() => setOpen(a.id)} />} />
      )}
      <RecordDrawer
        entity={entity}
        id={openId}
        onClose={() => setOpen(null)}
        source="patient-appointments"
        title={(r) => formatDateLong(r.dateTime)}
        deleteLabel="Cancel appointment"
        deleteTitle="Cancel this appointment?"
        deleteMessage="The time is released for other patients. To pick a new time instead, use Reschedule."
        renderBody={(r) => (
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <StatusPill value={r.status} />
              {!isCancelled(r) && !isPast(apptEnd(r) ?? r.dateTime) && <span className="text-sm text-steel-500">{relative(r.dateTime)}</span>}
            </div>
            <DetailList
              items={[
                ['When', formatRange(r.dateTime, rangeEnd(r, 'dateTime'))],
                ['Length', minutesBetween(r.dateTime, rangeEnd(r, 'dateTime')) ? `${minutesBetween(r.dateTime, rangeEnd(r, 'dateTime'))} minutes` : ''],
                [
                  'Doctor',
                  refId(r.doctor) && doctors?.can.read ? (
                    <Link to={`/patient/doctors/${refId(r.doctor)}`} className="font-medium text-brand-700 hover:underline">
                      {refName(r.doctor)}
                    </Link>
                  ) : (
                    refName(r.doctor)
                  ),
                ],
                ['Notes', asText(r.notes)],
              ]}
            />
          </div>
        )}
      >
        {(r) => <RescheduleHint appt={r} entity={entity} />}
      </RecordDrawer>
    </Page>
  );
};

/** Reschedule = book a new time with the same doctor, then cancel this one. */
const RescheduleHint = ({ appt, entity }: { appt: Rec; entity: EntityInfo }) => {
  const navigate = useNavigate();
  const booking = useBookingInfo();
  const doctorId = refId(appt.doctor);
  const bookable = Boolean(doctorId && booking.data?.enabled && booking.data.doctors.some((d) => d.id === doctorId));
  if (!bookable || !entity.can.delete || isPast(appt.dateTime) || isCancelled(appt)) return null;
  return (
    <div className="rounded-xl border border-steel-200 p-4">
      <p className="text-sm text-steel-600">Need a different time? Pick a new one with {refName(appt.doctor) || 'the same doctor'}; this appointment is cancelled once the new one is booked.</p>
      <Button className="mt-3" variant="secondary" icon={<ArrowPathIcon className="h-4 w-4" />} onClick={() => navigate(`/patient/book?doctor=${doctorId}&replace=${appt.id}`)}>
        Reschedule
      </Button>
    </div>
  );
};

// ── Prescriptions ─────────────────────────────────────────────────────────

const REFILL = 'prescription-refill-request';
export const refillStatus = (r: Rec) => (asBool(r.yesNo) ? 'Approved' : 'Pending');

/**
 * Refill requests by prescription id. One list call when the role may list
 * them directly; otherwise they're read per prescription in its details.
 */
export const useRefillsByPrescription = (source: string) => {
  const { entity } = useEntity(REFILL);
  const direct = Boolean(entity?.can.read && entity.listable && entity.readFields.includes('prescription'));
  const list = useList(REFILL, { rows: 1000, sort: entity?.readFields.includes('date') ? 'date' : undefined, order: 'desc', source }, direct);
  const map = useMemo(() => {
    const out = new Map<string, Rec[]>();
    for (const r of list.data?.records ?? []) for (const p of refs(r.prescription)) out.set(p.id, [...(out.get(p.id) ?? []), r]);
    return out;
  }, [list.data]);
  return { known: direct && Boolean(list.data), map, query: list };
};

export const PatientPrescriptions = () => {
  useTitle('My prescriptions');
  const { schema, entity } = useEntity('prescription');
  const [openId, setOpen] = useOpenParam();
  const list = useList('prescription', { rows: 500, sort: entity?.readFields.includes('date') ? 'date' : undefined, order: 'desc', source: 'patient-prescriptions' }, Boolean(entity?.can.read));
  const refills = useRefillsByPrescription('patient-prescriptions');
  if (!schema) return null;
  if (!entity?.can.read) return <NotAvailable />;
  const records = list.data?.records ?? [];
  const action = actionOf(entity, /refill/i);

  return (
    <Page>
      <PageHeader title="My prescriptions" description="Medications your doctors prescribed. Request a refill when you’re running low." />
      {list.isLoading ? (
        <Loading />
      ) : list.error ? (
        <InlineError error={list.error} onRetry={() => void list.refetch()} />
      ) : records.length === 0 ? (
        <Empty icon={<ClipboardDocumentListIcon className="h-6 w-6" />} title="No prescriptions yet">
          Prescriptions from your visits appear here.
        </Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {records.map((m) => {
            const requests = refills.map.get(m.id) ?? [];
            const pending = requests.some((r) => !asBool(r.yesNo));
            const latest = requests[0];
            return (
              <div key={m.id} className="flex flex-col rounded-2xl border border-steel-200 bg-white shadow-sm">
                <button
                  type="button"
                  onClick={() => setOpen(m.id)}
                  className="flex flex-1 flex-col rounded-t-2xl p-5 text-left transition hover:bg-steel-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-lg font-semibold text-steel-900">{asText(m.medicationGiven) || 'Prescription'}</p>
                      {m.quantity !== undefined && m.quantity !== null && m.quantity !== '' && <p className="text-sm text-steel-600">Quantity: {asText(m.quantity)}</p>}
                    </div>
                    {latest && <StatusPill value={refills.known && pending ? 'Refill requested' : `Refill ${refillStatus(latest).toLowerCase()}`} />}
                  </div>
                  <p className="mt-3 truncate text-sm text-steel-500">
                    {[refName(m.doctor), formatDate(m.date), refName(m.appointment) && `Visit: ${refName(m.appointment)}`].filter(Boolean).join(' · ')}
                  </p>
                </button>
                {action && actionApplies(action, m) && (
                  <div className="flex justify-end border-t border-steel-100 px-4 py-2.5">
                    {refills.known ? (
                      <RefillButton prescription={m} actionKey={action.key} label={action.label} pending={pending} size="sm" />
                    ) : (
                      <Button size="sm" variant="ghost" onClick={() => setOpen(m.id)}>
                        {action.label}
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <RecordDrawer
        entity={entity}
        id={openId}
        onClose={() => setOpen(null)}
        source="patient-prescriptions"
        hideActions
        title={(r) => asText(r.medicationGiven) || 'Prescription'}
        renderBody={(r) => (
          <DetailList
            items={[
              ['Medication', asText(r.medicationGiven)],
              ['Quantity', asText(r.quantity)],
              ['Prescribed by', refName(r.doctor)],
              ['Date', formatDate(r.date)],
              ['Appointment', refName(r.appointment)],
              ['Notes', asText(r.notes)],
            ]}
          />
        )}
      >
        {(r) => <PrescriptionRefills prescription={r} entity={entity} known={refills.known ? (refills.map.get(r.id) ?? []) : null} />}
      </RecordDrawer>
    </Page>
  );
};

const RefillButton = ({ prescription, actionKey, label, pending, size }: { prescription: Rec; actionKey: string; label: string; pending: boolean; size?: 'sm' }) => {
  const run = useRunAction('prescription');
  const toast = useToast();
  if (pending)
    return (
      <Button size={size} variant="secondary" disabled>
        Refill requested
      </Button>
    );
  return (
    <Button
      size={size}
      variant="primary"
      icon={<ArrowPathIcon className="h-4 w-4" />}
      loading={run.isPending}
      onClick={async () => {
        try {
          await run.mutateAsync({ id: prescription.id, key: actionKey });
          toast('Refill requested. Your doctor will review it.');
        } catch (e) {
          toast((e as Error).message, 'error');
        }
      }}
    >
      {label}
    </Button>
  );
};

/** A prescription's refill requests, and the "Request refill" action. */
const PrescriptionRefills = ({ prescription, entity, known }: { prescription: Rec; entity: EntityInfo; known: Rec[] | null }) => {
  const { entity: refillEntity } = useEntity(REFILL);
  const viaParent = Boolean(refillEntity?.can.read && refillEntity.parents.includes('prescription'));
  const list = useList(REFILL, { rows: 100, parent: { field: 'prescription', id: prescription.id }, source: 'patient-prescription-refills' }, known === null && viaParent);
  const requests = known ?? list.data?.records ?? [];
  const loaded = known !== null || !viaParent || Boolean(list.data);
  const pending = requests.some((r) => !asBool(r.yesNo));
  const action = actionOf(entity, /refill/i);
  const runnable = action && actionApplies(action, prescription);
  return (
    <div className="space-y-3 border-t border-steel-100 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-steel-900">Refill requests</h3>
        {runnable && loaded && <RefillButton prescription={prescription} actionKey={action.key} label={action.label} pending={pending} />}
      </div>
      {list.isLoading ? (
        <Loading rows={1} />
      ) : list.error ? (
        <InlineError error={list.error} onRetry={() => void list.refetch()} />
      ) : requests.length === 0 ? (
        <p className="text-sm text-steel-500">{viaParent || known ? 'No refill requests yet.' : 'Refill requests aren’t shown for your account.'}</p>
      ) : (
        <Panel as="ul">
          {requests.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 border-b border-steel-100 px-4 py-3 text-sm last:border-b-0">
              <span className="text-steel-700">Requested {formatDate(r.date) || '—'}</span>
              <StatusPill value={refillStatus(r)} />
            </li>
          ))}
        </Panel>
      )}
    </div>
  );
};

// ── Profile ───────────────────────────────────────────────────────────────

export const PatientProfile = () => {
  useTitle('My profile');
  const { me } = useSession();
  const { schema, entity } = useEntity('patient');
  const toast = useToast();
  const update = useUpdate('patient');
  const [editing, setEditing] = useState(false);
  const self = useList('patient', { rows: 1, source: 'patient-profile' }, Boolean(entity?.can.read));
  const record = self.data?.records[0];
  if (!schema) return null;
  const name = personName(record?.name) || me?.user.name || '';
  const a = age(record?.birthdate);

  return (
    <Page className="max-w-4xl">
      <PageHeader
        title="My profile"
        actions={
          record &&
          entity?.can.update &&
          entity.updateFields.length > 0 &&
          !editing && (
            <Button variant="secondary" icon={<PencilSquareIcon className="h-4 w-4" />} onClick={() => setEditing(true)}>
              Edit
            </Button>
          )
        }
      />
      <Panel className="p-6">
        <div className="flex items-center gap-4">
          <Avatar name={name} size="xl" />
          <div className="min-w-0">
            <p className="truncate text-xl font-semibold text-steel-900">{name}</p>
            <p className="truncate text-sm text-steel-500">{asText(record?.email) || me?.user.email}</p>
            {a !== null && <p className="text-sm text-steel-500">Born {formatDate(record?.birthdate)} · {a} years old</p>}
          </div>
        </div>
        {self.isLoading && <Loading rows={1} />}
        {self.error && <InlineError error={self.error} onRetry={() => void self.refetch()} />}
        {record && entity && (
          <div className="mt-6 border-t border-steel-100 pt-6">
            {editing ? (
              <RecordForm
                entity={entity}
                mode="update"
                record={record}
                onCancel={() => setEditing(false)}
                onSubmit={async (values) => {
                  await update.mutateAsync({ id: record.id, values, source: 'patient-profile' });
                  toast('Profile saved');
                  setEditing(false);
                }}
              />
            ) : (
              <RecordFields entity={entity} record={record} exclude={['name', 'email']} />
            )}
          </div>
        )}
        {!entity?.can.update && <p className="mt-6 text-sm text-steel-500">To update your health details, contact the office.</p>}
      </Panel>
      <AccountSettings source="patient-account" />
    </Page>
  );
};

/** For the Home screen: upcoming visits and prescriptions. */
export const nextAppointments = (records: Rec[]) => splitAppointments(records.filter((r) => !isCancelled(r))).upcoming;
