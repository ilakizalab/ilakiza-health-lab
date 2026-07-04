/**
 * PageHeader — consistent teal-accented header used on every content page.
 * Renders a left border accent line, icon, title, and optional right-side actions.
 */
import type { ReactNode, ElementType } from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  icon: ElementType;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  className?: string;
}

export default function PageHeader({
  icon: Icon,
  title,
  subtitle,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn('flex items-start justify-between gap-3 mb-5', className)}>
      <div className="flex items-start gap-3 min-w-0">
        {/* Teal left-accent bar + icon */}
        <div className="flex items-center gap-2 shrink-0 mt-0.5">
          <span className="w-1 h-8 rounded-full bg-primary shrink-0" />
          <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <Icon className="w-4 h-4 text-primary" />
          </div>
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-balance text-foreground leading-tight">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-0.5 text-pretty">{subtitle}</p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}
