/**
 * Account settings: the signed-in user's Knack account (name, email), as the
 * template's "Account Settings" page allows. Passwords never pass through
 * this app; changing one uses Knack's own reset flow.
 */
import { KeyIcon } from '@heroicons/react/24/outline';
import { useConfig } from '../../lib/config';
import { useList, useUpdate } from '../../lib/records';
import { RecordForm } from '../../components/fields';
import { Panel, Section, SkeletonRows, InlineError, useToast } from '../../components/ui';
import { useEntity } from './common';

export const AccountSettings = ({ source }: { source: string }) => {
  const { entity } = useEntity('accounts');
  const config = useConfig();
  const toast = useToast();
  const editable = Boolean(entity?.can.update && entity.updateFields.length);
  const self = useList('accounts', { rows: 1, source }, Boolean(entity?.can.read && editable));
  const update = useUpdate('accounts');
  const record = self.data?.records[0];
  const reset = config.data?.passwordResetUrl;
  if (!editable && !reset) return null;

  return (
    <Section title="Account settings" description="How you sign in.">
      <Panel className="space-y-5 p-6">
        {editable &&
          entity &&
          (self.isLoading ? (
            <SkeletonRows rows={1} />
          ) : self.error ? (
            <InlineError error={self.error} onRetry={() => void self.refetch()} />
          ) : record ? (
            <RecordForm
              entity={entity}
              mode="update"
              record={record}
              submitLabel="Save account"
              onSubmit={async (values) => {
                await update.mutateAsync({ id: record.id, values, source });
                toast('Account saved. Use your new email the next time you sign in.');
              }}
            />
          ) : null)}
        {reset && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-steel-100 pt-4 first:border-t-0 first:pt-0">
            <p className="flex items-center gap-2 text-sm text-steel-600">
              <KeyIcon className="h-4 w-4 text-steel-400" aria-hidden="true" /> Passwords are changed through a secure email link.
            </p>
            <a href={reset} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-700 hover:underline">
              Change password
            </a>
          </div>
        )}
      </Panel>
    </Section>
  );
};
