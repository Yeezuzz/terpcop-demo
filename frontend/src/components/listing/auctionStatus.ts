import { formatMoney } from '../../format';
import type { AuctionState, UserId } from '../../types';

export type ViewerStatus = 'leading' | 'outbid' | 'won' | 'ended';

// Leading / Outbid / Won / Ended for the acting user, or null when they have
// not bid on a running auction.
export function viewerStatus(state: AuctionState, userId: UserId): ViewerStatus | null {
  if (state.phase) {
    if (state.phase === 'expired') return null;
    if (state.phase === 'closed') return state.callerStatus === 'won' ? 'won' : 'ended';
    return state.callerStatus === 'leading' || state.callerStatus === 'outbid' ? state.callerStatus : null;
  }
  const isLeader = state.auction.leaderId === userId;
  if (state.ended) return isLeader ? 'won' : 'ended';
  if (isLeader) return 'leading';
  if (state.bids.some((bid) => bid.bidderId === userId)) return 'outbid';
  return null;
}

export function currentBidAmount(state: AuctionState): number {
  return state.auction.currentHighBid ?? state.auction.startingPrice;
}

// One sentence for the polite live region. Changes only when the status or
// the high bid changes, never on countdown ticks.
export function statusSentence(
  state: AuctionState,
  status: ViewerStatus | null,
  isSeller: boolean,
): string {
  const high = state.auction.currentHighBid;
  if (state.phase === 'expired') return 'Bidding has closed. Finalization is available.';
  if (isSeller) {
    if (!state.ended) return high === null ? '' : `Current bid ${formatMoney(high)}.`;
    return high === null
      ? 'Your auction ended with no bids.'
      : `Your auction ended. Winning bid ${formatMoney(high)}. The pickup card is ready.`;
  }
  switch (status) {
    case 'won':
      return `You won this auction at ${formatMoney(high ?? 0)}. Your pickup card is ready.`;
    case 'ended':
      return high === null ? 'This auction ended with no bids.' : 'This auction has ended.';
    case 'leading':
      return `You're leading at ${formatMoney(high ?? 0)}.`;
    case 'outbid':
      return `You've been outbid. Current bid ${formatMoney(high ?? 0)}.`;
    default:
      return '';
  }
}
