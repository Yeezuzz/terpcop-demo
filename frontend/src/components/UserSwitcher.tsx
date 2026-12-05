import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { PROFILES, setCurrentUser, useCurrentUser } from '../session';
import type { UserId } from '../types';
import './pickups/user-switcher.css';

// Demo account switcher for the top bar. Shows the acting user at a glance and
// opens a small menu to act as Sam, Alex, or Blake. Switching calls
// setCurrentUser; App remounts the page so its data reloads.
export default function UserSwitcher() {
  const user = useCurrentUser();
  const [open, setOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const menuId = useId();

  // Focus the acting user's item when the menu opens.
  useEffect(() => {
    if (!open) return;
    const index = PROFILES.findIndex((profile) => profile.id === user.id);
    itemRefs.current[Math.max(index, 0)]?.focus();
    // Only when the menu opens, not when the user changes while open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Close on outside click or tap.
  useEffect(() => {
    if (!open) return undefined;
    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  function closeAndFocusTrigger() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function choose(id: UserId) {
    const profile = PROFILES.find((item) => item.id === id);
    if (id !== user.id) {
      setCurrentUser(id);
      if (profile) setAnnouncement(`Now acting as ${profile.name}, ${profile.roleLabel}.`);
    }
    closeAndFocusTrigger();
  }

  function handleTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
    }
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = itemRefs.current.filter((item): item is HTMLButtonElement => item !== null);
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    let next: number;

    switch (event.key) {
      case 'ArrowDown':
        next = (current + 1) % items.length;
        break;
      case 'ArrowUp':
        next = (current - 1 + items.length) % items.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = items.length - 1;
        break;
      case 'Escape':
        event.preventDefault();
        closeAndFocusTrigger();
        return;
      case 'Tab':
        // Let focus move on naturally and close behind it.
        setOpen(false);
        return;
      default:
        return;
    }

    event.preventDefault();
    items[next]?.focus();
  }

  return (
    <div className="user-switcher" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="user-switcher__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="user-switcher__avatar" aria-hidden="true">
          {user.name.charAt(0)}
        </span>
        <span className="user-switcher__text">
          <span className="user-switcher__caption">Demo accounts</span>
          <span className="user-switcher__current">
            <span className="visually-hidden">, acting as </span>
            {user.name}
            <span aria-hidden="true"> · </span>
            <span className="visually-hidden">, </span>
            {user.roleLabel}
          </span>
        </span>
        <svg
          className="user-switcher__caret"
          viewBox="0 0 12 12"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M2.5 4.5L6 8l3.5-3.5" />
        </svg>
      </button>

      {open && (
        <div
          id={menuId}
          className="user-switcher__menu"
          role="menu"
          aria-label="Demo accounts"
          onKeyDown={handleMenuKeyDown}
        >
          {PROFILES.map((profile, index) => {
            const selected = profile.id === user.id;
            return (
              <button
                key={profile.id}
                ref={(element) => {
                  itemRefs.current[index] = element;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                tabIndex={-1}
                className="user-switcher__item"
                onClick={() => choose(profile.id)}
              >
                <span className="user-switcher__avatar" aria-hidden="true">
                  {profile.name.charAt(0)}
                </span>
                <span className="user-switcher__item-text">
                  <span className="user-switcher__item-name">{profile.name}</span>
                  <span className="user-switcher__item-role">{profile.roleLabel}</span>
                </span>
                <svg
                  className="user-switcher__check"
                  viewBox="0 0 16 16"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M3 8.5l3 3 7-7" />
                </svg>
              </button>
            );
          })}
        </div>
      )}

      <span className="visually-hidden" role="status">
        {announcement}
      </span>
    </div>
  );
}
