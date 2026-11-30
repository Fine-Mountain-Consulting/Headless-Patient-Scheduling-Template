/**
 * Small pieces shared by the patient and doctor screens.
 */
import { useMemo, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { cx } from '@fmc/knack-ui';
import { api } from '../../lib/api';
import { useSession } from '../../lib/session';
import { asText, type Rec } from '../../lib/records';
import { timezone } from '../../lib/format';
import { entityOf, useSchema } from '../../lib/schema';
import { Panel, SkeletonRows } from '../../components/ui';

/** Opens the drawer named in ?open=… and keeps the URL in step. */
export const useOpenParam = (key = 'open') => {
  const [params, setParams] = useSearchParams();
  const id = params.get(key);
  const set = (next: string | null) =>
    setParams(
      (p) => {
        const q = new URLSearchParams(p);
        if (next) q.set(key, next);
        else q.delete(key);
        return q;
      },
      { replace: true },
    );
  return [id, set] as const;
};

export const Segmented = <T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: Array<{ id: T; label: string; count?: number }>; label?: string }) => (
  <div role="tablist" aria-label={label} className="inline-flex max-w-full overflow-x-auto rounded-xl bg-steel-100 p-1">
    {options.map((o) => (
      <button
        key={o.id}
        role="tab"
        type="button"
        aria-selected={value === o.id}
        onClick={() => onChange(o.id)}
        className={cx('whitespace-nowrap rounded-lg px-4 py-1.5 text-sm font-medium transition', value === o.id ? 'bg-white text-steel-900 shadow-sm' : 'text-steel-600 hover:text-steel-900')}
      >
        {o.label}
        {o.count !== undefined && <span className="ml-1.5 text-steel-400">{o.count}</span>}
      </button>
    ))}
  </div>
);

export const DetailList = ({ items }: { items: Array<[string, ReactNode]> }) => (
  <dl className="divide-y divide-steel-100 rounded-xl border border-steel-200">
    {items
      .filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== false)
      .map(([k, v]) => (
        <div key={k} className="grid grid-cols-3 gap-4 px-4 py-3">
          <dt className="text-sm text-steel-500">{k}</dt>
          <dd className="col-span-2 whitespace-pre-line text-sm text-steel-900">{v}</dd>
        </div>
      ))}
  </dl>
);

export const GroupedByMonth = ({ records, dateKey, render }: { records: Rec[]; dateKey: string; render: (r: Rec) => ReactNode }) => {
  const groups = useMemo(() => {
    const map = new Map<string, Rec[]>();
    for (const r of records) {
      const v = asText(r[dateKey]);
      const label = v ? new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: /^\d{4}-\d{2}-\d{2}$/.test(v) ? 'UTC' : timezone() }).format(new Date(v)) : 'No date';
      map.set(label, [...(map.get(label) ?? []), r]);
    }
    return [...map.entries()];
  }, [records, dateKey]);
  return (
    <div className="space-y-6">
      {groups.map(([label, rows]) => (
        <section key={label} aria-label={label}>
          <h2 className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-steel-500">{label}</h2>
          <Panel>{rows.map(render)}</Panel>
        </section>
      ))}
    </div>
  );
};

export const Loading = ({ rows = 4 }: { rows?: number }) => <SkeletonRows rows={rows} />;

/** Schema and one entity of it. */
export const useEntity = (slug: string) => {
  const { data: schema } = useSchema();
  return { schema, entity: entityOf(schema, slug) };
};

/** The signed-in user's own record id in a role table ('doctor', 'patient'). */
export const useMyRecordId = (roleSlug: string): string | null => {
  const { me } = useSession();
  return me?.roles.find((r) => r.slug === roleSlug)?.recordId ?? null;
};

export interface BookingDoctor {
  id: string;
  name: string;
  specialty: string | null;
  hours: { days: number[]; start: number; end: number; length: number };
}
export interface BookingInfo {
  enabled: boolean;
  doctors: BookingDoctor[];
  timezone: string;
  horizonDays: number;
  leadMinutes: number;
  reasonRequired: boolean;
}

export const useBookingInfo = () => useQuery({ queryKey: ['booking'], queryFn: () => api<BookingInfo>('/booking'), staleTime: 60_000 });

/** Whether this user can book online (a Knack booking form on the doctor's page). */
export const useBookingEnabled = (): boolean => Boolean(useBookingInfo().data?.enabled);

export const singular = (name: string) => name.replace(/ies$/, 'y').replace(/s$/, '');
