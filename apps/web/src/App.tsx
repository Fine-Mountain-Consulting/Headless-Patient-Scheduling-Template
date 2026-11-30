import { useEffect, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowPathIcon,
  CalendarDaysIcon,
  ClipboardDocumentListIcon,
  DocumentDuplicateIcon,
  HomeIcon,
  UserCircleIcon,
  UserGroupIcon,
  ShieldCheckIcon,
  ClockIcon,
  BoltIcon,
  SunIcon,
  Squares2X2Icon,
  TableCellsIcon,
  IdentificationIcon,
  CurrencyDollarIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { Spinner } from '@fmc/knack-ui';
import { useSession } from './lib/session';
import { useConfig } from './lib/config';
import { entityOf, useSchema, type Schema } from './lib/schema';
import { experiencesFor, lastExperience, rememberExperience, type Experience, type ExperienceKind } from './lib/experiences';
import { useFocusOnNavigate } from './lib/hooks';
import { Shell, type ShellNavItem } from './components/Shell';
import { SignIn } from './pages/SignIn';
import { Welcome, NotFound } from './pages/Misc';
import { PatientHome } from './roles/patient/Home';
import { BookAppointment } from './roles/patient/Book';
import { DoctorDetails, FindDoctor } from './roles/patient/Doctors';
import { PatientAppointments, PatientPrescriptions, PatientProfile } from './roles/patient/Pages';
import { DoctorPatients, DoctorSchedule, DoctorToday, PatientRecord } from './roles/doctor/Pages';
import { DoctorPrescriptions, RefillRequests } from './roles/doctor/Prescriptions';
import { DoctorTimeOff } from './roles/doctor/TimeOff';
import { DoctorProfile } from './roles/doctor/Profile';
import { DocumentsPage } from './roles/shared/Documents';
import { AccessMap, ActivityLog, AdminOverview, ApiUsage, TimeOffRequestsPage } from './roles/admin/Pages';
import { EntityListPage, RecordPage } from './roles/shared/EntityPages';

const FullPageSpinner = () => (
  <div className="flex min-h-screen items-center justify-center">
    <Spinner size="lg" />
  </div>
);

export const App = () => {
  const { me, loading } = useSession();
  useConfig();
  if (loading) return <FullPageSpinner />;
  return (
    <Routes>
      <Route path="/signin" element={<SignIn />} />
      <Route element={<RequireSession />}>
        <Route index element={<RoleRedirect />} />
        <Route path="/welcome" element={<Welcome />} />
        {me &&
          experiencesFor(me.roles).map((x) => (
            <Route key={x.base} path={`${x.base}/*`} element={<ExperienceRoutes experience={x} />} />
          ))}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
};

const RequireSession = () => {
  const { me } = useSession();
  const location = useLocation();
  if (!me) return <Navigate to="/signin" replace state={{ from: location.pathname === '/' ? undefined : location.pathname + location.search }} />;
  return <Outlet />;
};

/** After sign-in: the last view used this session, else the first role. No roles: welcome page. */
const RoleRedirect = () => {
  const { me } = useSession();
  const list = experiencesFor(me?.roles ?? []);
  if (!list.length) return <Navigate to="/welcome" replace />;
  const last = lastExperience();
  const target = list.find((x) => x.base === last) ?? list.find((x) => x.kind === 'admin') ?? list[0]!;
  return <Navigate to={target.base} replace />;
};

const ExperienceRoutes = ({ experience }: { experience: Experience }) => {
  const { data: schema, error, refetch } = useSchema();
  const config = useConfig();
  useFocusOnNavigate();
  useEffect(() => rememberExperience(experience.base), [experience.base]);
  if (error)
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="text-center">
          <p className="font-medium">We couldn’t load the app.</p>
          <button type="button" className="mt-2 text-sm font-medium text-brand-700 underline" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      </div>
    );
  if (!schema) return <FullPageSpinner />;
  const appName = config.data?.appName ?? schema.appName;
  return (
    <Shell experience={experience} appName={appName} sections={navFor(experience, schema)}>
      <div className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <Routes>{routesFor(experience.kind, experience.base)}</Routes>
      </div>
    </Shell>
  );
};

const routesFor = (kind: ExperienceKind, base: string): ReactNode => {
  switch (kind) {
    case 'patient':
      return (
        <>
          <Route index element={<PatientHome />} />
          <Route path="doctors" element={<FindDoctor />} />
          <Route path="doctors/:id" element={<DoctorDetails />} />
          <Route path="book" element={<BookAppointment />} />
          <Route path="appointments" element={<PatientAppointments />} />
          <Route path="prescriptions" element={<PatientPrescriptions />} />
          <Route path="documents" element={<DocumentsPage counterpart="prescribingDoctor" source="patient-documents" description="Documents shared between you and your doctors." />} />
          <Route path="profile" element={<PatientProfile />} />
          <Route path="*" element={<NotFound />} />
        </>
      );
    case 'doctor':
      return (
        <>
          <Route index element={<DoctorToday />} />
          <Route path="schedule" element={<DoctorSchedule />} />
          <Route path="patients" element={<DoctorPatients />} />
          <Route path="patients/:id" element={<PatientRecord />} />
          <Route path="prescriptions" element={<DoctorPrescriptions />} />
          <Route path="refills" element={<RefillRequests />} />
          <Route path="time-off" element={<DoctorTimeOff />} />
          <Route path="documents" element={<DocumentsPage counterpart="patient" source="doctor-documents" description="Documents you prescribed or shared with patients." />} />
          <Route path="profile" element={<DoctorProfile />} />
          <Route path="*" element={<NotFound />} />
        </>
      );
    case 'admin':
      return (
        <>
          <Route index element={<AdminOverview />} />
          <Route path="time-off" element={<TimeOffRequestsPage />} />
          <Route path="access" element={<AccessMap />} />
          <Route path="activity" element={<ActivityLog />} />
          <Route path="usage" element={<ApiUsage />} />
          <Route path="data/:entity" element={<EntityListPage base={base} />} />
          <Route path="records/:entity/:id" element={<RecordPage base={base} />} />
          <Route path="*" element={<NotFound />} />
        </>
      );
    default:
      return (
        <>
          <Route index element={<GenericHome base={base} />} />
          <Route path="data/:entity" element={<EntityListPage base={base} />} />
          <Route path="records/:entity/:id" element={<RecordPage base={base} />} />
          <Route path="*" element={<NotFound />} />
        </>
      );
  }
};

const ENTITY_ICONS: Record<string, ShellNavItem['icon']> = {
  appointment: CalendarDaysIcon,
  patient: UserGroupIcon,
  doctor: IdentificationIcon,
  prescription: ClipboardDocumentListIcon,
  'prescription-refill-request': ArrowPathIcon,
  documents: DocumentDuplicateIcon,
  'time-off-request': SunIcon,
  'days-off': SunIcon,
  rates: CurrencyDollarIcon,
  skills: SparklesIcon,
};

/** Nav items only for what this role can actually open. */
const navFor = (x: Experience, schema: Schema): Array<{ label?: string; items: ShellNavItem[] }> => {
  const can = (slug: string) => Boolean(entityOf(schema, slug)?.can.read);
  const listable = (slug: string) => Boolean(entityOf(schema, slug)?.can.read && entityOf(schema, slug)?.listable);
  const b = x.base;
  const item = (cond: boolean, i: ShellNavItem) => (cond ? [i] : []);
  const dataItems = (filter: (slug: string) => boolean = () => true) =>
    schema.entities
      .filter((e) => e.can.read && e.listable && filter(e.slug))
      .map((e) => ({ label: e.name, to: `${b}/data/${e.slug}`, icon: ENTITY_ICONS[e.slug] ?? TableCellsIcon }));

  switch (x.kind) {
    case 'patient':
      return [
        {
          items: [
            { label: 'Home', to: b, icon: HomeIcon, tab: true, end: true },
            ...item(listable('doctor'), { label: 'Find a doctor', to: `${b}/doctors`, icon: IdentificationIcon, tab: true }),
            ...item(can('appointment'), { label: 'Appointments', to: `${b}/appointments`, icon: CalendarDaysIcon, tab: true }),
            ...item(can('prescription'), { label: 'Prescriptions', to: `${b}/prescriptions`, icon: ClipboardDocumentListIcon, tab: true }),
            ...item(can('documents'), { label: 'Documents', to: `${b}/documents`, icon: DocumentDuplicateIcon }),
            { label: 'My profile', to: `${b}/profile`, icon: UserCircleIcon },
          ],
        },
      ];
    case 'doctor': {
      const timeOff = Boolean(entityOf(schema, 'time-off-request')?.can.create) || can('time-off-request') || can('days-off');
      return [
        {
          items: [
            { label: 'Today', to: b, icon: HomeIcon, tab: true, end: true },
            ...item(can('appointment'), { label: 'My schedule', to: `${b}/schedule`, icon: CalendarDaysIcon, tab: true }),
            ...item(listable('patient'), { label: 'Patients', to: `${b}/patients`, icon: UserGroupIcon, tab: true }),
            ...item(listable('prescription-refill-request'), { label: 'Refill requests', to: `${b}/refills`, icon: ArrowPathIcon, tab: true }),
            ...item(listable('prescription'), { label: 'Prescriptions', to: `${b}/prescriptions`, icon: ClipboardDocumentListIcon }),
            ...item(can('documents'), { label: 'Documents', to: `${b}/documents`, icon: DocumentDuplicateIcon }),
            ...item(timeOff, { label: 'Time off', to: `${b}/time-off`, icon: SunIcon }),
            ...item(can('doctor'), { label: 'My profile', to: `${b}/profile`, icon: UserCircleIcon }),
          ],
        },
      ];
    }
    case 'admin':
      return [
        {
          items: [
            { label: 'Overview', to: b, icon: Squares2X2Icon, end: true },
            ...item(can('time-off-request'), { label: 'Time off requests', to: `${b}/time-off`, icon: SunIcon }),
            { label: 'Access map', to: `${b}/access`, icon: ShieldCheckIcon },
            { label: 'Activity log', to: `${b}/activity`, icon: ClockIcon },
            { label: 'API usage', to: `${b}/usage`, icon: BoltIcon },
          ],
        },
        { label: 'Data', items: dataItems() },
      ];
    default:
      return [{ items: [{ label: 'Home', to: b, icon: HomeIcon, end: true }, ...dataItems()] }];
  }
};
const GenericHome = ({ base }: { base: string }) => {
  const { data: schema } = useSchema();
  const navigate = useNavigate();
  const first = schema?.entities.find((e) => e.can.read && e.listable);
  useEffect(() => {
    if (first) navigate(`${base}/data/${first.slug}`, { replace: true });
  }, [first, base, navigate]);
  return first ? null : <Welcome />;
};
