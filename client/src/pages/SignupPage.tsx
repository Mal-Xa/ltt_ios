import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { GraduationCap, Eye, EyeOff, ArrowLeft, CheckCircle } from 'lucide-react';
import { api } from '@/services/api';
import { ThemeToggle } from '@/components/ThemeToggle';

interface PublicBatch {
  id: string;
  name: string;
  year?: number | null;
  courseId?: string | null;
  courseName?: string | null;
}

function formatDobInput(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function isValidDob(value: string) {
  const match = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return false;

  const [, dd, mm, yyyy] = match;
  const day = Number(dd);
  const month = Number(mm);
  const year = Number(yyyy);
  const date = new Date(year, month - 1, day);

  if (
    !Number.isInteger(day) ||
    !Number.isInteger(month) ||
    !Number.isInteger(year) ||
    year < 1900 ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return false;
  }

  return date <= new Date();
}

export default function SignupPage() {
  const navigate = useNavigate();
  const [loading,        setLoading]        = useState(false);
  const [batchesLoading, setBatchesLoading] = useState(true);
  const [showPass,       setShowPass]       = useState(false);
  const [submitted,      setSubmitted]      = useState(false);
  const [error,          setError]          = useState('');
  const [batches,        setBatches]        = useState<PublicBatch[]>([]);

  const [form, setForm] = useState({
    name: '', email: '', phone: '', password: '',
    fatherName: '', dob: '', gender: '',
    batchIds: [''] as string[],
  });

  useEffect(() => {
    api.getPublicBatches()
      .then(data => setBatches(Array.isArray(data) ? data as PublicBatch[] : []))
      .catch(() => setBatches([]))
      .finally(() => setBatchesLoading(false));
  }, []);

  const sf = (k: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm(p => ({ ...p, [k]: e.target.value }));

  const handleDobChange = (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(prev => ({ ...prev, dob: formatDobInput(e.target.value) }));

  const normalizedPhone = form.phone.replace(/\D/g, '');

  const selectBatch = (batchId: string) =>
    setForm(prev => ({ ...prev, batchIds: [batchId] }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!form.name.trim())       return setError('Full name is required.');
    if (!form.email.trim())      return setError('Email is required.');
    if (!form.password || form.password.length < 6)
                                  return setError('Password must be at least 6 characters.');
    if (normalizedPhone && !/^[6-9]\d{9}$/.test(normalizedPhone))
                                 return setError('Please enter a valid 10-digit Indian mobile number.');
    if (form.dob.trim() && !isValidDob(form.dob))
                                 return setError('Please enter DOB in dd/mm/yyyy format.');
    if (!form.gender)            return setError('Please select your gender.');
   {/* if (!form.batchIds[0])
                                 return setError('Please select a batch.');*/}
    setLoading(true);
    try {
      await api.signupRequest({
        ...form,
        phone: normalizedPhone ? `+91${normalizedPhone}` : undefined,
        fatherName: form.fatherName.trim() || undefined,
        dob: form.dob.trim() || undefined,
        //batchIds: [form.batchIds[0]],
      });
      setSubmitted(true);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const inputCls = 'w-full px-4 py-3 rounded-lg bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all text-sm';
  const labelCls = 'text-sm font-medium text-foreground mb-1.5 block';

  if (submitted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="fixed right-4 top-4 z-10">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-md text-center">
          <div className="bg-card rounded-2xl p-8 shadow-elevated border border-border/50">
            <div className="flex justify-center mb-4">
              <div className="h-16 w-16 rounded-full bg-green-100 flex items-center justify-center">
                <CheckCircle className="h-9 w-9 text-green-600" />
              </div>
            </div>
            <h2 className="text-xl font-bold text-foreground mb-2">Request Submitted!</h2>
            <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
              Your admission request has been sent using <strong className="text-foreground">{form.email}</strong>.
            </p>
            <p className="text-xs text-muted-foreground mb-6">
              Your request will go straight to the coach for approval. You'll receive an email once your account is approved.
            </p>
            <button
              onClick={() => navigate('/login')}
              className="w-full py-3 rounded-lg gradient-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity text-sm"
            >
              Back to Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="fixed right-4 top-4 z-10">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-lg">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="inline-flex h-9 w-14 rounded-2xl gradient-primary items-center justify-center mb-4">
            <img src="/logo.png" alt="FSM logo" className="h-14 w-14 rounded-2xl object-cover border border-border/50 mx-auto mb-4" />
           </div>
          <h1 className="text-2xl font-bold text-foreground">Apply for Admission</h1>
          <p className="text-sm text-muted-foreground mt-1">Fill in your details to request enrollment</p>
        </div>

        <div className="bg-card rounded-2xl p-6 md:p-8 shadow-elevated border border-border/50">
          <form onSubmit={handleSubmit} className="space-y-4">

            {/* Full Name */}
            <div>
              <label className={labelCls}>Full Name <span className="text-red-500">*</span></label>
              <input
                value={form.name} onChange={sf('name')}
                placeholder="Enter your full name"
                className={inputCls}
              />
            </div>

            {/* Email + Phone — side by side on md+ */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Email Address <span className="text-red-500">*</span></label>
                <input
                  type="email" value={form.email} onChange={sf('email')}
                  placeholder="you@example.com"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>
                  Phone Number <span className="text-muted-foreground font-normal">(optional)</span>
                </label>
                <input
                  type="tel" value={form.phone} onChange={sf('phone')}
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="9876543210"
                  className={inputCls}
                />
                <p className="text-xs text-muted-foreground mt-1">Indian mobile number only, optional</p>
              </div>
            </div>

            {/* Password */}
            <div>
              <label className={labelCls}>Password <span className="text-red-500">*</span></label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  value={form.password} onChange={sf('password')}
                  placeholder="Min. 6 characters"
                  className={`${inputCls} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Father's Name */}
            <div>
              <label className={labelCls}>Father's Name <span className="text-muted-foreground font-normal">(optional)</span></label>
              <input
                value={form.fatherName} onChange={sf('fatherName')}
                placeholder="Enter your father's full name"
                className={inputCls}
              />
            </div>

            {/* DOB + Gender */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={labelCls}>Date of Birth <span className="text-muted-foreground font-normal">(optional)</span></label>
                <input
                  type="text"
                  value={form.dob}
                  onChange={handleDobChange}
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="dd/mm/yyyy"
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Gender <span className="text-red-500">*</span></label>
                <select value={form.gender} onChange={sf('gender')} className={inputCls}>
                  <option value="">— Select —</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>
            </div>

            {/*<div>
              <label className={labelCls}>
                Select Batch <span className="text-red-500">*</span>
              </label>
              <div className="rounded-lg border border-border bg-background p-3">
                {batchesLoading ? (
                  <p className="text-sm text-muted-foreground">Loading batches…</p>
                ) : batches.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No batches available right now.</p>
                ) : (
                  <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
                    {batches.map(batch => (
                      <label
                        key={batch.id}
                        className="flex cursor-pointer items-start gap-3 rounded-lg border border-border/70 px-3 py-2 transition-colors hover:bg-muted/40"
                      >
                        <input
                          type="radio"
                          name="selected-batch"
                          checked={form.batchIds[0] === batch.id}
                          onChange={() => selectBatch(batch.id)}
                          className="mt-1 h-4 w-4 accent-primary"
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-foreground">{batch.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {batch.courseName || 'General'}
                            {batch.year ? ` • ${batch.year}` : ''}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1">Choose one batch to continue with your admission request.</p>
            </div>*/}

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-lg gradient-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity text-sm disabled:opacity-60 mt-2"
            >
              {loading ? 'Submitting…' : 'Submit Application'}
            </button>
          </form>

          <div className="mt-5 text-center">
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
            >
              <ArrowLeft className="h-4 w-4" /> Back to Login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
