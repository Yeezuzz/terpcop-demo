import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode, Ref } from 'react';

interface SellStepProps {
  step: number;
  total: number;
  title: string;
  description?: ReactNode;
  // Lets the page move focus to this step's heading.
  headingRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
}

// One numbered step of the sell flow. Fades in when revealed, unless the
// user prefers reduced motion.
export default function SellStep({
  step,
  total,
  title,
  description,
  headingRef,
  children,
}: SellStepProps) {
  const reduceMotion = useReducedMotion();
  const headingId = `sell-step-${step}-heading`;
  return (
    <motion.section
      className="sell-step"
      aria-labelledby={headingId}
      initial={reduceMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
    >
      <header className="sell-step__header">
        <p className="sell-step__count">
          Step {step} of {total}
        </p>
        <h2 className="sell-step__title" id={headingId} ref={headingRef} tabIndex={-1}>
          {title}
        </h2>
        {description && <p className="sell-step__description muted">{description}</p>}
      </header>
      <div className="sell-step__body">{children}</div>
    </motion.section>
  );
}
