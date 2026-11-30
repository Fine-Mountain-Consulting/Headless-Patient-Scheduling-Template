/**
 * What the signed-in user may see and do, as the server derived it from the
 * Knack pages. The UI uses it to decide what to offer; the server enforces it
 * regardless, so nothing here is a security boundary.
 */
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export type FieldKind =
  | 'short_text'
  | 'paragraph_text'
  | 'rich_text'
  | 'number'
  | 'currency'
  | 'choice'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'connection'
  | 'file'
  | 'image'
  | 'name'
  | 'email'
  | 'phone'
  | 'address'
  | 'link'
  | 'roles'
  | 'password'
  | 'computed'
  | 'other';

export interface FieldInfo {
  slug: string;
  name: string;
  kind: FieldKind;
  required: boolean;
  readOnly: boolean;
  options?: string[];
  multiple?: boolean;
  /** Entity slug a connection points at. */
  target?: string;
  /** Calendar date field that stores a start AND an end (Knack's "to"). */
  range?: boolean;
}

/** A Knack action link (a row button), and when it shows. */
export interface ActionInfo {
  key: string;
  label: string;
  when: Array<{ field: string; operator: string; value?: unknown }>;
}

export interface EntityInfo {
  slug: string;
  name: string;
  isUser: boolean;
  identifier?: string;
  can: { read: boolean; create: boolean; update: boolean; delete: boolean };
  listable: boolean;
  parents: string[];
  readFields: string[];
  createFields: string[];
  updateFields: string[];
  forcedOnCreate: string[];
  fields: FieldInfo[];
  actions?: ActionInfo[];
}

export interface Schema {
  appName: string;
  timezone: string;
  entities: EntityInfo[];
}

export const useSchema = () =>
  useQuery({
    queryKey: ['schema'],
    queryFn: () => api<Schema>('/schema'),
    staleTime: Infinity,
  });

export const entityOf = (schema: Schema | undefined, slug: string): EntityInfo | undefined =>
  schema?.entities.find((e) => e.slug === slug);

export const fieldOf = (entity: EntityInfo | undefined, slug: string): FieldInfo | undefined =>
  entity?.fields.find((f) => f.slug === slug);

/** System fields Knack maintains. Hidden from generic tables and forms. */
const SYSTEM = new Set(['Record ID', 'Created On', 'Updated On', 'Created By', 'Updated By', 'Owned By']);
export const isSystemField = (f: FieldInfo): boolean => SYSTEM.has(f.name);

/** The connection field on `entity` that points at `parentSlug`, if listable under it. */
export const parentFieldFor = (entity: EntityInfo, parentSlug: string): FieldInfo | undefined =>
  entity.fields.find((f) => f.kind === 'connection' && f.target === parentSlug && entity.parents.includes(f.slug));

/**
 * Calendar range fields of the Patient Scheduling template. The server writes
 * "start/end" to these; until the schema says `range` itself, this list stands in.
 */
const KNOWN_RANGES = new Set(['appointment.dateTime', 'time-off-request.dateTime', 'days-off.dateTime']);
export const isRangeField = (entity: EntityInfo | string, field: FieldInfo): boolean =>
  field.kind === 'datetime' && (field.range === true || KNOWN_RANGES.has(`${typeof entity === 'string' ? entity : entity.slug}.${field.slug}`));

/** The schema's actions on an entity, optionally the one whose label matches. */
export const actionOf = (entity: EntityInfo | undefined, label?: RegExp): ActionInfo | undefined => {
  const list = entity?.actions ?? [];
  return (label ? list.find((a) => label.test(a.label)) : undefined) ?? list[0];
};

const norm = (v: unknown): string[] => {
  if (v === null || v === undefined) return [];
  if (typeof v === 'boolean') return [v ? 'true' : 'false'];
  if (typeof v === 'number') return [String(v)];
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase();
    return t === 'yes' ? ['true'] : t === 'no' ? ['false'] : t ? [t] : [];
  }
  if (Array.isArray(v)) return v.flatMap(norm);
  if (typeof v === 'object') {
    const o = v as { id?: string; identifier?: string; full?: string };
    return [o.id, o.identifier, o.full].filter((x): x is string => typeof x === 'string' && x !== '').map((x) => x.toLowerCase());
  }
  return [];
};

/**
 * Whether a Knack action link's display rules match a record. The server
 * re-checks before running it; this only decides whether to offer the button.
 */
export const actionApplies = (action: ActionInfo, record: Record<string, unknown>): boolean =>
  action.when.every((c) => {
    const have = norm(record[c.field]);
    const want = norm(c.value);
    const blank = have.length === 0;
    switch (c.operator) {
      case 'is blank':
        return blank;
      case 'is not blank':
        return !blank;
      case 'is':
        // A blank yes/no reads as "No".
        return want.length === 0 ? blank : want.some((w) => have.includes(w) || (w === 'false' && have.length === 0));
      case 'is not':
        return want.length === 0 ? !blank : !want.some((w) => have.includes(w) || (w === 'false' && have.length === 0));
      case 'contains':
        return want.every((w) => have.some((h) => h.includes(w)));
      case 'does not contain':
        return !want.some((w) => have.some((h) => h.includes(w)));
      default:
        return true;
    }
  });
