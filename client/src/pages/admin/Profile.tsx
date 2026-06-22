import { Mail, Phone, ShieldCheck, User as UserIcon } from 'lucide-react';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { useAuthStore } from '@/stores/authStore';

export default function AdminProfile() {
  const { user } = useAuthStore();

  return (
    <ProfileScreen
      roleLabel="Superadmin"
      roleDescription="Control how your administrator profile appears on every screen size."
      details={[
        { icon: Mail, label: 'Email', value: user?.email || 'Not set' },
        { icon: Phone, label: 'Phone', value: user?.phone || 'Not set' },
        { icon: UserIcon, label: 'Role', value: 'Superadmin' },
        { icon: ShieldCheck, label: 'Access level', value: 'Full platform access' },
      ]}
    />
  );
}
