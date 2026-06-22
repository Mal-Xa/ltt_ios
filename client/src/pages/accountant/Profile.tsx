import { Calculator, Mail, Phone, User as UserIcon } from 'lucide-react';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { useAuthStore } from '@/stores/authStore';

export default function AccountantProfile() {
  const { user } = useAuthStore();

  return (
    <ProfileScreen
      roleLabel="Accountant"
      roleDescription="Update your profile photo and contact details for a cleaner finance workspace presence."
      details={[
        { icon: Mail, label: 'Email', value: user?.email || 'Not set' },
        { icon: Phone, label: 'Phone', value: user?.phone || 'Not set' },
        { icon: UserIcon, label: 'Role', value: 'Accountant' },
        { icon: Calculator, label: 'Access', value: 'Payments, students, coaches' },
      ]}
    />
  );
}
