// src/components/admin/AccountantManagement.tsx
import React, { useState, useEffect } from 'react';
import { Plus, X, Trash2, Calculator } from 'lucide-react';
import { adminFetch } from '@/hooks/useAdminFetch';
import ReactDOM from 'react-dom';

interface Accountant { id: string; name: string; email: string; phone: string; createdAt: any }

const EMPTY = { name: '', email: '', password: '', phone: '' };
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.4rem', color: '#374151' };
const inputStyle: React.CSSProperties = { width: '100%', border: '1px solid #d1d5db', borderRadius: '0.5rem', padding: '0.6rem 0.75rem', fontSize: '0.875rem', outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit', color: '#111827' };

export const AccountantManagement: React.FC = () => {
  const [accountants, setAccountants] = useState<Accountant[]>([]);
  const [showModal,   setShowModal]   = useState(false);
  const [form,        setForm]        = useState(EMPTY);
  const [loading,     setLoading]     = useState(false);
  const [error,       setError]       = useState('');

  useEffect(() => { fetchData(); }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      const data = await adminFetch('/auth/accountants');
      setAccountants(Array.isArray(data) ? data : []);
    } catch (e) { setError((e as Error).message || 'Failed to load'); }
    finally { setLoading(false); }
  };

  const handleCreate = async () => {
    if (!form.name.trim())        { setError('Name is required'); return; }
    if (!form.email.trim())       { setError('Email is required'); return; }
    if (form.password.length < 6) { setError('Password must be at least 6 characters'); return; }
    try {
      setLoading(true);
      await adminFetch('/auth/create-accountant', { method: 'POST', body: JSON.stringify({ name: form.name, email: form.email, password: form.password, phone: form.phone || undefined }) });
      closeModal(); fetchData();
    } catch (e) { setError((e as Error).message || 'Failed to create accountant'); }
    finally { setLoading(false); }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this accountant account?')) return;
    try { await adminFetch(`/auth/accountants/${id}`, { method: 'DELETE' }); fetchData(); }
    catch (e) { setError((e as Error).message || 'Failed to delete'); }
  };

  const closeModal = () => { setShowModal(false); setForm(EMPTY); setError(''); };
  const sf = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(p => ({ ...p, [k]: e.target.value }));
  const formatDate = (val: any) => { try { const d = val?._seconds ? new Date(val._seconds * 1000) : new Date(val); return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); } catch { return '—'; } };

  const modal = showModal ? ReactDOM.createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, backgroundColor: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={e => { if (e.target === e.currentTarget) closeModal(); }}
    >
      <div style={{ background: '#fff', borderRadius: '1rem', padding: '1.5rem', width: '100%', maxWidth: '440px', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.25rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0 }}>Create Accountant Account</h2>
            <p style={{ fontSize: '0.8rem', color: '#6b7280', margin: '0.25rem 0 0' }}>Accountants can manage payments and view students</p>
          </div>
          <button onClick={closeModal} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={20} /></button>
        </div>

        {error && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem', borderRadius: '0.5rem', marginBottom: '1rem', fontSize: '0.85rem' }}>{error}</div>}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div><label style={labelStyle}>Full Name *</label><input value={form.name} onChange={sf('name')} placeholder="e.g. Ravi Kumar" style={inputStyle} /></div>
          <div><label style={labelStyle}>Email *</label><input type="email" value={form.email} onChange={sf('email')} placeholder="accountant@example.com" style={inputStyle} /></div>
          <div><label style={labelStyle}>Password *</label><input type="password" value={form.password} onChange={sf('password')} placeholder="Min. 6 characters" style={inputStyle} /></div>
          <div><label style={labelStyle}>Phone <span style={{ color: '#9ca3af', fontWeight: 400, fontSize: '0.72rem' }}>(optional)</span></label><input type="tel" value={form.phone} onChange={sf('phone')} placeholder="Phone number" style={inputStyle} /></div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
          <button onClick={handleCreate} disabled={loading} style={{ flex: 1, background: 'hsl(var(--primary))', color: '#fff', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: loading ? 'not-allowed' : 'pointer', opacity: loading ? 0.65 : 1 }}>
            {loading ? 'Creating...' : 'Create Account'}
          </button>
          <button onClick={closeModal} style={{ flex: 1, background: '#f3f4f6', color: '#374151', border: 'none', borderRadius: '0.6rem', padding: '0.7rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <div className="space-y-6 p-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold">Accountant Management</h1>
          <p className="text-gray-500 text-sm mt-1">Manage accountant accounts with access to payments and students</p>
        </div>
        <button onClick={() => { setForm(EMPTY); setError(''); setShowModal(true); }} className="theme-btn-primary flex items-center gap-2 px-4 py-2 rounded-lg">
          <Plus size={18} /> Add Accountant
        </button>
      </div>

      {modal}

      {loading && accountants.length === 0 ? (
        <div className="text-center py-12 text-gray-400">Loading...</div>
      ) : accountants.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-xl border border-dashed border-gray-200">
          <Calculator size={40} className="mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500 font-medium">No accountants yet</p>
          <p className="text-sm text-gray-400 mt-1">Create an accountant account to get started</p>
        </div>
      ) : (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>{['Name', 'Email', 'Phone', 'Created', 'Actions'].map(h => <th key={h} className="px-6 py-3.5 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {accountants.map(a => (
                <tr key={a.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4 font-medium text-gray-900">{a.name}</td>
                  <td className="px-6 py-4 text-gray-600 text-sm">{a.email}</td>
                  <td className="px-6 py-4 text-gray-600 text-sm">{a.phone || '—'}</td>
                  <td className="px-6 py-4 text-gray-500 text-sm">{formatDate(a.createdAt)}</td>
                  <td className="px-6 py-4"><button onClick={() => handleDelete(a.id)} className="text-red-400 hover:text-red-600 p-1 rounded hover:bg-red-50 transition-colors"><Trash2 size={16} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default AccountantManagement;
