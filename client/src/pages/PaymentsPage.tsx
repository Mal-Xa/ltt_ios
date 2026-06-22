import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/stores/authStore';
import { DashboardCard } from '@/components/cards/DashboardCard';
import type { Payment, Batch } from '@/types';
import { CreditCard, Check, Clock, AlertTriangle, Search, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

const statusStyles: Record<string, string> = {
  paid:     'bg-success/10 text-success',
  pending:  'bg-warning/10 text-warning',
  overdue:  'bg-live/10 text-live',
  refunded: 'bg-muted text-muted-foreground',
};

export default function PaymentsPage() {
  const { user }   = useAuthStore();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [batches,  setBatches]  = useState<Batch[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [search,   setSearch]   = useState('');
  const [filter,   setFilter]   = useState<string>('all');

  useEffect(() => {
    Promise.all([
      api.getPayments().catch(() => []),
      api.getBatches().catch(() => []),
    ]).then(([p, b]) => {
      setPayments(p as Payment[]);
      setBatches(b as Batch[]);
    }).finally(() => setLoading(false));
  }, []);

  const getBatchName = (batchId?: string, fallback?: string) => {
    if (!batchId) return fallback ?? '—';
    return batches.find(b => b.id === batchId)?.name ?? fallback ?? batchId;
  };

  const filtered = payments.filter(p => {
    const matchSearch = p.studentName.toLowerCase().includes(search.toLowerCase());
    const matchFilter = filter === 'all' || p.status === filter;
    return matchSearch && matchFilter;
  });

  const totalPaid    = payments.filter(p => p.status === 'paid').reduce((a, p) => a + p.amount, 0);
  const totalPend    = payments.filter(p => p.status === 'pending').reduce((a, p) => a + p.amount, 0);
  const overdueCount = payments.filter(p => p.status === 'overdue').length;

  const handleVerify = async (id: string) => {
    try {
      await api.updatePaymentStatus(id, 'paid');
      setPayments(prev => prev.map(p => p.id === id ? { ...p, status: 'paid' } : p));
    } catch {}
  };

  const isAccountant = user?.role === 'accountant' || user?.role === 'super_admin';

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <h1 className="text-xl md:text-2xl font-bold text-foreground">Payments</h1>
        {isAccountant && (
          <button className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors">
            <Plus className="h-4 w-4" /> Record Payment
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <DashboardCard title="Collected" value={`₹${(totalPaid / 1000).toFixed(1)}K`}  icon={<Check className="h-5 w-5" />} />
        <DashboardCard title="Pending"   value={`₹${(totalPend / 1000).toFixed(1)}K`}  icon={<Clock className="h-5 w-5" />} />
        <DashboardCard title="Overdue"   value={overdueCount}                           icon={<AlertTriangle className="h-5 w-5" />} />
        <DashboardCard title="Total"     value={payments.length}                        icon={<CreditCard className="h-5 w-5" />} />
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search student..."
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-border bg-card text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <select
          value={filter}
          onChange={e => setFilter(e.target.value)}
          className="px-3 py-2.5 rounded-lg border border-border bg-card text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
        >
          <option value="all">All Status</option>
          <option value="paid">Paid</option>
          <option value="pending">Pending</option>
          <option value="overdue">Overdue</option>
          <option value="refunded">Refunded</option>
        </select>
      </div>

      {loading ? (
        <div className="h-64 rounded-xl bg-muted animate-pulse" />
      ) : (
        <div className="bg-card rounded-xl shadow-card border border-border/50 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50">
                  <th className="text-left p-3 font-semibold text-foreground">Student</th>
                  <th className="text-left p-3 font-semibold text-foreground">Batch</th>
                  <th className="text-left p-3 font-semibold text-foreground">Amount</th>
                  <th className="text-left p-3 font-semibold text-foreground">Date</th>
                  <th className="text-center p-3 font-semibold text-foreground">Status</th>
                  {isAccountant && (
                    <th className="text-center p-3 font-semibold text-foreground">Action</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {filtered.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No payments found.</td></tr>
                ) : filtered.map(p => (
                  <tr key={p.id} className="border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="p-3 font-medium text-foreground">{p.studentName}</td>
                    <td className="p-3 text-muted-foreground">{getBatchName(p.batchName, p.batchName)}</td>
                    <td className="p-3 text-foreground">₹{p.amount.toLocaleString()}</td>
                    <td className="p-3 text-muted-foreground">{p.date}</td>
                    <td className="p-3">
                      <div className="flex justify-center">
                        <span className={cn('px-2 py-0.5 rounded-full text-xs font-medium capitalize', statusStyles[p.status] ?? '')}>
                          {p.status}
                        </span>
                      </div>
                    </td>
                    {isAccountant && (
                      <td className="p-3 text-center">
                        {p.status !== 'paid' && (
                          <button
                            onClick={() => handleVerify(p.id)}
                            className="text-xs text-primary hover:underline font-medium"
                          >
                            Verify
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
