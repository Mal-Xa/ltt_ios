import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { AttendanceTable } from '@/components/cards/AttendanceTable';
import { DashboardCard } from '@/components/cards/DashboardCard';
import type { AttendanceRecord } from '@/types';
import { ClipboardCheck, Check, X } from 'lucide-react';

export default function AttendancePage() {
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.getAttendance()
      .then(d => setRecords(d as AttendanceRecord[]))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const present = records.filter(a => a.status === 'present').length;
  const total   = records.length;
  const percent = total ? Math.round((present / total) * 100) : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Attendance</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Track your class attendance</p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <DashboardCard title="Overall" value={`${percent}%`}    icon={<ClipboardCheck className="h-5 w-5" />} />
        <DashboardCard title="Present" value={present}          icon={<Check className="h-5 w-5" />} />
        <DashboardCard title="Absent"  value={total - present}  icon={<X className="h-5 w-5" />} />
      </div>

      {loading ? (
        <div className="h-48 rounded-xl bg-muted animate-pulse" />
      ) : records.length === 0 ? (
        <p className="text-muted-foreground">No attendance records yet.</p>
      ) : (
        <AttendanceTable records={records} />
      )}
    </div>
  );
}
