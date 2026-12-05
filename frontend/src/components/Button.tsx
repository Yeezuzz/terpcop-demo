import { motion, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import type { ReactNode } from 'react';
import { buttonClassName, type ButtonVariant } from './buttonStyles';

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: ButtonVariant;
  loading?: boolean;
  // Text announced and shown while loading, e.g. "Placing bid".
  loadingLabel?: string;
  block?: boolean;
  children: ReactNode;
}

export default function Button({
  variant = 'primary',
  loading = false,
  loadingLabel,
  block = false,
  disabled,
  className,
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  const reduceMotion = useReducedMotion();
  const isDisabled = disabled || loading;
  const classes = [buttonClassName(variant, block), className].filter(Boolean).join(' ');

  return (
    <motion.button
      {...rest}
      type={type}
      className={classes}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      whileTap={reduceMotion || isDisabled ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
    >
      {loading && <span className="btn__spinner" aria-hidden="true" />}
      {loading && loadingLabel ? loadingLabel : children}
    </motion.button>
  );
}
