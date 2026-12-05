export type ButtonVariant = 'primary' | 'secondary' | 'ghost';

// Class names for anything that should look like a Button, e.g. a router Link:
// <Link className={buttonClassName('secondary')} to="/sell">Sell</Link>
export function buttonClassName(variant: ButtonVariant = 'primary', block = false): string {
  return ['btn', `btn--${variant}`, block ? 'btn--block' : ''].filter(Boolean).join(' ');
}
