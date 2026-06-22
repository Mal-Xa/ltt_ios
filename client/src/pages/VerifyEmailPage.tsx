import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { GraduationCap, CheckCircle, XCircle, Loader2 } from 'lucide-react';

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api';

export default function VerifyEmailPage() {
  const [searchParams]  = useSearchParams();
  const navigate        = useNavigate();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const token = searchParams.get('token');
    if (!token) {
      setStatus('error');
      setMessage('No verification token found in the link. Please check your email again.');
      return;
    }

    fetch(`${BASE}/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(async r => {
        const data = await r.json();
        if (r.ok) {
          setStatus('success');
          setMessage(data.message || 'Email verified! Your admission request has been sent for review.');
        } else {
          setStatus('error');
          setMessage(data.error || 'Verification failed. The link may have expired.');
        }
      })
      .catch(() => {
        setStatus('error');
        setMessage('Unable to connect to the server. Please try again later.');
      });
  }, [searchParams]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md text-center">
        <div className="inline-flex h-14 w-14 rounded-2xl gradient-primary items-center justify-center mb-6">
          <GraduationCap className="h-8 w-8 text-primary-foreground" />
        </div>

        <div className="bg-card rounded-2xl p-8 shadow-elevated border border-border/50">
          {status === 'loading' && (
            <>
              <Loader2 className="h-12 w-12 text-primary mx-auto mb-4 animate-spin" />
              <h2 className="text-xl font-bold text-foreground mb-2">Verifying your email…</h2>
              <p className="text-sm text-muted-foreground">Please wait while we confirm your email address.</p>
            </>
          )}

          {status === 'success' && (
            <>
              <div className="flex justify-center mb-4">
                <div className="h-16 w-16 rounded-full bg-green-100 flex items-center justify-center">
                  <CheckCircle className="h-9 w-9 text-green-600" />
                </div>
              </div>
              <h2 className="text-xl font-bold text-foreground mb-2">Email Verified!</h2>
              <p className="text-sm text-muted-foreground mb-6 leading-relaxed">{message}</p>
              <button
                onClick={() => navigate('/pending-approval')}
                className="w-full py-3 rounded-lg gradient-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity text-sm"
              >
                View Application Status
              </button>
            </>
          )}

          {status === 'error' && (
            <>
              <div className="flex justify-center mb-4">
                <div className="h-16 w-16 rounded-full bg-red-100 flex items-center justify-center">
                  <XCircle className="h-9 w-9 text-red-600" />
                </div>
              </div>
              <h2 className="text-xl font-bold text-foreground mb-2">Verification Failed</h2>
              <p className="text-sm text-muted-foreground mb-6 leading-relaxed">{message}</p>
              <button
                onClick={() => navigate('/signup')}
                className="w-full py-3 rounded-lg gradient-primary text-primary-foreground font-semibold hover:opacity-90 transition-opacity text-sm"
              >
                Apply Again
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}