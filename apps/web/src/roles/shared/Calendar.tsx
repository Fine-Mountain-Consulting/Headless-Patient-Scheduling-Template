/**
 * Month / week / day calendar for appointments with a start AND an end.
 *
 * Everything is laid out in the PRACTICE's time zone (see lib/format), so a
 * doctor travelling still sees the 9:00 AM visit at 9:00 AM. The month view
 * is the shared UI month grid (src/ui); week and day are a time grid drawn here.
 */
import { useMemo } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { cx, MonthCalendar, type CalendarEvent } from '../../ui';
import { addDays, dayKey, formatTime, timezone, todayKey } from '../../lib/format';
import { zoned } from '../../../../../packages/core/src/booking/slots';

export type CalendarView = 'month' | 'week' | 'day';
type Tone = NonNullable<CalendarEvent['tone']>;

export interface TimedEvent {
  id: string;
  /** ISO instant. */
  start: string;
  /** ISO instant; missing = 30 minutes. */
  end?: string;
  label: string;
  sublabel?: string;
  tone?: Tone;
}

const TONE_CLASSES: Record<Tone, string> = {
  neutral: 'border-steel-300 bg-steel-50 text-steel-800',
  info: 'border-brand-300 bg-brand-50 text-brand-900',
  success: 'border-green-300 bg-green-50 text-green-900',
  warning: 'border-amber-300 bg-amber-50 text-amber-900',
  danger: 'border-red-300 bg-red-50 text-red-900 line-through',
};

const fmtDay = (ymd: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, { ...opts, timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`));
const weekdayOf = (ymd: string) => new Date(`${ymd}T12:00:00Z`).getUTCDay();
/** Weeks start Monday, like the month grid. */
const weekStart = (ymd: string) => addDays(ymd, -((weekdayOf(ymd) + 6) % 7));
const ymdToLocalDate = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
const localDateToYmd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shiftMonth = (ymd: string, n: number) => {
  const d = new Date(`${ymd.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

export const ScheduleCalendar = ({
  view,
  onViewChange,
  date,
  onDateChange,
  events,
  onEventClick,
  loading,
}: {
  view: CalendarView;
  onViewChange: (v: CalendarView) => void;
  /** YYYY-MM-DD in the practice's zone. */
  date: string;
  onDateChange: (ymd: string) => void;
  events: TimedEvent[];
  onEventClick?: (id: string) => void;
  loading?: boolean;
}) => {
  const step = (n: number) => onDateChange(view === 'month' ? shiftMonth(date, n) : addDays(date, n * (view === 'week' ? 7 : 1)));
  const days = view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i)) : [date];
  const title =
    view === 'month'
      ? fmtDay(date, { month: 'long', year: 'numeric' })
      : view === 'week'
        ? `${fmtDay(days[0]!, { month: 'short', day: 'numeric' })} – ${fmtDay(days[6]!, { month: 'short', day: 'numeric', year: 'numeric' })}`
        : fmtDay(date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

  const monthEvents = useMemo<CalendarEvent[]>(
    () => events.map((e) => ({ id: e.id, date: dayKey(e.start), label: `${formatTime(e.start)} ${e.label}`, tone: e.tone })),
    [events],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          {view !== 'month' && (
            <>
              <button type="button" onClick={() => step(-1)} className="rounded-lg p-2 text-steel-600 hover:bg-steel-100" aria-label={`Previous ${view}`}>
                <ChevronLeftIcon className="h-5 w-5" />
              </button>
              <button type="button" onClick={() => step(1)} className="rounded-lg p-2 text-steel-600 hover:bg-steel-100" aria-label={`Next ${view}`}>
                <ChevronRightIcon className="h-5 w-5" />
              </button>
            </>
          )}
          <button type="button" onClick={() => onDateChange(todayKey())} className="rounded-lg border border-steel-300 bg-white px-3 py-1.5 text-sm font-medium text-steel-700 hover:bg-steel-50">
            Today
          </button>
          {view !== 'month' && (
            <h2 className="ml-2 text-base font-semibold text-steel-900" aria-live="polite">
              {title}
            </h2>
          )}
        </div>
        <div role="tablist" aria-label="Calendar view" className="inline-flex rounded-xl bg-steel-100 p-1">
          {(['month', 'week', 'day'] as const).map((v) => (
            <button
              key={v}
              role="tab"
              type="button"
              aria-selected={view === v}
              onClick={() => onViewChange(v)}
              className={cx('rounded-lg px-3 py-1.5 text-sm font-medium capitalize', view === v ? 'bg-white text-steel-900 shadow-sm' : 'text-steel-600 hover:text-steel-900')}
            >
              {v}
            </button>
          ))}
        </div>
      </div>
      {view === 'month' ? (
        <MonthCalendar
          month={ymdToLocalDate(date)}
          onMonthChange={(m) => onDateChange(localDateToYmd(m))}
          events={monthEvents}
          loading={loading}
          onEventClick={(e) => onEventClick?.(e.id)}
          onDayClick={(d) => {
            onDateChange(d);
            onViewChange('day');
          }}
        />
      ) : (
        <TimeGrid days={days} events={events} onEventClick={onEventClick} onDayClick={(d) => { onDateChange(d); onViewChange('day'); }} loading={loading} />
      )}
    </div>
  );
};

const PX_PER_MIN = 1.1;

const TimeGrid = ({
  days,
  events,
  onEventClick,
  onDayClick,
  loading,
}: {
  days: string[];
  events: TimedEvent[];
  onEventClick?: (id: string) => void;
  onDayClick: (ymd: string) => void;
  loading?: boolean;
}) => {
  const tz = timezone();
  const today = todayKey();

  /** Per day: events with their minutes and lane. */
  const placed = useMemo(() => {
    const out = new Map<string, Array<TimedEvent & { from: number; to: number; lane: number; lanes: number }>>();
    for (const d of days) {
      const list = events
        .filter((e) => dayKey(e.start) === d)
        .map((e) => {
          const startMs = new Date(e.start).getTime();
          const endMs = e.end ? new Date(e.end).getTime() : startMs + 30 * 60_000;
          const from = zoned(startMs, tz).minutes;
          const endZ = zoned(Math.max(endMs, startMs + 15 * 60_000), tz);
          const to = endZ.ymd === d ? Math.max(endZ.minutes, from + 15) : 24 * 60;
          return { ...e, from, to, lane: 0, lanes: 1 };
        })
        .sort((a, b) => a.from - b.from || b.to - a.to);
      // Greedy lanes; every event in an overlapping cluster shares the cluster's lane count.
      const laneEnds: number[] = [];
      let cluster: typeof list = [];
      let clusterEnd = -1;
      const flush = () => {
        const n = Math.max(1, ...cluster.map((c) => c.lane + 1));
        for (const c of cluster) c.lanes = n;
        cluster = [];
        laneEnds.length = 0;
      };
      for (const e of list) {
        if (e.from >= clusterEnd) flush();
        let lane = laneEnds.findIndex((end) => end <= e.from);
        if (lane === -1) lane = laneEnds.length;
        laneEnds[lane] = e.to;
        e.lane = lane;
        cluster.push(e);
        clusterEnd = Math.max(clusterEnd, e.to);
      }
      flush();
      out.set(d, list);
    }
    return out;
  }, [days, events, tz]);

  const all = [...placed.values()].flat();
  const startHour = Math.min(7, ...all.map((e) => Math.floor(e.from / 60)));
  const endHour = Math.max(19, ...all.map((e) => Math.ceil(e.to / 60)));
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const height = (endHour - startHour) * 60 * PX_PER_MIN;
  const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;

  return (
    <div className={cx('overflow-x-auto rounded-2xl border border-steel-200 bg-white shadow-sm', loading && 'animate-pulse')}>
      <div style={{ minWidth: days.length > 1 ? 720 : undefined }}>
        <div className="grid border-b border-steel-200" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
          <span />
          {days.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onDayClick(d)}
              className={cx('py-2 text-center text-xs font-medium hover:bg-steel-50', d === today ? 'text-brand-700' : 'text-steel-600')}
            >
              <span className="block uppercase tracking-wide">{fmtDay(d, { weekday: 'short' })}</span>
              <span className={cx('mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold', d === today && 'bg-brand-600 text-white')}>
                {Number(d.slice(8, 10))}
              </span>
            </button>
          ))}
        </div>
        <div className="relative grid" style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))`, height }}>
          <div className="relative">
            {hours.map((h) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 text-[11px] text-steel-400" style={{ top: (h - startHour) * 60 * PX_PER_MIN }}>
                {h === startHour ? '' : hourLabel(h)}
              </span>
            ))}
          </div>
          {days.map((d) => (
            <div key={d} className="relative border-l border-steel-100">
              {hours.map((h) => (
                <div key={h} className="absolute inset-x-0 border-t border-steel-100" style={{ top: (h - startHour) * 60 * PX_PER_MIN }} aria-hidden="true" />
              ))}
              <ul aria-label={fmtDay(d, { weekday: 'long', month: 'long', day: 'numeric' })}>
                {(placed.get(d) ?? []).map((e) => (
                  <li
                    key={e.id}
                    className="absolute px-0.5"
                    style={{
                      top: (e.from - startHour * 60) * PX_PER_MIN,
                      height: Math.max(22, (e.to - e.from) * PX_PER_MIN),
                      left: `${(e.lane / e.lanes) * 100}%`,
                      width: `${100 / e.lanes}%`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onEventClick?.(e.id)}
                      className={cx(
                        'h-full w-full overflow-hidden rounded-lg border-l-4 px-2 py-1 text-left text-xs shadow-sm transition hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                        TONE_CLASSES[e.tone ?? 'info'],
                      )}
                    >
                      <span className="block truncate font-semibold">{e.label}</span>
                      <span className="block truncate opacity-80">
                        {formatTime(e.start)}
                        {e.end ? ` – ${formatTime(e.end)}` : ''}
                        {e.sublabel ? ` · ${e.sublabel}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
