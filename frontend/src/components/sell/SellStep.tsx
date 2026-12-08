import type { ReactNode, Ref } from 'react';

interface SellStepProps {
  step: number;
  total: number;
  title: string;
  active: boolean;
  summary?: string;
  onOpen?: () => void;
  onContinue?: () => void;
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}

export default function SellStep({ step, total, title, active, summary, onOpen, onContinue, headingRef, children }: SellStepProps) {
  const headingId = `sell-step-${step}-heading`;
  const panelId = `sell-step-${step}-body`;
  return (
    <section className={`sell-step${active ? ' sell-step--active' : ''}`} data-step={step} aria-labelledby={headingId}>
      <header className="sell-step__header">
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="sell-step__title">
          {!active && onOpen ? <button type="button" className="sell-step__toggle" onClick={onOpen}
            aria-expanded={false} aria-controls={panelId}>
            <span>{title}</span><span aria-hidden="true">↗</span>
          </button> : title}
        </h2>
        {active ? <p className="sell-step__count">Step {step} of {total}</p> : <p className="sell-step__summary">{summary}</p>}
      </header>
      <div id={panelId} className="sell-step__body" hidden={!active}>
        {children}
        {onContinue && <button className="btn btn--secondary sell-continue" type="button" onClick={onContinue}>Continue →</button>}
      </div>
    </section>
  );
}
