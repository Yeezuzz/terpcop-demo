// Shared display formatting. Keep wording consistent across screens.

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatMoney(amount: number): string {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

// Drop dates are ISO dates (YYYY-MM-DD) or the literal 'TBD'.
export function formatDropDate(date: string): string {
  if (date === 'TBD') return 'Date TBD';
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'Date TBD';
  return parsed.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const timeFormat: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' };

// "Thu, Dec 10, 12:00 PM – 2:00 PM"
export function formatWindow(startIso: string, endIso: string): string {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 'Time TBD';
  const day = start.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  const sameDay = start.toDateString() === end.toDateString();
  const endText = sameDay
    ? end.toLocaleTimeString(undefined, timeFormat)
    : `${end.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${end.toLocaleTimeString(undefined, timeFormat)}`;
  return `${day}, ${start.toLocaleTimeString(undefined, timeFormat)} – ${endText}`;
}

// Countdown text for a remaining duration in milliseconds.
export function formatRemaining(ms: number): string {
  if (ms <= 0) return 'Ended';
  const totalSeconds = Math.floor(ms / 1000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s left`;
}

export function initials(text: string): string {
  const words = text
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !/^\d/.test(word));
  return words
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
}

// The one price line for a listing: "Free", "$25", or "Current bid $X".
// Auctions without bids show the starting price as the current bid.
export function priceText(
  listing: { mode: 'free' | 'fixed' | 'auction'; price: number | null },
  auction?: { currentHighBid: number | null; startingPrice: number } | null,
): string {
  if (listing.mode === 'free') return 'Free';
  if (listing.mode === 'auction') {
    const amount = auction?.currentHighBid ?? auction?.startingPrice ?? listing.price ?? 0;
    return `Current bid ${formatMoney(amount)}`;
  }
  return formatMoney(listing.price ?? 0);
}
