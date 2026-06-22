import { useNavigate } from 'react-router-dom';
import { GraduationCap, Clock, CheckCircle, Mail, ShieldCheck, LogIn } from 'lucide-react';

export default function PendingApprovalPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">

        {/* Logo */}
        <div className="text-center mb-6">
          <div className="inline-flex h-14 w-14 rounded-2xl gradient-primary items-center justify-center">
            <GraduationCap className="h-8 w-8 text-primary-foreground" />
          </div>
          <p className="mt-3 text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground/80">Developed by Sisep Solutions</p>
        </div>

        <div className="bg-card rounded-2xl p-8 shadow-elevated border border-border/50 text-center">

          {/* Status icon stack */}
          <div className="flex justify-center mb-6">
            <div className="relative">
              <div className="h-20 w-20 rounded-full bg-green-50 border-2 border-green-200 flex items-center justify-center">
                <CheckCircle className="h-10 w-10 text-green-500" />
              </div>
              {/* Badge */}
              <div className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-amber-100 border-2 border-white flex items-center justify-center">
                <Clock className="h-4 w-4 text-amber-500" />
              </div>
            </div>
          </div>

          <h2 className="text-xl font-bold text-foreground mb-1">
            Email Verified Successfully!
          </h2>
          <p className="text-amber-600 font-semibold text-sm mb-4">
            Your account is awaiting admin approval
          </p>
          <p className="text-sm text-muted-foreground leading-relaxed mb-6">
            Your email has been confirmed. Our admin team will review your
            admission request and get back to you shortly.
          </p>

          {/* Steps */}
          <div className="bg-muted/40 rounded-xl p-4 text-left space-y-3 mb-6">
            <div className="flex items-center gap-3">
              <div className="h-7 w-7 rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
                <CheckCircle className="h-4 w-4 text-green-600" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Email verified</p>
                <p className="text-xs text-muted-foreground">Your email address has been confirmed</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="h-7 w-7 rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
                <ShieldCheck className="h-4 w-4 text-amber-500" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Admin review</p>
                <p className="text-xs text-muted-foreground">Your application is being reviewed — usually 1–2 business days</p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center flex-shrink-0">
                <Mail className="h-4 w-4 text-muted-foreground" />
              </div>
              <div>
                <p className="text-sm font-semibold text-muted-foreground">Receive credentials</p>
                <p className="text-xs text-muted-foreground">You'll get an email with your login details once approved</p>
              </div>
            </div>
          </div>

          {/* Notice */}
          <div className="bg-blue-50 border border-blue-100 rounded-lg px-4 py-3 mb-6 text-left">
            <p className="text-xs text-blue-700 leading-relaxed">
              <span className="font-semibold">Note:</span> You cannot log in until your application has been approved by the admin. Please wait for the confirmation email.
            </p>
          </div>

          <button
            onClick={() => navigate('/signup')}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-border text-muted-foreground text-sm hover:bg-muted/50 transition-colors"
          >
            <LogIn className="h-4 w-4" />
            Back to Apply Page
          </button>
        </div>

        <p className="text-xs text-muted-foreground text-center mt-4">
          Questions? Contact your institution for assistance.
        </p>
      </div>
    </div>
  );
}
