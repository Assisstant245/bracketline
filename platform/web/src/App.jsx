import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useAuth } from './lib/auth';
import Layout, { PublicLayout } from './components/Layout';
import { PageLoader } from './components/ui';
import AuthPage from './pages/AuthPage';
import NotFound from './pages/NotFound';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Explore = lazy(() => import('./pages/Explore'));
const TournamentsList = lazy(() => import('./pages/TournamentsList'));
const TournamentForm = lazy(() => import('./pages/TournamentForm'));
const TournamentShell = lazy(() => import('./pages/TournamentShell'));
const Overview = lazy(() => import('./pages/TournamentOverview'));
const TournamentTeams = lazy(() => import('./pages/TournamentTeams'));
const Registrations = lazy(() => import('./pages/Registrations'));
const RegisterTeam = lazy(() => import('./pages/RegisterTeam'));
const BracketPage = lazy(() => import('./pages/BracketPage'));
const MatchesPage = lazy(() => import('./pages/MatchesPage'));
const MyTeams = lazy(() => import('./pages/MyTeams'));
const CreateTeam = lazy(() => import('./pages/CreateTeam'));
const TeamPlayers = lazy(() => import('./pages/TeamPlayers'));
const LivePage = lazy(() => import('./pages/LivePage'));
const PublicTournament = lazy(() => import('./pages/PublicTournament'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Profile = lazy(() => import('./pages/Profile'));
const Settings = lazy(() => import('./pages/Settings'));
const Admin = lazy(() => import('./pages/Admin'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));

function RequireAuth({ children, organizer, admin }) {
  const { user, ready, isOrganizer, isAdmin } = useAuth();
  const loc = useLocation();
  if (!ready) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if ((organizer && !isOrganizer) || (admin && !isAdmin)) return <Navigate to="/dashboard" replace />;
  return children;
}

/** Signed-in page inside the dashboard layout. */
const Secured = ({ children, ...p }) => <RequireAuth {...p}><Layout>{children}</Layout></RequireAuth>;

function Home() {
  const { user, ready } = useAuth();
  if (!ready) return <PageLoader />;
  return <Navigate to={user ? '/dashboard' : '/explore'} replace />;
}

/** Old shared links (/t/<slug>) keep working. */
function LegacyPublicLink() {
  const { slug } = useParams();
  return <Navigate to={`/tournaments/${slug}`} replace />;
}

/**
 * /tournaments/<number>/...   the signed-in management pages of a tournament
 * /tournaments/<slug>         its public page, e.g. /tournaments/college-cricket-championship-2026 (no account needed)
 */
function TournamentRoutes() {
  const { id } = useParams();
  if (!/^\d+$/.test(id)) return <PublicLayout><PublicTournament slug={id} /></PublicLayout>;
  return (
    <Secured>
      <Routes>
        <Route path="register" element={<RegisterTeam />} />
        <Route element={<TournamentShell />}>
          <Route index element={<Overview />} />
          <Route path="teams" element={<TournamentTeams />} />
          <Route path="registrations" element={<Registrations />} />
          <Route path="bracket" element={<BracketPage />} />
          <Route path="matches" element={<MatchesPage />} />
          <Route path="edit" element={<TournamentForm />} />
        </Route>
      </Routes>
    </Secured>
  );
}

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<AuthPage />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        {/* open to everyone, no account needed */}
        <Route path="/explore" element={<PublicLayout><Explore /></PublicLayout>} />
        <Route path="/t/:slug" element={<LegacyPublicLink />} />

        {/* signed in */}
        <Route path="/dashboard" element={<Secured><Dashboard /></Secured>} />
        <Route path="/tournaments" element={<Secured><TournamentsList /></Secured>} />
        <Route path="/tournaments/new" element={<Secured organizer><TournamentForm /></Secured>} />
        <Route path="/tournaments/:id/*" element={<TournamentRoutes />} />
        <Route path="/teams" element={<Secured><MyTeams /></Secured>} />
        <Route path="/teams/new" element={<Secured><CreateTeam /></Secured>} />
        <Route path="/teams/:teamId" element={<Secured><TeamPlayers /></Secured>} />
        <Route path="/teams/:teamId/players" element={<Secured><TeamPlayers /></Secured>} />
        <Route path="/live" element={<Secured><LivePage /></Secured>} />
        <Route path="/notifications" element={<Secured><Notifications /></Secured>} />
        <Route path="/profile" element={<Secured><Profile /></Secured>} />
        <Route path="/settings" element={<Secured><Settings /></Secured>} />
        <Route path="/admin" element={<Secured admin><Admin /></Secured>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
