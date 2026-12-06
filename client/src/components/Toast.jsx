import React from 'react';
import { CheckCircle2, AlertCircle, Info } from 'lucide-react';

export default function Toast({ toasts }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div className="toast-container" aria-live="polite" aria-atomic="true">
      {toasts.map((toast) => {
        const type = toast.type || 'info';
        return (
          <div key={toast.id} className={`toast ${type}`} role="status">
            {type === 'success' && <CheckCircle2 size={18} color="var(--success)" />}
            {type === 'error' && <AlertCircle size={18} color="var(--danger-text)" />}
            {type === 'info' && <Info size={18} color="var(--accent-secondary)" />}
            <span>{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
