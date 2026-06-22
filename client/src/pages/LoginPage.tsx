import { useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { Eye, EyeOff } from 'lucide-react';
import { ThemeToggle } from '@/components/ThemeToggle';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  const { login, error } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const successMessage = typeof location.state === 'object' && location.state !== null && 'successMessage' in location.state
    ? String((location.state as { successMessage?: unknown }).successMessage ?? '')
    : '';

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    const ok = await login(email, password);
    setLoading(false);
    if (ok) navigate('/dashboard');
  };

  const quickLogin = async (quickEmail: string) => {
    setLoading(true);
    const ok = await login(quickEmail, 'password123');
    setLoading(false);
    if (ok) navigate('/dashboard');
  };

  const inputCls = 'w-full px-4 py-3 rounded-lg bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-0 focus:border-primary transition-all duration-200 text-sm shadow-[0_0_0_rgba(0,0,0,0)] focus:shadow-[0_0_0_1px_hsl(var(--primary)),0_0_18px_hsl(var(--primary)/0.22)]';

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="fixed right-4 top-4 z-10">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <img src="/logo.png" alt="FSM logo" className="h-14 w-14 rounded-2xl object-cover border border-border/50 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-foreground">Lushai Tutorial</h1>
          <p className="text-sm text-muted-foreground mt-1">Sign in to continue learning</p>
        </div>

        <div className="group relative">
          <div className="bg-card rounded-2xl p-6 md:p-8 shadow-elevated border border-border/50 transition-all duration-500 group-hover:border-primary/55 group-hover:shadow-[0_0_0_1px_hsl(var(--primary)/0.22),0_0_28px_hsl(var(--primary)/0.16)]">
            <form onSubmit={handleEmailLogin} className="space-y-4">
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">Email</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground mb-1.5 block">Password</label>
                <div className="relative rounded-lg transition-all duration-200 focus-within:shadow-[0_0_0_1px_hsl(var(--primary)),0_0_18px_hsl(var(--primary)/0.22)]">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`${inputCls} pr-10`}
                  />
                  <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {successMessage && <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">{successMessage}</p>}
              {error && <p className="text-sm text-live">{error}</p>}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-lg gradient-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity text-sm disabled:opacity-60"
              >
                {loading ? 'Signing in…' : 'Sign In'}
              </button>
            </form>

            <Link to="/forgot-password" className="w-full text-center text-sm text-primary mt-4 hover:underline block">
              Forgot Password?
            </Link>

            <div className="mt-4 text-center">
              <p className="text-sm text-muted-foreground">
                New student?{' '}
                <a href="/signup" className="text-primary font-semibold hover:underline">
                  Apply for Admission
                </a>
              </p>
            </div>

            {import.meta.env.DEV && (
              <div className="mt-6 pt-4 border-t border-border">
                <p className="text-xs text-muted-foreground text-center mb-3">Quick login (dev):</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: 'Student', email: 'student@example.com' },
                    { label: 'Admin', email: 'coach@example.com' },
                    { label: 'SuperAdmin', email: 'admin@example.com' },
                    { label: 'Accountant', email: 'accountant@example.com' },
                  ].map(q => (
                    <button
                      key={q.email}
                      disabled={loading}
                      onClick={() => quickLogin(q.email)}
                      className="px-3 py-2 rounded-lg bg-muted text-foreground text-xs font-medium hover:bg-primary/10 hover:text-primary transition-colors disabled:opacity-60"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
