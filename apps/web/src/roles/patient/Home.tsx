import { useNavigate } from 'react-router-dom';
import { ArrowRightIcon, CalendarDaysIcon, ClipboardDocumentListIcon, ClockIcon, DocumentArrowUpIcon, IdentificationIcon, UserIcon } from '@heroicons/react/24/outline';
import { cx } from '@fmc/knack-ui';
import { useSession } from '../../lib/session';
import { asBool, asText, refName, useList } from '../../lib/records';
import { entityOf, useSchema } from '../../lib/schema';
import { firstName, formatDate, formatDateLong, formatTimeRange, greeting, relative, whenLabel } from '../../lib/format';
import { useTitle } from '../../lib/hooks';
import { Empty, InlineError, Page, Panel, Section, SkeletonRows, StatusPill, TextLink } from '../../components/ui';
import { AppointmentRow, IconBubble, Row, apptEnd } from '../shared/cards';
import { useBookingEnabled } from '../shared/common';
import { nextAppointments, useRefillsByPrescription } from './Pages';

export const PatientHome = () => {
  const { me } = useSession();
  const { data: schema } = useSchema();
  const navigate = useNavigate();
  useTitle('Home');
  const can = (slug: string) => Boolean(entityOf(schema, slug)?.can.read);
  const findDoctor = can('doctor') && Boolean(entityOf(schema, 'doctor')?.listable);

  const appts = useList('appointment', { rows: 500, sort: 'dateTime', order: 'asc', source: 'patient-home' }, can('appointment'));
  const meds = useList('prescription', { rows: 5, sort: entityOf(schema, 'prescription')?.readFields.includes('date') ? 'date' : undefined, order: 'desc', source: 'patient-home' }, can('prescription'));
  const refills = useRefillsByPrescription('patient-home');

  const upcoming = nextAppointments(appts.data?.records ?? []);
  const next = upcoming[0];
  const booking = useBookingEnabled();

  const actions = [
    findDoctor && { label: booking ? 'Find a doctor & book' : 'Find a doctor', icon: IdentificationIcon, to: '/patient/doctors', tone: 'brand' as const },
    can('appointment') && { label: 'My appointments', icon: CalendarDaysIcon, to: '/patient/appointments', tone: 'brand' as const },
    can('prescription') && { label: 'My prescriptions', icon: ClipboardDocumentListIcon, to: '/patient/prescriptions', tone: 'amber' as const },
    can('documents') && { label: entityOf(schema, 'documents')?.can.create ? 'Add a document' : 'My documents', icon: DocumentArrowUpIcon, to: entityOf(schema, 'documents')?.can.create ? '/patient/documents?add=1' : '/patient/documents', tone: 'sky' as const },
  ].filter(Boolean) as Array<{ label: string; icon: typeof IdentificationIcon; to: string; tone: 'brand' | 'sky' | 'amber' }>;

  return (
    <Page>
      <header>
        <p className="text-sm font-medium text-brand-700">{formatDateLong(new Date().toISOString())}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-steel-900 sm:text-3xl">
          {greeting()}, {firstName(me?.user.name ?? '')}
        </h1>
      </header>

      {can('appointment') && (
        <section aria-labelledby="next-appt">
          <h2 id="next-appt" className="sr-only">
            Next appointment
          </h2>
          {appts.isLoading ? (
            <div className="h-40 animate-pulse rounded-3xl bg-brand-100/60" />
          ) : appts.error ? (
            <InlineError error={appts.error} onRetry={() => void appts.refetch()} />
          ) : next ? (
            <button
              type="button"
              onClick={() => navigate(`/patient/appointments?open=${next.id}`)}
              className="group relative w-full overflow-hidden rounded-3xl bg-gradient-to-br from-brand-600 to-brand-800 p-6 text-left text-white shadow-md transition hover:shadow-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-300 sm:p-8"
            >
              <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-white/10" aria-hidden="true" />
              <p className="relative text-sm font-medium uppercase tracking-wide text-brand-100">Your next appointment</p>
              <p className="relative mt-2 text-2xl font-semibold sm:text-3xl">{whenLabel(next.dateTime)}</p>
              <div className="relative mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm text-brand-50">
                {refName(next.doctor) && (
                  <span className="flex items-center gap-1.5">
                    <UserIcon className="h-4 w-4" aria-hidden="true" /> {refName(next.doctor)}
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <ClockIcon className="h-4 w-4" aria-hidden="true" /> {formatTimeRange(next.dateTime, apptEnd(next))} · {relative(next.dateTime)}
                </span>
              </div>
              {asText(next.notes) && <p className="relative mt-3 line-clamp-2 text-sm text-brand-100">{asText(next.notes)}</p>}
              <span className="relative mt-5 inline-flex items-center gap-1 text-sm font-semibold">
                View details <ArrowRightIcon className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
              </span>
            </button>
          ) : (
            <Panel className="flex flex-wrap items-center gap-4 p-6">
              <IconBubble icon={CalendarDaysIcon} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-steel-900">No upcoming appointments</p>
                <p className="text-sm text-steel-500">{booking ? 'Choose a doctor and pick a time that works for you.' : 'When a visit is booked, it shows up here.'}</p>
              </div>
              {booking && findDoctor && (
                <button type="button" onClick={() => navigate('/patient/doctors')} className="shrink-0 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700">
                  Book now
                </button>
              )}
            </Panel>
          )}
        </section>
      )}

      {actions.length > 0 && (
        <nav aria-label="Quick actions" className={cx('grid grid-cols-1 gap-3 sm:grid-cols-2', actions.length >= 3 && 'lg:grid-cols-3', actions.length >= 4 && 'xl:grid-cols-4')}>
          {actions.map((a) => (
            <button
              key={a.to}
              type="button"
              onClick={() => navigate(a.to)}
              className="flex items-center gap-3 rounded-2xl border border-steel-200 bg-white p-4 text-left shadow-sm transition hover:border-brand-300 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <IconBubble icon={a.icon} tone={a.tone} />
              <span className="font-medium text-steel-800">{a.label}</span>
            </button>
          ))}
        </nav>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {can('appointment') && upcoming.length > 1 && (
          <Section title="Coming up" action={<TextLink to="/patient/appointments">See all</TextLink>}>
            <Panel>
              {upcoming.slice(1, 4).map((a) => (
                <AppointmentRow key={a.id} appt={a} onOpen={() => navigate(`/patient/appointments?open=${a.id}`)} />
              ))}
            </Panel>
          </Section>
        )}
        {can('prescription') && (
          <Section title="Recent prescriptions" action={<TextLink to="/patient/prescriptions">See all</TextLink>}>
            {meds.isLoading ? (
              <SkeletonRows rows={2} />
            ) : meds.error ? (
              <InlineError error={meds.error} onRetry={() => void meds.refetch()} />
            ) : meds.data?.records.length ? (
              <Panel>
                {meds.data.records.slice(0, 3).map((m) => {
                  const latest = refills.map.get(m.id)?.[0];
                  return (
                    <Row key={m.id} onClick={() => navigate(`/patient/prescriptions?open=${m.id}`)}>
                      <IconBubble icon={ClipboardDocumentListIcon} tone="amber" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-steel-900">{asText(m.medicationGiven) || 'Prescription'}</p>
                        <p className="truncate text-sm text-steel-500">{[refName(m.doctor), formatDate(m.date)].filter(Boolean).join(' · ')}</p>
                      </div>
                      {latest && <StatusPill value={asBool(latest.yesNo) ? 'Refill approved' : 'Refill requested'} />}
                    </Row>
                  );
                })}
              </Panel>
            ) : (
              <Empty icon={<ClipboardDocumentListIcon className="h-6 w-6" />} title="No prescriptions yet" />
            )}
          </Section>
        )}
      </div>
    </Page>
  );
};

