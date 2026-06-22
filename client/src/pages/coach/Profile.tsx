import { Mail, Phone, User as UserIcon } from 'lucide-react';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { useAuthStore } from '@/stores/authStore';

export default function CoachProfile() {
  const { user } = useAuthStore();

  return (
    <ProfileScreen
      roleLabel="Owner"
      roleDescription="Manage the identity your students and team members see across the platform."
      details={[
        { icon: Mail, label: 'Email', value: user?.email || 'Not set' },
        { icon: Phone, label: 'Phone', value: user?.phone || 'Not set' },
        { icon: UserIcon, label: 'Role', value: 'Owner' },
      ]}
    />
  );
}
