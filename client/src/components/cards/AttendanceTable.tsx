import type { AttendanceRecord } from '@/types';
import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface AttendanceTableProps {
  records: AttendanceRecord[];
}

export function AttendanceTable({ records }: AttendanceTableProps) {
  return (
    <div className="bg-card rounded-xl shadow-card border border-border/50 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/50">
              <th className="text-left p-3 font-semibold text-foreground">Date</th>
              <th className="text-left p-3 font-semibold text-foreground">Class</th>
              <th className="text-left p-3 font-semibold text-foreground hidden sm:table-cell">Subject</th>
              <th className="text-center p-3 font-semibold text-foreground">Status</th>
            </tr>
          </thead>
          <tbody>
            {records.map(record => (
              <tr key={record.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors">
                <td className="p-3 text-muted-foreground">{record.date}</td>
                <td className="p-3 text-foreground font-medium">{record.classTitle}</td>
                <td className="p-3 text-muted-foreground hidden sm:table-cell">{record.subject}</td>
                <td className="p-3">
                  <div className="flex justify-center">
                    <span className={cn(
                      'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium',
                      record.status === 'present' ? 'bg-success/10 text-success' : 'bg-live/10 text-live'
                    )}>
                      {record.status === 'present' ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
                      {record.status === 'present' ? 'Present' : 'Absent'}
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
