/**
 * A doctor's prescriptions and the refill requests on them. Approving a
 * refill is the template's "Approve request" action link: the server marks
 * the request approved and inserts the new prescription.
 */
import { useMemo, useState } from 'react';
import { ArrowPathIcon, CheckIcon, ClipboardDocumentListIcon, PlusIcon } from '@heroicons/react/24/outline';
import { Button, PageHeader, SearchInput } from '@fmc/knack-ui';
import { asBool, asText, refId, refName, useCreate, useList, useRunAction, type Rec } from '../../lib/records';
import { actionApplies, actionOf, type EntityInfo } from '../../lib/schema';
import { formatDate, todayKey } from '../../lib/format';
import { useTitle } from '../../lib/hooks';
import { RecordForm } from '../../components/fields';
import { CreateDrawer, RecordDrawer } from '../../components/RecordDrawer';
import { Empty, InlineError, Page, Panel, SkeletonRows, StatusPill, useToast } from '../../components/ui';
import { IconBubble, Row } from '../shared/cards';
import { DetailList, Segmented, useEntity, useOpenParam } from '../shared/common';
import { NotAvailable } from '../shared/EntityPages';

export const PrescriptionRow = ({ r, onOpen, showPatient = true }: { r: Rec; onOpen: () => void; showPatient?: boolean }) => (
  <Row onClick={onOpen}>
    <IconBubble icon={ClipboardDocumentListIcon} tone="amber" />
    <div className="min-w-0 flex-1">
      <p className="truncate font-medium text-steel-900">
        {asText(r.medicationGiven) || 'Prescription'}
        {asText(r.quantity) && <span className="font-normal text-steel-500"> · Qty {asText(r.quantity)}</span>}
      </p>
      <p className="truncate text-sm text-steel-500">
        {[showPatient && refName(r.patient), formatDate(r.date), refName(r.appointment) && `Visit: ${refName(r.appointment)}`].filter(Boolean).join(' · ')}
      </p>
    </div>
  </Row>
);

export const PrescriptionDrawer = ({ entity, id, onClose }: { entity: EntityInfo; id: string | null; onClose: () => void }) => (
  <RecordDrawer
    entity={entity}
    id={id}
    onClose={onClose}
    source="doctor-prescriptions"
    title={(r) => asText(r.medicationGiven) || 'Prescription'}
    editFields={['medicationGiven', 'quantity', 'notes']}
    renderBody={(r) => (
      <DetailList
        items={[
          ['Medication', asText(r.medicationGiven)],
          ['Quantity', asText(r.quantity)],
          ['Patient', refName(r.patient)],
          ['Appointment', refName(r.appointment)],
          ['Date', formatDate(r.date)],
          ['Doctor', refName(r.doctor)],
          ['Notes', asText(r.notes)],
        ]}
      />
    )}
  />
);

export const DoctorPrescriptions = () => {
  useTitle('My prescriptions');
  const { schema, entity } = useEntity('prescription');
  const [openId, setOpen] = useOpenParam();
  const [adding, setAdding] = useOpenParam('new');
  const [search, setSearch] = useState('');
  const create = useCreate('prescription');
  const toast = useToast();
  const list = useList('prescription', { rows: 1000, sort: entity?.readFields.includes('date') ? 'date' : undefined, order: 'desc', source: 'doctor-prescriptions' }, Boolean(entity?.can.read && entity.listable));
  const records = list.data?.records ?? [];
  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return s ? records.filter((r) => `${asText(r.medicationGiven)} ${refName(r.patient)}`.toLowerCase().includes(s)) : records;
  }, [records, search]);
  if (!schema) return null;
  if (!entity?.can.read || !entity.listable) return <NotAvailable />;
  const canCreate = entity.can.create && entity.createFields.includes('medicationGiven');

  return (
    <Page>
      <PageHeader
        title="My prescriptions"
        description="Prescriptions you’ve written, including refills you approved."
        actions={
          canCreate && (
            <Button variant="primary" icon={<PlusIcon className="h-4 w-4" />} onClick={() => setAdding('1')}>
              New prescription
            </Button>
          )
        }
      />
      {records.length > 8 && <SearchInput value={search} onChange={setSearch} placeholder="Search medication or patient…" className="max-w-md" />}
      {list.isLoading ? (
        <SkeletonRows rows={4} />
      ) : list.error ? (
        <InlineError error={list.error} onRetry={() => void list.refetch()} />
      ) : shown.length === 0 ? (
        <Empty icon={<ClipboardDocumentListIcon className="h-6 w-6" />} title={search ? 'No prescriptions match' : 'No prescriptions yet'} />
      ) : (
        <Panel>
          {shown.map((r) => (
            <PrescriptionRow key={r.id} r={r} onOpen={() => setOpen(r.id)} />
          ))}
        </Panel>
      )}
      <PrescriptionDrawer entity={entity} id={openId} onClose={() => setOpen(null)} />
      {canCreate && (
        <CreateDrawer open={Boolean(adding)} onClose={() => setAdding(null)} title="New prescription">
          <RecordForm
            entity={entity}
            mode="create"
            fields={['medicationGiven', 'patient', 'appointment', 'date', 'quantity', 'notes']}
            defaults={{ date: todayKey() }}
            submitLabel="Save prescription"
            onCancel={() => setAdding(null)}
            onSubmit={async (values) => {
              await create.mutateAsync({ values, source: 'doctor-prescriptions' });
              toast('Prescription saved');
              setAdding(null);
            }}
          />
        </CreateDrawer>
      )}
    </Page>
  );
};

// ── Refill requests ───────────────────────────────────────────────────────

const REFILL = 'prescription-refill-request';

export const RefillRequests = () => {
  useTitle('Refill requests');
  const { schema, entity } = useEntity(REFILL);
  const rx = useEntity('prescription').entity;
  const [tab, setTab] = useState<'pending' | 'approved'>('pending');
  const [openId, setOpen] = useOpenParam();
  const list = useList(REFILL, { rows: 1000, sort: entity?.readFields.includes('date') ? 'date' : undefined, order: 'desc', source: 'doctor-refills' }, Boolean(entity?.can.read && entity.listable));
  // The patient is on the prescription, not the request: one list of the doctor's prescriptions maps them.
  const prescriptions = useList('prescription', { rows: 1000, source: 'doctor-refills' }, Boolean(rx?.can.read && rx.listable));
  const byId = useMemo(() => new Map((prescriptions.data?.records ?? []).map((p) => [p.id, p])), [prescriptions.data]);
  const records = list.data?.records ?? [];
  const pending = records.filter((r) => !asBool(r.yesNo));
  const approved = records.filter((r) => asBool(r.yesNo));
  const shown = tab === 'pending' ? pending : approved;
  if (!schema) return null;
  if (!entity?.can.read || !entity.listable) return <NotAvailable />;
  const action = actionOf(entity, /approve/i);
  const prescriptionOf = (r: Rec) => byId.get(refId(r.prescription) ?? '');

  return (
    <Page>
      <PageHeader title="Prescription refill requests" description="Patients asking to refill prescriptions you wrote. Approving one adds a new prescription." />
      <Segmented
        label="Refill requests"
        value={tab}
        onChange={setTab}
        options={[
          { id: 'pending', label: 'Pending', count: pending.length },
          { id: 'approved', label: 'Approved', count: approved.length },
        ]}
      />
      {list.isLoading ? (
        <SkeletonRows rows={4} />
      ) : list.error ? (
        <InlineError error={list.error} onRetry={() => void list.refetch()} />
      ) : shown.length === 0 ? (
        <Empty icon={<ArrowPathIcon className="h-6 w-6" />} title={tab === 'pending' ? 'No pending refill requests' : 'No approved requests yet'} />
      ) : (
        <Panel>
          {shown.map((r) => {
            const p = prescriptionOf(r);
            return (
              <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-steel-100 px-4 py-3.5 last:border-b-0 sm:px-5">
                <button type="button" onClick={() => setOpen(r.id)} className="flex min-w-0 flex-1 items-center gap-4 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
                  <IconBubble icon={ArrowPathIcon} tone="amber" />
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-steel-900">{asText(p?.medicationGiven) || refName(r.prescription) || 'Prescription'}</span>
                    <span className="block truncate text-sm text-steel-500">{[refName(p?.patient), formatDate(r.date) && `Requested ${formatDate(r.date)}`].filter(Boolean).join(' · ')}</span>
                  </span>
                </button>
                <StatusPill value={asBool(r.yesNo) ? 'Approved' : 'Pending'} />
                {action && !asBool(r.yesNo) && actionApplies(action, r) && <ApproveButton id={r.id} actionKey={action.key} label={action.label} />}
              </div>
            );
          })}
        </Panel>
      )}
      <RecordDrawer
        entity={entity}
        id={openId}
        onClose={() => setOpen(null)}
        source="doctor-refills"
        hideActions
        title={(r) => asText(prescriptionOf(r)?.medicationGiven) || refName(r.prescription) || 'Refill request'}
        renderBody={(r) => {
          const p = prescriptionOf(r);
          return (
            <div className="space-y-5">
              <DetailList
                items={[
                  ['Status', <StatusPill key="s" value={asBool(r.yesNo) ? 'Approved' : 'Pending'} />],
                  ['Requested', formatDate(r.date)],
                  ['Prescription', asText(p?.medicationGiven) || refName(r.prescription)],
                  ['Quantity', asText(p?.quantity)],
                  ['Patient', refName(p?.patient)],
                  ['Original date', formatDate(p?.date)],
                ]}
              />
              {action && !asBool(r.yesNo) && actionApplies(action, r) && <ApproveButton id={r.id} actionKey={action.key} label={action.label} />}
            </div>
          );
        }}
      />
    </Page>
  );
};

const ApproveButton = ({ id, actionKey, label }: { id: string; actionKey: string; label: string }) => {
  const run = useRunAction(REFILL);
  const toast = useToast();
  return (
    <Button
      size="sm"
      variant="primary"
      icon={<CheckIcon className="h-4 w-4" />}
      loading={run.isPending}
      onClick={async () => {
        try {
          const res = await run.mutateAsync({ id, key: actionKey });
          toast(res.created.length ? 'Approved. A new prescription was added.' : 'Request approved');
        } catch (e) {
          toast((e as Error).message, 'error');
        }
      }}
    >
      {label}
    </Button>
  );
};
