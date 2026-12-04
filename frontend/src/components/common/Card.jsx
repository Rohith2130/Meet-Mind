import React from 'react';

export default function Card({
  title,
  subtitle,
  icon: Icon,
  action,
  actions,
  children,
  className = '',
  hover = false,
  footer,
}) {
  const headerAction = action || actions;
  return (
    <div
      className={`glass-card rounded-xl p-5 md:p-6 ${
        hover ? 'glass-card-hover' : ''
      } ${className}`}
    >
      {(title || subtitle || Icon || headerAction) && (
        <div className="flex items-start justify-between gap-4 mb-4 pb-3 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            {Icon && (
              <div className="w-9 h-9 rounded-lg bg-brand-500/10 border border-brand-500/20 flex items-center justify-center text-brand-400 shrink-0">
                <Icon className="w-5 h-5" />
              </div>
            )}
            <div>
              {title && (
                <h3 className="text-base font-semibold text-slate-100">{title}</h3>
              )}
              {subtitle && (
                <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
              )}
            </div>
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>
      )}

      <div>{children}</div>

      {footer && (
        <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
          {footer}
        </div>
      )}
    </div>
  );
}
