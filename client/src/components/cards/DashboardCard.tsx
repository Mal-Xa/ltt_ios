import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

interface DashboardCardProps {
  title: string;
  value?: string | number;
  subtitle?: string;
  icon?: ReactNode;
  className?: string;
  children?: ReactNode;
  onClick?: () => void;
}

export function DashboardCard({ title, value, subtitle, icon, className, children, onClick }: DashboardCardProps) {
  return (
    <div
      onClick={onClick}
      className={cn(
        'bg-card rounded-xl p-4 md:p-5 shadow-card hover:shadow-card-hover transition-all duration-300 border border-border/50',
        onClick && 'cursor-pointer',
        className
      )}
    >
      <div className="flex items-start justify-between mb-2">
        <div className="flex-1">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          {value !== undefined && <p className="text-2xl font-bold text-foreground mt-1">{value}</p>}
          {subtitle && <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>}
        </div>
        {icon && <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">{icon}</div>}
      </div>
      {children}
    </div>
  );
}
