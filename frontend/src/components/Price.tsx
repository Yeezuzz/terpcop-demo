import { priceText } from '../format';
import type { Auction, Listing } from '../types';

interface PriceProps {
  listing: Pick<Listing, 'mode' | 'price'>;
  auction?: Pick<Auction, 'currentHighBid' | 'startingPrice'> | null;
  className?: string;
}

// Renders "Free", "$25", or "Current bid $X". Text comes from priceText().
export default function Price({ listing, auction, className }: PriceProps) {
  const classes = ['price', listing.mode === 'free' ? 'price--free' : '', className]
    .filter(Boolean)
    .join(' ');
  return <span className={classes}>{priceText(listing, auction)}</span>;
}
