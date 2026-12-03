import React from 'react';

export default function WindowCard({
  title,
  icon = null,
  action = null,
  className = '',
  bodyStyle = {},
  children,
  ...props
}) {
  return (
    <div className={`window-card ${className}`} {...props}>
      {title && (
        <div className="window-card-header">
          <div className="flex items-center gap-sm">
            {icon}
            <span>{title}</span>
          </div>
          {action}
        </div>
      )}
      <div className="window-card-body" style={bodyStyle}>
        {children}
      </div>
    </div>
  );
}
