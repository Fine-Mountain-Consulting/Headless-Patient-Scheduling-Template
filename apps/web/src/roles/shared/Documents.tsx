/**
 * Documents, for patients (prescribing doctor shown) and doctors (patient
 * shown). The server scopes the list to the signed-in user's own documents
 * and fills their own connection on create.
 */
import { PlusIcon } from '@heroicons/react/24/outline';
import { Button, PageHeader } from '../../ui';
import { asText, useCreate } from '../../lib/records';
import { todayKey } from '../../lib/format';
import { useTitle } from '../../lib/hooks';
import { EntityTable } from '../../components/EntityTable';
import { RecordForm } from '../../components/fields';
import { CreateDrawer, RecordDrawer } from '../../components/RecordDrawer';
import { Page, useToast } from '../../components/ui';
import { useEntity, useOpenParam } from './common';
import { NotAvailable } from './EntityPages';

export const DocumentsPage = ({ counterpart, source, description }: { counterpart: 'prescribingDoctor' | 'patient'; source: string; description: string }) => {
  useTitle('My documents');
  const { schema, entity } = useEntity('documents');
  const [openId, setOpen] = useOpenParam();
  const [adding, setAdding] = useOpenParam('add');
  const create = useCreate('documents');
  const toast = useToast();
  if (!schema) return null;
  if (!entity?.can.read) return <NotAvailable />;
  const canAdd = entity.can.create && entity.createFields.includes('file');

  return (
    <Page>
      <PageHeader
        title="My documents"
        description={description}
        actions={
          canAdd && (
            <Button variant="primary" icon={<PlusIcon className="h-4 w-4" />} onClick={() => setAdding('1')}>
              Add document
            </Button>
          )
        }
      />
      <EntityTable
        entity={entity}
        columns={['name', 'file', counterpart, 'dateTime'].filter((c) => entity.readFields.includes(c))}
        defaultSort={entity.readFields.includes('dateTime') ? { field: 'dateTime', order: 'desc' } : undefined}
        onOpen={(r) => setOpen(r.id)}
        emptyTitle="No documents yet"
        emptyDescription="Documents you add, or that are shared with you, appear here."
        source={source}
      />
      <RecordDrawer entity={entity} id={openId} onClose={() => setOpen(null)} source={source} title={(r) => asText(r.name) || 'Document'} />
      <CreateDrawer open={Boolean(adding)} onClose={() => setAdding(null)} title="Add a document" description="Files are stored securely. Up to 20 MB.">
        <RecordForm
          entity={entity}
          mode="create"
          fields={['name', 'file', counterpart, 'dateTime']}
          labels={{ name: 'Document name', prescribingDoctor: 'Prescribing doctor', dateTime: 'Date' }}
          defaults={{ dateTime: todayKey() }}
          submitLabel="Add document"
          onCancel={() => setAdding(null)}
          onSubmit={async (values) => {
            await create.mutateAsync({ values, source });
            toast('Document added');
            setAdding(null);
          }}
        />
      </CreateDrawer>
    </Page>
  );
};
