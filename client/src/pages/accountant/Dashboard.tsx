// src/pages/accountant/Dashboard.tsx
import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { DashboardCard } from '@/components/cards/DashboardCard';
import { CreditCard, ClipboardCheck, Megaphone, TrendingUp } from 'lucide-react';

export default function AccountantDashboard() {
  const [payments, setPayments] = useState<{ status: string; amount: number }[]>([]);
  const [students, setStudents] = useState<unknown[]>([]);
  const [batches,  setBatches]  = useState<unknown[]>([]);

  useEffect(() => {
    api.getPayments().then(d => setPayments(d as { status: string; amount: number }[])).catch(() => {});
    api.getUsers().then(d => setStudents(d as unknown[])).catch(() => {});
    api.getBatches().then(d => setBatches(d as unknown[])).catch(() => {});
  }, []);

  const totalPaid    = payments.filter(p => p.status === 'paid').reduce((a, p) => a + p.amount, 0);
  const totalPending = payments.filter(p => p.status === 'pending').reduce((a, p) => a + p.amount, 0);
  const overdueCount = payments.filter(p => p.status === 'overdue').length;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Accountant Dashboard</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Financial overview</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <DashboardCard title="Collected"     value={`₹${(totalPaid / 1000).toFixed(1)}K`}    icon={<CreditCard className="h-5 w-5" />} />
        <DashboardCard title="Pending"       value={`₹${(totalPending / 1000).toFixed(1)}K`} icon={<ClipboardCheck className="h-5 w-5" />} />
        <DashboardCard title="Overdue"       value={overdueCount}                             icon={<Megaphone className="h-5 w-5" />} />
        <DashboardCard title="Total Records" value={payments.length}                          icon={<TrendingUp className="h-5 w-5" />} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-card rounded-xl p-5 shadow-card border border-border/50">
          <h3 className="font-bold text-foreground mb-1">Students</h3>
          <p className="text-3xl font-bold text-primary">{students.length}</p>
          <p className="text-sm text-muted-foreground mt-1">Total enrolled</p>
        </div>
        <div className="bg-card rounded-xl p-5 shadow-card border border-border/50">
          <h3 className="font-bold text-foreground mb-1">Batches</h3>
          <p className="text-3xl font-bold text-primary">{batches.length}</p>
          <p className="text-sm text-muted-foreground mt-1">Active batches</p>
        </div>
      </div>

      {/* Payment breakdown */}
      {payments.length > 0 && (
        <div className="bg-card rounded-xl p-5 shadow-card border border-border/50">
          <h3 className="font-bold text-foreground mb-3">Payment Status Breakdown</h3>
          <div className="space-y-2">
            {(['paid', 'pending', 'overdue', 'refunded'] as const).map(status => {
              const count = payments.filter(p => p.status === status).length;
              if (!count) return null;
              const colours: Record<string, string> = {
                paid: 'bg-green-100 text-green-700',
                pending: 'bg-yellow-100 text-yellow-700',
                overdue: 'bg-red-100 text-red-700',
                refunded: 'bg-gray-100 text-gray-600',
              };
              return (
                <div key={status} className="flex items-center justify-between">
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full capitalize ${colours[status]}`}>{status}</span>
                  <span className="text-sm font-medium text-foreground">{count} records</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
