// src/pages/DashboardPage.tsx  — thin role router
import { useAuthStore } from '@/stores/authStore';
import { Navigate } from 'react-router-dom';
import StudentDashboard   from './student/Dashboard';
// import CoachDashboard     from './coach/Dashboard';
import AdminDashboard     from './admin/Dashboard';
import AccountantDashboard from './accountant/Dashboard';

export default function DashboardPage() {
  const { user } = useAuthStore();
  if (user?.role === 'coach')       return <Navigate to="/coach-batches" replace />;
  // if (user?.role === 'coach')       return <CoachDashboard />;
  if (user?.role === 'super_admin') return <AdminDashboard />;
  if (user?.role === 'accountant')  return <AccountantDashboard />;
  return <StudentDashboard />;
}
