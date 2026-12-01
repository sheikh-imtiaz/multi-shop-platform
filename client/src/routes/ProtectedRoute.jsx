// Blocks pages by login and role.
// <ProtectedRoute roles={['admin']}> ... </ProtectedRoute>
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth, homeFor } from '../context/AuthContext';

export default function ProtectedRoute({ roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <p className="p-6 text-gray-500">Loading...</p>;

  // Not logged in: go to login, then come back here after login
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  // Logged in but wrong role: go to the user's own home page
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;

  return <Outlet />;
}
