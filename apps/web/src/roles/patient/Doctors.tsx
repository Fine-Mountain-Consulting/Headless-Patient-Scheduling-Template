/**
 * Find a doctor -> doctor details -> book. Mirrors the template's patient
 * pages: a list of every doctor, and a details page with their rates and the
 * booking form.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarDaysIcon, ChevronLeftIcon, IdentificationIcon, MapPinIcon, PhoneIcon } from '@heroicons/react/24/outline';
import { Button, cx, PageHeader, SearchInput, Select } from '@fmc/knack-ui';
import { asAddress, asFile, asName, asText, fileHref, refs, useList, useRecord, type Rec } from '../../lib/records';
import { fieldOf, type EntityInfo } from '../../lib/schema';
import { useDebounced, useTitle } from '../../lib/hooks';
import { FieldValue } from '../../components/fields';
import { Avatar, Empty, InlineError, Page, Panel, Section, SkeletonRows } from '../../components/ui';
import { NotAvailable } from '../shared/EntityPages';
import { useBookingInfo, useEntity } from '../shared/common';

export const personName = (v: unknown): string => asName(v)?.full || asText(v);

/** The doctor's picture through the file proxy, or their initials. */
export const DoctorPhoto = ({ record, name, size = 'lg', source }: { record: Rec; name: string; size?: 'md' | 'lg' | 'xl'; source: string }) => {
  const [failed, setFailed] = useState(false);
  const hasPicture = Boolean(asFile(record.picture)) && !failed;
  const dims = { md: 'h-10 w-10', lg: 'h-14 w-14', xl: 'h-24 w-24' }[size];
  if (!hasPicture) return <Avatar name={name} size={size === 'xl' ? 'xl' : size} className={size === 'xl' ? 'h-24 w-24 text-2xl' : undefined} />;
  return (
    <img
      src={fileHref('doctor', record.id, 'picture', { inline: true, source })}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className={cx('shrink-0 rounded-full bg-steel-100 object-cover', dims)}
    />
  );
};

export const FindDoctor = () => {
  useTitle('Find a doctor');
  const { schema, entity } = useEntity('doctor');
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState('');
  const q = useDebounced(search, 300);
  const list = useList('doctor', { rows: 500, sort: entity?.readFields.includes('name') ? 'name' : undefined, order: 'asc', q, source: 'patient-find-doctor' }, Boolean(entity?.can.read && entity.listable));
  const records = list.data?.records ?? [];
  const specialties = useMemo(() => [...new Set(records.map((r) => asText(r.specialty)).filter(Boolean))].sort(), [records]);
  const shown = specialty ? records.filter((r) => asText(r.specialty) === specialty) : records;
  if (!schema) return null;
  if (!entity?.can.read || !entity.listable) return <NotAvailable />;

  return (
    <Page>
      <PageHeader title="Find a doctor" description="Choose a doctor to see their details, rates and open times." />
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchInput value={search} onChange={setSearch} placeholder="Search by name…" className="sm:max-w-sm sm:flex-1" />
        {specialties.length > 1 && (
          <Select
            aria-label="Specialty"
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
            options={[{ value: '', label: 'Any specialty' }, ...specialties.map((s) => ({ value: s, label: s }))]}
            className="sm:w-56"
          />
        )}
      </div>
      {list.isLoading ? (
        <SkeletonRows rows={4} />
      ) : list.error ? (
        <InlineError error={list.error} onRetry={() => void list.refetch()} />
      ) : shown.length === 0 ? (
        <Empty icon={<IdentificationIcon className="h-6 w-6" />} title={q || specialty ? 'No doctors match' : 'No doctors yet'} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((d) => {
            const name = personName(d.name) || 'Doctor';
            const address = asAddress(d.address)?.full;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => navigate(`/patient/doctors/${d.id}`)}
                className="flex items-start gap-4 rounded-2xl border border-steel-200 bg-white p-4 text-left shadow-sm transition hover:border-brand-400 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <DoctorPhoto record={d} name={name} source="patient-find-doctor" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-steel-900">{name}</p>
                  {asText(d.specialty) && <p className="truncate text-sm text-brand-700">{asText(d.specialty)}</p>}
                  {address && (
                    <p className="mt-1 flex items-start gap-1 text-xs text-steel-500">
                      <MapPinIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span className="line-clamp-2">{address}</span>
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </Page>
  );
};

const usd = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });

export const DoctorDetails = () => {
  const { id = '' } = useParams();
  const { schema, entity } = useEntity('doctor');
  const rates = useEntity('rates').entity;
  const navigate = useNavigate();
  const q = useRecord('doctor', id, 'patient-doctor-details');
  const booking = useBookingInfo();
  const d = q.data?.record;
  const name = personName(d?.name) || 'Doctor';
  useTitle(d ? name : 'Doctor');
  if (!schema) return null;
  if (!entity?.can.read) return <NotAvailable />;

  const bookable = booking.data?.enabled ? booking.data.doctors.some((b) => b.id === id) : false;
  const descField = fieldOf(entity, 'description');
  const skills = refs(d?.skills);

  return (
    <Page className="max-w-4xl">
      <Link to="/patient/doctors" className="inline-flex items-center gap-1 text-sm font-medium text-steel-500 hover:text-steel-800">
        <ChevronLeftIcon className="h-4 w-4" /> Find a doctor
      </Link>
      {q.error && <InlineError error={q.error} onRetry={() => void q.refetch()} />}
      {q.isLoading && <div className="h-48 animate-pulse rounded-2xl bg-steel-100" />}
      {d && (
        <>
          <Panel className="p-6">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <DoctorPhoto record={d} name={name} size="xl" source="patient-doctor-details" />
              <div className="min-w-0 flex-1">
                <h1 className="text-2xl font-semibold tracking-tight text-steel-900">{name}</h1>
                {asText(d.specialty) && <p className="mt-0.5 font-medium text-brand-700">{asText(d.specialty)}</p>}
                <ul className="mt-3 space-y-1.5 text-sm text-steel-600">
                  {asText(d.phone) && (
                    <li className="flex items-center gap-2">
                      <PhoneIcon className="h-4 w-4 text-steel-400" aria-hidden="true" />
                      <a href={`tel:${asText(d.phone).replace(/[^\d+]/g, '')}`} className="hover:underline">
                        {asText(d.phone)}
                      </a>
                    </li>
                  )}
                  {asAddress(d.address)?.full && (
                    <li className="flex items-start gap-2">
                      <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-steel-400" aria-hidden="true" />
                      {asAddress(d.address)?.full}
                    </li>
                  )}
                </ul>
              </div>
              <div className="sm:self-center">
                {booking.isLoading ? null : bookable ? (
                  <Button variant="primary" icon={<CalendarDaysIcon className="h-4 w-4" />} onClick={() => navigate(`/patient/book?doctor=${d.id}`)} className="w-full sm:w-auto">
                    Book appointment
                  </Button>
                ) : (
                  <p className="max-w-[14rem] text-sm text-steel-500">{booking.data?.enabled ? 'Not taking online bookings right now. Call the office to book.' : 'Call the office to book.'}</p>
                )}
              </div>
            </div>
            {skills.length > 0 && (
              <div className="mt-6 border-t border-steel-100 pt-5">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-steel-500">Skills</h2>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {skills.map((s) => (
                    <li key={s.id} className="rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-800 ring-1 ring-brand-100">
                      {s.identifier}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {descField && asText(d.description) && (
              <div className="mt-6 border-t border-steel-100 pt-5">
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-steel-500">About</h2>
                <div className="text-sm text-steel-700">
                  <FieldValue field={descField} value={d.description} entity="doctor" recordId={d.id} />
                </div>
              </div>
            )}
          </Panel>
          {rates?.can.read && <Rates entity={rates} doctorId={d.id} />}
        </>
      )}
    </Page>
  );
};

/** The doctor's rates: under the doctor if the role's page lists them that way, else filtered. */
export const Rates = ({ entity, doctorId }: { entity: EntityInfo; doctorId: string }) => {
  const viaParent = entity.parents.includes('doctor');
  const canFilter = entity.listable && entity.readFields.includes('doctor');
  const list = useList(
    'rates',
    viaParent ? { rows: 100, parent: { field: 'doctor', id: doctorId }, source: 'doctor-rates' } : { rows: 100, filters: [{ field: 'doctor', operator: 'is', value: doctorId }], source: 'doctor-rates' },
    viaParent || canFilter,
  );
  if (!viaParent && !canFilter) return null;
  const records = list.data?.records ?? [];
  return (
    <Section title="Rates">
      {list.isLoading ? (
        <SkeletonRows rows={2} />
      ) : list.error ? (
        <InlineError error={list.error} onRetry={() => void list.refetch()} />
      ) : records.length === 0 ? (
        <Empty title="No rates listed">Ask the office about costs for your visit.</Empty>
      ) : (
        <Panel as="ul">
          {records.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-4 border-b border-steel-100 px-5 py-3.5 last:border-b-0">
              <span className="text-sm font-medium text-steel-900">{asText(r.ratesName) || 'Rate'}</span>
              <span className="text-sm font-semibold tabular-nums text-steel-900">{typeof r.price === 'number' ? usd.format(r.price) : asText(r.price) || '—'}</span>
            </li>
          ))}
        </Panel>
      )}
    </Section>
  );
};
