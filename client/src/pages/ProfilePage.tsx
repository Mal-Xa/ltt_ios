// src/pages/ProfilePage.tsx  — thin role router
import { useAuthStore } from '@/stores/authStore';
import StudentProfile    from './student/Profile';
import CoachProfile      from './coach/Profile';
import AdminProfile      from './admin/Profile';
import AccountantProfile from './accountant/Profile';

export default function ProfilePage() {
  const { user } = useAuthStore();
  if (user?.role === 'coach')       return <CoachProfile />;
  if (user?.role === 'super_admin') return <AdminProfile />;
  if (user?.role === 'accountant')  return <AccountantProfile />;
  return <StudentProfile />;
}
