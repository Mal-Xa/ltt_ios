import { useEffect, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { cn } from '@/lib/utils';

type ThemeToggleProps = {
  className?: string;
  showLabel?: boolean;
};

const THEME_TRANSITION_MS = 750;

export function ThemeToggle({ className, showLabel = false }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();
  const isDark = theme === 'dark';
  const [themeGlow, setThemeGlow] = useState(false);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      if (typeof document !== 'undefined') {
        document.documentElement.classList.remove('theme-transition');
      }
    };
  }, []);

  const triggerThemeToggle = () => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.add('theme-transition');
    }

    setTheme(isDark ? 'light' : 'dark');
    setThemeGlow(true);

    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => {
      setThemeGlow(false);
      document.documentElement.classList.remove('theme-transition');
      timeoutRef.current = null;
    }, THEME_TRANSITION_MS);
  };

  return (
    <button
      type="button"
      onClick={triggerThemeToggle}
      className={cn(
        'group relative inline-flex items-center gap-2 overflow-hidden rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-primary transition-all active:scale-[0.97] hover:bg-primary/5 hover:shadow-[0_0_0_1px_hsl(var(--primary)/0.35),0_0_18px_hsl(var(--primary)/0.22)]',
        themeGlow && 'shadow-[0_0_0_1px_hsl(var(--primary)/0.45),0_0_22px_hsl(var(--primary)/0.35)]',
        className,
      )}
      style={{ transitionDuration: `${THEME_TRANSITION_MS}ms` }}
      aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
      title={`Switch to ${isDark ? 'light' : 'dark'} mode`}
    >
      {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      {showLabel && <span>{isDark ? 'Day' : 'Night'}</span>}
    </button>
  );
}
