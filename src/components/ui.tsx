"use client";

import { useId, type CSSProperties, type ReactNode } from 'react';
import { Check } from 'lucide-react';

export function SectionHeading({ number, title, icon }: { number?: string; title: string; icon?: ReactNode }) {
  return (
    <div className="section-heading">
      <div>{number && <span>{number}</span>}<h3>{title}</h3></div>
      {icon && <span className="section-icon">{icon}</span>}
    </div>
  );
}

export function Group({ number, title, icon, children, hint, disabled }: { number?: string; title: string; icon?: ReactNode; children: ReactNode; hint?: string; disabled?: boolean }) {
  return (
    <section className="control-section">
      {title && <SectionHeading number={number} title={title} icon={icon} />}
      {hint && <p className="section-hint">{hint}</p>}
      <div className={`control-stack ${disabled ? 'disabled' : ''}`}>{children}</div>
    </section>
  );
}

export function Slider({ label, value, display, min, max, step, onChange, disabled, hint }: {
  label: string; value: number; display: string; min: number; max: number; step: number;
  onChange: (value: number) => void; disabled?: boolean; hint?: string;
}) {
  const id = useId();
  const percent = Math.max(0, Math.min(100, (value - min) / (max - min || 1) * 100));
  return (
    <div className={`range-control ${disabled ? 'disabled' : ''}`}>
      <div className="range-label"><label htmlFor={id}>{label}</label><output htmlFor={id}>{display}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={event => onChange(Number(event.target.value))} style={{ '--progress': `${percent}%` } as CSSProperties} />
      {hint && <p className="range-hint">{hint}</p>}
    </div>
  );
}

export function Toggle({ label, description, checked, onChange, icon }: { label: string; description?: string; checked: boolean; onChange: (value: boolean) => void; icon?: ReactNode }) {
  return (
    <div className="toggle-row">
      <div className="toggle-copy">
        <span className="toggle-label">{icon}{label}</span>
        {description && <span className="toggle-description">{description}</span>}
      </div>
      <button type="button" className={`switch ${checked ? 'on' : ''}`} role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}><span /></button>
    </div>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  hint?: string;
  disabled?: boolean;
}

export function Segmented<T extends string>({ label, value, options, onChange, columns }: {
  label?: string; value: T; options: SegmentOption<T>[]; onChange: (value: T) => void; columns?: number;
}) {
  return (
    <div className="segmented-field">
      {label && <div className="field-label">{label}</div>}
      <div className="segmented" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${columns ?? options.length}, minmax(0, 1fr))` }}>
        {options.map(option => (
          <button key={option.value} type="button" role="radio" aria-checked={value === option.value} disabled={option.disabled}
            className={value === option.value ? 'active' : ''} onClick={() => onChange(option.value)} title={option.hint}>
            {option.icon}<span>{option.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Swatches({ label, value, colors, onChange, custom = true, customActive }: {
  label?: string; value: string; colors: { color: string; label?: string; sub?: string }[]; onChange: (color: string) => void;
  custom?: boolean; customActive?: boolean;
}) {
  const id = useId();
  const known = customActive === undefined ? colors.some(entry => entry.color.toLowerCase() === value.toLowerCase()) : !customActive;
  return (
    <div className="swatch-field">
      {label && <div className="field-label">{label}</div>}
      <div className="swatches">
        {colors.map(entry => (
          <button key={entry.color} type="button" className={`swatch ${entry.color.toLowerCase() === value.toLowerCase() ? 'active' : ''} ${entry.label ? 'labelled' : ''}`}
            onClick={() => onChange(entry.color)} aria-label={entry.label ?? entry.color} title={entry.label ?? entry.color}>
            <span className="swatch-color" style={{ background: entry.color }}>{entry.color.toLowerCase() === value.toLowerCase() && <Check size={12} />}</span>
            {entry.label && <span className="swatch-text"><b>{entry.label}</b>{entry.sub && <small>{entry.sub}</small>}</span>}
          </button>
        ))}
        {custom && (
          <label className={`swatch custom ${!known ? 'active' : ''}`} htmlFor={id} title="Свой цвет">
            <span className="swatch-color" style={{ background: !known ? value : 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }} />
            <input id={id} type="color" value={value} onChange={event => onChange(event.target.value)} aria-label="Выбрать свой цвет" />
          </label>
        )}
      </div>
    </div>
  );
}

export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) {
  return <p className={`print-note ${tone === 'warn' ? 'warn' : ''}`}>{children}</p>;
}
