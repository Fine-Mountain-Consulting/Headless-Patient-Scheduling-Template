/**
 * The doctor's own Doctor record: what patients see on "Find a doctor".
 * Fields offered are whatever the template's "My Profile" form allows.
 */
import { useState } from 'react';
import { PencilSquareIcon } from '@heroicons/react/24/outline';
import { Button, PageHeader } from '@fmc/knack-ui';
import { useSession } from '../../lib/session';
import { asText, refs, useRecord, useUpdate } from '../../lib/records';
import { useTitle } from '../../lib/hooks';
import { RecordFields, RecordForm } from '../../components/fields';
import { InlineError, Page, Panel, useToast } from '../../components/ui';
import { useEntity, useMyRecordId } from '../shared/common';
import { AccountSettings } from '../shared/Account';
import { NotAvailable } from '../shared/EntityPages';
import { DoctorPhoto, personName } from '../patient/Doctors';

const PROFILE_FIELDS = ['name', 'specialty', 'phone', 'address', 'skills', 'picture', 'description'];

export const DoctorProfile = () => {
  useTitle('My profile');
  const { me } = useSession();
  const { schema, entity } = useEntity('doctor');
  const myId = useMyRecordId('doctor');
  const q = useRecord('doctor', entity?.can.read ? myId : null, 'doctor-profile');
  const update = useUpdate('doctor');
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const d = q.data?.record;
  if (!schema) return null;
  if (!entity?.can.read || !myId) return <NotAvailable />;
  const name = personName(d?.name) || me?.user.name || '';
  const canEdit = Boolean(q.data?.can.update && PROFILE_FIELDS.some((f) => entity.updateFields.includes(f)));

  return (
    <Page className="max-w-4xl">
      <PageHeader
        title="My profile"
        description="What patients see when they choose a doctor."
        actions={
          canEdit &&
          !editing && (
            <Button variant="secondary" icon={<PencilSquareIcon className="h-4 w-4" />} onClick={() => setEditing(true)}>
              Edit profile
            </Button>
          )
        }
      />
      {q.error && <InlineError error={q.error} onRetry={() => void q.refetch()} />}
      {q.isLoading && <div className="h-48 animate-pulse rounded-2xl bg-steel-100" />}
      {d && (
        <Panel className="p-6">
          <div className="flex items-center gap-4">
            <DoctorPhoto record={d} name={name} size="xl" source="doctor-profile" />
            <div className="min-w-0">
              <p className="truncate text-xl font-semibold text-steel-900">{name}</p>
              {asText(d.specialty) && <p className="text-sm font-medium text-brand-700">{asText(d.specialty)}</p>}
              {refs(d.skills).length > 0 && <p className="mt-1 text-sm text-steel-500">{refs(d.skills).map((s) => s.identifier).join(' · ')}</p>}
            </div>
          </div>
          <div className="mt-6 border-t border-steel-100 pt-6">
            {editing ? (
              <RecordForm
                entity={entity}
                mode="update"
                record={d}
                fields={PROFILE_FIELDS}
                labels={{ skills: 'Skills', picture: 'Picture' }}
                onCancel={() => setEditing(false)}
                onSubmit={async (values) => {
                  await update.mutateAsync({ id: d.id, values, source: 'doctor-profile' });
                  toast('Profile saved');
                  setEditing(false);
                }}
              />
            ) : (
              <RecordFields entity={entity} record={d} exclude={['name', 'picture', 'availableDays', 'dayStarts', 'dayEnds', 'appointmentLength', 'onlineBooking']} />
            )}
          </div>
        </Panel>
      )}
      <AccountSettings source="doctor-account" />
    </Page>
  );
};
