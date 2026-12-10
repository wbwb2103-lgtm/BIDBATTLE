import { lazy, Suspense, useEffect } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { LoadingSpinner } from '../components/common/LoadingSpinner';
import { ProtectedRoute } from '../components/common/ProtectedRoute';
import { Layout } from '../components/layout/Layout';
import { GOOGLE_OAUTH_REDIRECT_KEY, useAuth } from '../contexts/AuthContext';

const Home = lazy(() => import('../pages/Home').then((m) => ({ default: m.Home })));
const BrowseAuctions = lazy(() =>
  import('../pages/BrowseAuctions').then((m) => ({ default: m.BrowseAuctions }))
);
const AuctionDetails = lazy(() =>
  import('../pages/AuctionDetails').then((m) => ({ default: m.AuctionDetails }))
);
const AuctionWinner = lazy(() =>
  import('../pages/AuctionWinner').then((m) => ({ default: m.AuctionWinner }))
);
const CreateAuction = lazy(() =>
  import('../pages/CreateAuction').then((m) => ({ default: m.CreateAuction }))
);
const BuyerDashboard = lazy(() =>
  import('../pages/BuyerDashboard').then((m) => ({ default: m.BuyerDashboard }))
);
const SellerDashboard = lazy(() =>
  import('../pages/SellerDashboard').then((m) => ({ default: m.SellerDashboard }))
);
const AdminDashboard = lazy(() =>
  import('../pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const Notifications = lazy(() =>
  import('../pages/Notifications').then((m) => ({ default: m.Notifications }))
);
const Profile = lazy(() => import('../pages/Profile').then((m) => ({ default: m.Profile })));
const Login = lazy(() => import('../pages/Login').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('../pages/Register').then((m) => ({ default: m.Register })));
const ResetPassword = lazy(() =>
  import('../pages/ResetPassword').then((m) => ({ default: m.ResetPassword }))
);
const About = lazy(() => import('../pages/About').then((m) => ({ default: m.About })));
const Contact = lazy(() => import('../pages/Contact').then((m) => ({ default: m.Contact })));
const NotFound = lazy(() => import('../pages/NotFound').then((m) => ({ default: m.NotFound })));

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return null;
}

function GoogleOAuthRedirectHandler() {
  const { user, profile, isAdmin, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;

    let requestedPath: string | null = null;
    try {
      requestedPath = window.sessionStorage.getItem(GOOGLE_OAUTH_REDIRECT_KEY);
      if (requestedPath !== null) window.sessionStorage.removeItem(GOOGLE_OAUTH_REDIRECT_KEY);
    } catch {
      return;
    }
    if (requestedPath === null || !user) return;

    const safeRequestedPath = requestedPath.startsWith('/') &&
      !requestedPath.startsWith('//') &&
      !requestedPath.startsWith('/\\')
      ? requestedPath
      : '';
    const destination = safeRequestedPath || (isAdmin
      ? '/admin'
      : profile?.role === 'seller'
        ? '/dashboard/seller'
        : '/dashboard/buyer');
    navigate(destination, { replace: true });
  }, [user, profile?.role, isAdmin, loading, navigate]);

  return null;
}

export function AppRoutes() {
  return (
    <Layout>
      <ScrollManager />
      <GoogleOAuthRedirectHandler />
      <Suspense
        fallback={
          <div className="mx-auto max-w-5xl px-4 py-16">
            <LoadingSpinner label="Loading page..." />
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<Home />} />
          <Route
            path="/admin"
            element={
              <ProtectedRoute requireAdmin>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="/auctions" element={<BrowseAuctions />} />
          <Route path="/auctions/:id" element={<AuctionDetails />} />
          <Route path="/auctions/:id/winner" element={<AuctionWinner />} />
          <Route path="/about" element={<About />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          <Route
            path="/sell"
            element={
              <ProtectedRoute>
                <CreateAuction />
              </ProtectedRoute>
            }
          />
          <Route
            path="/auctions/:id/edit"
            element={
              <ProtectedRoute>
                <CreateAuction />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/buyer"
            element={
              <ProtectedRoute>
                <BuyerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/seller"
            element={
              <ProtectedRoute>
                <SellerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute requireAdmin>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/notifications"
            element={
              <ProtectedRoute>
                <Notifications />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
