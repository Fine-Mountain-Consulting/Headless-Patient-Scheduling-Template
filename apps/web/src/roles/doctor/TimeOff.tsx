/**
 * A doctor's time off. The template's "Request Time Off" form creates a Time
 * Off Request (the doctor is filled in server-side); an administrator accepts
 * it, which adds a Days Off record. Accepted time off and days off block
 * online booking.
 *
 * Seeing their own requests and keeping their own Days Off is the portal
 * feature "Doctor time off" (off until an administrator switches it on).
 * Working hours are the feature "Doctor working hours".
 */
import { useEffect, useMemo, useState } from 'react';
import { CalendarDaysIcon, ClockIcon, PlusIcon, SunIcon, TrashIcon } from '@heroicons/react/24/outline';
import { Button, ConfirmDialog, cx, FormField, PageHeader, Select, Switch, TextInput } from '@fmc/knack-ui';
import { asBool, asText, rangeEnd, useCreate, useDelete, useList, useRecord, useUpdate, type Rec } from '../../lib/records';
import { entityOf, fieldOf, useSchema, type EntityInfo } from '../../lib/schema';
import { addDays, formatRange, rangeValue, timezone, todayKey } from '../../lib/format';
import { useTitle } from '../../lib/hooks';
import { ApiError } from '../../lib/api';
import { CreateDrawer } from '../../components/RecordDrawer';
import { Empty, InlineError, Page, Panel, Section, SkeletonRows, StatusPill, useToast } from '../../components/ui';
import { useMyRecordId } from '../shared/common';
import { DEFAULT_HOURS, hoursFrom, WEEKDAYS, weekdayOf } from '../../../../../packages/core/src/booking/slots';

const HOUR_FIELDS = ['availableDays', 'dayStarts', 'dayEnds', 'appointmentLength', 'onlineBooking'];
const LENGTHS = [10, 15, 20, 30, 45, 60, 90];
const clock = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export const DoctorTimeOff = () => {
  useTitle('Time off');
  const { data: schema } = useSchema();
  const requests = entityOf(schema, 'time-off-request');
  const daysOff = entityOf(schema, 'days-off');
  const doctors = entityOf(schema, 'doctor');
  const myId = useMyRecordId('doctor');
  const hoursEditable = Boolean(doctors?.can.update && HOUR_FIELDS.some((f) => doctors.updateFields.includes(f)));
  const rec = useRecord('doctor', hoursEditable ? myId : null, 'doctor-hours');
  if (!schema) return null;
  const featureOn = Boolean(requests?.can.read || daysOff?.can.read);

  return (
    <Page>
      <PageHeader title="Time off" description="Ask for time away. Accepted time off and your days off block online booking." />
      {requests?.can.create && <RequestTimeOff entity={requests} />}
      {!requests?.can.create && !featureOn && !hoursEditable && (
        <Panel className="p-6 text-sm text-steel-600">Time off isn’t available for your account. Please contact the office.</Panel>
      )}
      {requests?.can.read && <MyRequests entity={requests} />}
      {daysOff?.can.read && <DaysOff entity={daysOff} />}
      {requests?.can.create && !featureOn && (
        <p className="text-sm text-steel-500">
          The office reviews each request. To see whether yours were accepted and keep your own days off here, an administrator can switch on “Doctor time off” under Portal features.
        </p>
      )}
      {hoursEditable && (
        <Section title="Working hours" description="When patients can book you online. Changes apply to new bookings right away; existing appointments aren’t moved.">
          {rec.isLoading ? <SkeletonRows rows={2} /> : rec.error ? <InlineError error={rec.error} onRetry={() => void rec.refetch()} /> : rec.data && <WeeklyHours record={rec.data.record} />}
        </Section>
      )}
    </Page>
  );
};

const RequestTimeOff = ({ entity }: { entity: EntityInfo }) => {
  const create = useCreate('time-off-request');
  const toast = useToast();
  const [formKey, setFormKey] = useState(0);
  return (
    <Section title="Request time off">
      <Panel className="p-6">
        <RangeForm
          key={formKey}
          nameLabel="Reason"
          nameRequired={Boolean(fieldOf(entity, 'reason')?.required)}
          namePlaceholder="Conference, vacation…"
          submitLabel="Send request"
          onSave={async ({ start, end, name }) => {
            await create.mutateAsync({ values: { reason: name, dateTime: rangeValue(start, end) }, source: 'doctor-time-off' });
            toast('Request sent. The office will review it.');
            setFormKey((k) => k + 1);
          }}
        />
      </Panel>
    </Section>
  );
};

const upcomingFilter = (entity: EntityInfo) => {
  const yesterday = addDays(todayKey(), -1);
  return entity.readFields.includes('dateTime') ? [{ field: 'dateTime', operator: 'is after', value: yesterday }] : undefined;
};

const MyRequests = ({ entity }: { entity: EntityInfo }) => {
  const list = useList('time-off-request', { rows: 200, sort: 'dateTime', order: 'asc', filters: upcomingFilter(entity), source: 'doctor-time-off' });
  const records = list.data?.records ?? [];
  return (
    <Section title="My requests" description="Upcoming time off you’ve asked for.">
      <RangeList
        entity={entity}
        query={list}
        records={records}
        empty="No upcoming requests"
        title={(r) => asText(r.reason) || 'Time off'}
        badge={(r) => <StatusPill value={asBool(r.accepted) ? 'Accepted' : 'Pending'} />}
        deleteTitle="Withdraw this request?"
        deleteLabel="Withdraw"
      />
    </Section>
  );
};

const DaysOff = ({ entity }: { entity: EntityInfo }) => {
  const list = useList('days-off', { rows: 200, sort: 'dateTime', order: 'asc', filters: upcomingFilter(entity), source: 'doctor-days-off' });
  const create = useCreate('days-off');
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  return (
    <Section
      title="My days off"
      description="Patients can’t book you on these days."
      action={
        entity.can.create && (
          <Button variant="secondary" icon={<PlusIcon className="h-4 w-4" />} onClick={() => setAdding(true)}>
            Add day off
          </Button>
        )
      }
    >
      <RangeList entity={entity} query={list} records={list.data?.records ?? []} empty="No upcoming days off" title={(r) => asText(r.daysOffName) || 'Day off'} deleteTitle="Remove this day off?" deleteLabel="Remove" />
      <CreateDrawer open={adding} onClose={() => setAdding(false)} title="Add a day off">
        <RangeForm
          nameLabel="Name"
          nameRequired={Boolean(fieldOf(entity, 'daysOffName')?.required)}
          namePlaceholder="Vacation"
          submitLabel="Save"
          onCancel={() => setAdding(false)}
          onSave={async ({ start, end, name }) => {
            await create.mutateAsync({ values: { daysOffName: name, dateTime: rangeValue(start, end) }, source: 'doctor-days-off' });
            toast('Day off added');
            setAdding(false);
          }}
        />
      </CreateDrawer>
    </Section>
  );
};

const RangeList = ({
  entity,
  query,
  records,
  empty,
  title,
  badge,
  deleteTitle,
  deleteLabel,
}: {
  entity: EntityInfo;
  query: { isLoading: boolean; error: unknown; refetch: () => unknown };
  records: Rec[];
  empty: string;
  title: (r: Rec) => string;
  badge?: (r: Rec) => React.ReactNode;
  deleteTitle: string;
  deleteLabel: string;
}) => {
  const del = useDelete(entity.slug);
  const toast = useToast();
  const [deleting, setDeleting] = useState<Rec | null>(null);
  if (query.isLoading) return <SkeletonRows rows={2} />;
  if (query.error) return <InlineError error={query.error} onRetry={() => void query.refetch()} />;
  return (
    <>
      {records.length === 0 ? (
        <Empty icon={<SunIcon className="h-6 w-6" />} title={empty} />
      ) : (
        <Panel>
          {records.map((r) => (
            <div key={r.id} className="flex items-center gap-4 border-b border-steel-100 px-5 py-3.5 last:border-b-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <CalendarDaysIcon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-steel-900">{title(r)}</p>
                <p className="truncate text-sm text-steel-500">{formatRange(r.dateTime, rangeEnd(r, 'dateTime'))}</p>
              </div>
              {badge?.(r)}
              {entity.can.delete && (
                <Button size="sm" variant="ghost" className="text-red-700 hover:bg-red-50" icon={<TrashIcon className="h-4 w-4" />} onClick={() => setDeleting(r)}>
                  {deleteLabel}
                </Button>
              )}
            </div>
          ))}
        </Panel>
      )}
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title={deleteTitle}
        message="Patients may be able to book you during this time again."
        confirmLabel={deleteLabel}
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await del.mutateAsync({ id: deleting.id, source: `doctor-${entity.slug}` });
            toast('Done');
          } catch (e) {
            toast((e as Error).message, 'error');
          }
          setDeleting(null);
        }}
      />
    </>
  );
};

/** A name/reason and a date range: whole days, or part of one day. */
export const RangeForm = ({
  onSave,
  onCancel,
  nameLabel,
  nameRequired,
  namePlaceholder,
  submitLabel,
}: {
  onSave: (v: { start: string; end: string; name: string }) => Promise<void>;
  onCancel?: () => void;
  nameLabel: string;
  nameRequired?: boolean;
  namePlaceholder?: string;
  submitLabel: string;
}) => {
  const today = todayKey();
  const [allDay, setAllDay] = useState(true);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [startTime, setStartTime] = useState('12:00');
  const [endTime, setEndTime] = useState('17:00');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const start = `${from}T${allDay ? '00:00' : startTime}`;
    const end = `${allDay ? to : from}T${allDay ? '23:59' : endTime}`;
    if (end <= start) return setError('The end has to be after the start.');
    if (nameRequired && !name.trim()) return setError(`${nameLabel} is required.`);
    setSaving(true);
    setError(null);
    try {
      await onSave({ start, end, name: name.trim() });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.');
    } finally {
      setSaving(false);
    }
  };

  const days = allDay ? Math.round((new Date(to).getTime() - new Date(from).getTime()) / 864e5) + 1 : 0;
  return (
    <div className="space-y-5">
      <FormField label={`${nameLabel}${nameRequired ? '' : ' (optional)'}`} htmlFor="rf-name">
        <TextInput id="rf-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={namePlaceholder} />
      </FormField>
      <div className="flex items-center justify-between rounded-xl border border-steel-200 px-4 py-3">
        <span className="text-sm font-medium text-steel-700">All day</span>
        <Switch checked={allDay} onChange={setAllDay} label="All day" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={allDay ? 'First day' : 'Day'} htmlFor="rf-from">
          <TextInput
            id="rf-from"
            type="date"
            min={today}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              if (to < e.target.value) setTo(e.target.value);
            }}
          />
        </FormField>
        {allDay ? (
          <FormField label="Last day" htmlFor="rf-to">
            <TextInput id="rf-to" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
          </FormField>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <FormField label="From" htmlFor="rf-st">
              <TextInput id="rf-st" type="time" step={1800} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </FormField>
            <FormField label="Until" htmlFor="rf-et">
              <TextInput id="rf-et" type="time" step={1800} value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </FormField>
          </div>
        )}
      </div>
      {allDay && days > 0 && (
        <p className="text-sm text-steel-500">
          {days} day{days === 1 ? '' : 's'}, {WEEKDAYS[weekdayOf(from)]} to {WEEKDAYS[weekdayOf(to)]}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button variant="primary" loading={saving} onClick={() => void submit()}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
};

export const WeeklyHours = ({ record }: { record: Rec }) => {
  const { data: schema } = useSchema();
  const doctors = entityOf(schema, 'doctor')!;
  const update = useUpdate('doctor');
  const toast = useToast();
  const startOptions = fieldOf(doctors, 'dayStarts')?.options ?? [];
  const endOptions = fieldOf(doctors, 'dayEnds')?.options ?? [];
  const can = (f: string) => doctors.updateFields.includes(f);

  const initial = useMemo(
    () => ({
      days: Array.isArray(record.availableDays) && record.availableDays.length ? (record.availableDays as string[]) : DEFAULT_HOURS.days.map((d) => WEEKDAYS[d]!),
      start: asText(record.dayStarts) || clock(DEFAULT_HOURS.start),
      end: asText(record.dayEnds) || clock(DEFAULT_HOURS.end),
      length: typeof record.appointmentLength === 'number' ? record.appointmentLength : DEFAULT_HOURS.length,
      online: record.onlineBooking !== false,
    }),
    [record],
  );
  const [v, setV] = useState(initial);
  useEffect(() => setV(initial), [initial]);
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const hours = hoursFrom({ days: v.days, start: v.start, end: v.end, length: v.length });
  const invalid = hours.end <= hours.start ? 'Your day has to end after it starts.' : !v.days.length ? 'Pick at least one day.' : null;
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const values: Record<string, unknown> = {};
    if (can('availableDays')) values.availableDays = v.days;
    if (can('dayStarts')) values.dayStarts = v.start;
    if (can('dayEnds')) values.dayEnds = v.end;
    if (can('appointmentLength')) values.appointmentLength = v.length;
    if (can('onlineBooking')) values.onlineBooking = v.online;
    setSaving(true);
    try {
      await update.mutateAsync({ id: record.id, values, source: 'doctor-hours' });
      toast('Availability saved');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not save.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <Panel className="space-y-6 p-6">
        {can('onlineBooking') && (
          <div className="flex items-center justify-between gap-4 rounded-xl bg-steel-50 px-4 py-3">
            <div>
              <p className="font-medium text-steel-900">Online booking</p>
              <p className="text-sm text-steel-500">{v.online ? 'Patients can book you online.' : 'You’re hidden from online booking.'}</p>
            </div>
            <Switch checked={v.online} onChange={(online) => setV((s) => ({ ...s, online }))} label="Online booking" />
          </div>
        )}
        {can('availableDays') && (
          <fieldset>
            <legend className="text-sm font-medium text-steel-800">Days you see patients</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const name = WEEKDAYS[d]!;
                const on = v.days.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setV((s) => ({ ...s, days: on ? s.days.filter((x) => x !== name) : [...s.days, name] }))}
                    className={cx(
                      'h-11 w-14 rounded-xl border text-sm font-medium transition',
                      on ? 'border-brand-600 bg-brand-600 text-white' : 'border-steel-300 bg-white text-steel-600 hover:bg-steel-50',
                    )}
                  >
                    {name.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}
        <div className="grid gap-4 sm:grid-cols-3">
          {can('dayStarts') && (
            <FormField label="Day starts" htmlFor="ds">
              <Select id="ds" value={v.start} onChange={(e) => setV((s) => ({ ...s, start: e.target.value }))} options={startOptions.length ? startOptions : [v.start]} />
            </FormField>
          )}
          {can('dayEnds') && (
            <FormField label="Day ends" htmlFor="de">
              <Select id="de" value={v.end} onChange={(e) => setV((s) => ({ ...s, end: e.target.value }))} options={endOptions.length ? endOptions : [v.end]} />
            </FormField>
          )}
          {can('appointmentLength') && (
            <FormField label="Appointment length" htmlFor="al">
              <Select
                id="al"
                value={String(v.length)}
                onChange={(e) => setV((s) => ({ ...s, length: Number(e.target.value) }))}
                options={[...new Set([...LENGTHS, v.length])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: `${n} minutes` }))}
              />
            </FormField>
          )}
        </div>
        {invalid && <p className="text-sm text-red-700">{invalid}</p>}
        <div className="flex justify-end gap-2 border-t border-steel-100 pt-4">
          <Button variant="ghost" disabled={!dirty || saving} onClick={() => setV(initial)}>
            Reset
          </Button>
          <Button variant="primary" disabled={!dirty || Boolean(invalid)} loading={saving} onClick={() => void save()}>
            Save availability
          </Button>
        </div>
      </Panel>
      <Panel className="h-fit p-5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-steel-900">
          <ClockIcon className="h-4 w-4" /> At a glance
        </h2>
        <p className="mt-3 text-3xl font-semibold tabular-nums text-steel-900">{invalid ? '—' : Math.floor((hours.end - hours.start) / hours.length)}</p>
        <p className="text-sm text-steel-500">appointments per day, at most</p>
        <p className="mt-4 text-sm text-steel-700">
          {v.days.length ? WEEKDAYS.filter((w) => v.days.includes(w)).map((w) => w.slice(0, 3)).join(', ') : 'No days'} · {v.start}–{v.end}
        </p>
        <p className="mt-1 text-xs text-steel-500">Times are in the practice’s time zone ({timezone().replace('_', ' ')}).</p>
      </Panel>
    </div>
  );
};

