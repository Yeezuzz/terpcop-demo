import type { ReactNode } from 'react';

interface ExternalLinkProps {
  href: string;
  children: ReactNode;
  className?: string;
}

// Opens in a new tab and says so: an arrow for sighted users and hidden text
// for screen readers.
export default function ExternalLink({ href, children, className }: ExternalLinkProps) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={['storefront-external-link', className].filter(Boolean).join(' ')}
    >
      {children}
      <span className="visually-hidden"> (opens in a new tab)</span>
      <span aria-hidden="true" className="storefront-external-link__icon">
        ↗
      </span>
    </a>
  );
}
