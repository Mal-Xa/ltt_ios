import { useAuthStore } from '@/stores/authStore';
import { GraduationCap, Clock, LogOut, BookOpen } from 'lucide-react';

export default function BatchPendingPage() {
  const { user, logout } = useAuthStore();

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md text-center">
        {/* Logo */}
        <div className="inline-flex h-14 w-14 rounded-2xl gradient-primary items-center justify-center mb-6">
          <GraduationCap className="h-8 w-8 text-primary-foreground" />
        </div>

        <div className="bg-card rounded-2xl p-8 shadow-elevated border border-border/50">
          {/* Icon */}
          <div className="flex justify-center mb-5">
            <div className="h-20 w-20 rounded-full bg-amber-50 border-2 border-amber-200 flex items-center justify-center">
              <Clock className="h-10 w-10 text-amber-500" />
            </div>
          </div>

          <h2 className="text-xl font-bold text-foreground mb-2">
            Welcome, {user?.name?.split(' ')[0]}! 👋
          </h2>
          <p className="text-base font-semibold text-amber-600 mb-3">
            Your admission has been approved!
          </p>
          <p className="text-sm text-muted-foreground leading-relaxed mb-6">
            Our team is currently setting up your batch. You'll receive an email notification
            as soon as your batch is assigned, and you'll be able to access all your
            course materials right away.
          </p>

          {/* Info box */}
          <div className="bg-muted/50 rounded-xl p-4 text-left mb-6 space-y-2">
            {user?.student_id && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Student ID</span>
                <span className="font-mono font-semibold text-foreground">{user.student_id}</span>
              </div>
            )}
            {user?.email && (
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Email</span>
                <span className="text-foreground">{user.email}</span>
              </div>
            )}
            <div className="flex items-center gap-2 pt-1">
              <BookOpen className="h-4 w-4 text-primary" />
              <span className="text-sm text-muted-foreground">
                Please check your email inbox for updates from our team.
              </span>
            </div>
          </div>

          {/* Logout */}
          <button
            onClick={() => logout()}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg border border-border text-muted-foreground text-sm hover:bg-muted/50 transition-colors"
          >
            <LogOut className="h-4 w-4" /> Sign Out
          </button>
        </div>

        <p className="text-xs text-muted-foreground mt-4">
          If you have questions, please contact your institution.
        </p>
      </div>
    </div>
  );
}
