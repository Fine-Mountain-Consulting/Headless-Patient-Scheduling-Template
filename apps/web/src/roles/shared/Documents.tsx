/**
 * Documents, for patients (prescribing doctor shown) and doctors (patient
 * shown). The server scopes the list to the signed-in user's own documents
 * and fills their own connection on create.
 */
import { useState } from 'react';
import { ArrowDownTrayIcon, DocumentIcon, DocumentTextIcon, PhotoIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { Button, ConfirmDialog, PageHeader } from '@fmc/knack-ui';
import { asFile, asText, fileHref, refName, useCreate, useDelete, useList, type Rec } from '../../lib/records';
import { fileSize, formatDate, todayKey } from '../../lib/format';
import { useTitle } from '../../lib/hooks';
import { RecordForm } from '../../components/fields';
import { CreateDrawer, RecordDrawer } from '../../components/RecordDrawer';
import { Empty, InlineError, Page, useToast } from '../../components/ui';
import { IconBubble } from './cards';
import { Loading, useEntity, useOpenParam } from './common';
import { NotAvailable } from './EntityPages';

const docIcon = (type: string | null | undefined) => (type?.startsWith('image/') ? PhotoIcon : type === 'application/pdf' ? DocumentTextIcon : DocumentIcon);

export const DocumentsPage = ({ counterpart, source, description }: { counterpart: 'prescribingDoctor' | 'patient'; source: string; description: string }) => {
  useTitle('My documents');
  const { schema, entity } = useEntity('documents');
  const [openId, setOpen] = useOpenParam();
  const [adding, setAdding] = useOpenParam('add');
  const [deleting, setDeleting] = useState<Rec | null>(null);
  const create = useCreate('documents');
  const del = useDelete('documents');
  const toast = useToast();
  const list = useList('documents', { rows: 500, sort: entity?.readFields.includes('dateTime') ? 'dateTime' : undefined, order: 'desc', source }, Boolean(entity?.can.read));
  if (!schema) return null;
  if (!entity?.can.read) return <NotAvailable />;
  const records = list.data?.records ?? [];
  const counterpartLabel = counterpart === 'patient' ? 'Patient' : 'Prescribing doctor';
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
      {list.isLoading ? (
        <Loading />
      ) : list.error ? (
        <InlineError error={list.error} onRetry={() => void list.refetch()} />
      ) : records.length === 0 ? (
        <Empty icon={<DocumentIcon className="h-6 w-6" />} title="No documents yet" action={canAdd && <Button variant="primary" onClick={() => setAdding('1')}>Add a document</Button>}>
          Documents you add, or that are shared with you, appear here.
        </Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {records.map((d) => {
            const f = asFile(d.file);
            const Icon = docIcon(f?.type);
            const who = refName(d[counterpart]);
            return (
              <div key={d.id} className="flex flex-col rounded-2xl border border-steel-200 bg-white p-4 shadow-sm">
                <button type="button" onClick={() => setOpen(d.id)} className="flex items-start gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
                  <IconBubble icon={Icon} tone="sky" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-steel-900">{asText(d.name) || f?.filename || 'Document'}</p>
                    <p className="truncate text-sm text-steel-500">{who ? `${counterpartLabel}: ${who}` : f?.filename}</p>
                  </div>
                </button>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-steel-100 pt-3 text-xs text-steel-500">
                  <span className="truncate">
                    {formatDate(d.dateTime)}
                    {f?.size ? ` · ${fileSize(f.size)}` : ''}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {f && (
                      <a href={fileHref('documents', d.id, 'file', { source })} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium text-brand-700 hover:bg-brand-50">
                        <ArrowDownTrayIcon className="h-4 w-4" aria-hidden="true" /> Download
                      </a>
                    )}
                    {entity.can.delete && (
                      <button
                        type="button"
                        onClick={() => setDeleting(d)}
                        className="rounded-lg p-1.5 text-steel-400 hover:bg-red-50 hover:text-red-700"
                        aria-label={`Delete ${asText(d.name) || 'document'}`}
                      >
                        <TrashIcon className="h-4 w-4" />
                      </button>
                    )}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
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
      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        destructive
        title={`Delete ${asText(deleting?.name) || 'this document'}?`}
        message="The file is removed for everyone who could see it. This can’t be undone."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await del.mutateAsync({ id: deleting.id, source });
            toast('Document deleted');
          } catch (e) {
            toast((e as Error).message, 'error');
          }
          setDeleting(null);
        }}
      />
    </Page>
  );
};
