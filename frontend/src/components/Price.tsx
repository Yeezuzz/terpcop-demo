import { priceText } from '../format';
import { eligibleRetailOffer } from '../retailComparison';
import type { Auction, Listing } from '../types';
import RetailComparison from './RetailComparison';

interface PriceProps {
  listing: Pick<Listing, 'mode' | 'price' | 'retailComparison'>;
  auction?: Pick<Auction, 'currentHighBid' | 'startingPrice'> | null;
  className?: string;
}

// Renders "Free", "$25", or "Current bid $X". Text comes from priceText().
export default function Price({ listing, auction, className }: PriceProps) {
  const offer = eligibleRetailOffer(listing.mode, listing.price, listing.retailComparison);
  const classes = ['price', listing.mode === 'free' && 'price--free', offer && 'price--asking', className]
    .filter(Boolean)
    .join(' ');
  const price = <span className={classes}>{priceText(listing, auction)}</span>;
  return offer ? <RetailComparison offer={offer} showSource>{price}</RetailComparison> : price;
}
