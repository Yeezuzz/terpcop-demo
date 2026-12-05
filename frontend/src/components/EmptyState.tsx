import type { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  // Heading level for the title; pick the one that fits the page outline.
  headingLevel?: 2 | 3;
}

export default function EmptyState({ title, body, action, headingLevel = 2 }: EmptyStateProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div className="empty-state">
      <Heading>{title}</Heading>
      {body && <p className="empty-state__body">{body}</p>}
      {action}
    </div>
  );
}
