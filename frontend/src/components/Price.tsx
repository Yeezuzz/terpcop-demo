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
  const classes = ['price', listing.mode === 'free' && 'price--free', listing.mode === 'fixed' && 'price--asking', className]
    .filter(Boolean)
    .join(' ');
  const price = <span className={classes}>{priceText(listing, auction)}</span>;
  const offer = eligibleRetailOffer(listing.mode, listing.price, listing.retailComparison);
  return offer ? <span className="price-with-retail">{price}<RetailComparison offer={offer} showSource /></span> : price;
}
