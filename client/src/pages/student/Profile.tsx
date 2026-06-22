import { useEffect, useState } from 'react';
import { BookOpen, Hash, Mail, Phone, User as UserIcon } from 'lucide-react';
import { api } from '@/services/api';
import { ProfileScreen } from '@/components/profile/ProfileScreen';
import { useAuthStore } from '@/stores/authStore';
import type { Batch } from '@/types';

export default function StudentProfile() {
  const { user } = useAuthStore();
  const [batchNames, setBatchNames] = useState<string[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);

  useEffect(() => {
    const ids = user?.batchIds?.length ? user.batchIds : user?.batchId ? [user.batchId] : [];
    if (!ids.length) {
      setBatchNames([]);
      return;
    }

    setLoadingBatches(true);
    Promise.all(ids.map(id => api.getBatchById(id).then(batch => (batch as Batch).name).catch(() => id)))
      .then(setBatchNames)
      .finally(() => setLoadingBatches(false));
  }, [user]);

  return (
    <ProfileScreen
      roleLabel="Student"
      roleDescription="Your class access, profile photo, and contact details are shown here."
      details={[
        { icon: Mail, label: 'Email', value: user?.email || 'Not set' },
        { icon: Phone, label: 'Phone', value: user?.phone || 'Not set' },
        { icon: UserIcon, label: 'Role', value: 'Student' },
        ...(user?.student_id ? [{ icon: Hash, label: 'Student ID', value: <span className="font-mono">{user.student_id}</span> }] : []),
        {
          icon: BookOpen,
          label: 'Batch',
          value: loadingBatches ? 'Loading...' : batchNames.length > 0 ? batchNames.join(', ') : 'Not assigned',
        },
      ]}
    />
  );
}
