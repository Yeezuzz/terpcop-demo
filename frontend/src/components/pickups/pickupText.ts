import { formatMoney } from '../../format';
import type { PickupDetails, UserId } from '../../types';

export type PickupRole = 'buyer' | 'seller';

// The acting user's side of a pickup, or null if they are not a participant.
export function pickupRole(details: PickupDetails, userId: UserId): PickupRole | null {
  if (details.pickup.buyerId === userId) return 'buyer';
  if (details.pickup.sellerId === userId) return 'seller';
  return null;
}

// "Free claim" / "Pay $25 at pickup" / "Winning bid $27, pay at pickup".
// Sellers see the same line phrased as collecting instead of paying.
export function pickupModeLine(details: PickupDetails, role: PickupRole | null): string {
  const { mode, amount } = details.pickup;
  if (mode === 'free' || amount === null) return 'Free claim';
  const verb = role === 'seller' ? 'collect' : 'pay';
  const money = formatMoney(amount);
  if (mode === 'auction') return `Winning bid ${money}, ${verb} at pickup`;
  return role === 'seller' ? `Collect ${money} at pickup` : `Pay ${money} at pickup`;
}

// Who meets whom, from the acting user's point of view.
// "You (Alex) pick up from Sam." / "You (Sam) hand off to Alex."
export function pickupMeetingLine(details: PickupDetails, role: PickupRole | null): string {
  const { buyer, seller } = details;
  if (role === 'buyer') return `You (${buyer.name}) pick up from ${seller.name}.`;
  if (role === 'seller') return `You (${seller.name}) hand off to ${buyer.name}.`;
  return `${buyer.name} picks up from ${seller.name}.`;
}
