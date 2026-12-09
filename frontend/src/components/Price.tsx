import { formatMoney } from '../format';
import { eligibleRetailOffer } from '../retailComparison';
import type { Auction, Listing } from '../types';
import RetailComparison from './RetailComparison';

interface PriceProps {
  listing: Pick<Listing, 'mode' | 'price' | 'retailComparison'>;
  auction?: Pick<Auction, 'currentHighBid' | 'startingPrice'> | null;
  className?: string;
}

export default function Price({ listing, auction, className }: PriceProps) {
  const amount = auction?.currentHighBid ?? auction?.startingPrice ?? listing.price;
  const offer = eligibleRetailOffer(listing.mode, amount, listing.retailComparison);
  const classes = ['price', listing.mode === 'free' && 'price--free', offer && 'price--asking', className]
    .filter(Boolean)
    .join(' ');
  const price = <span className={classes}>{listing.mode === 'free' ? 'Free' : formatMoney(amount ?? 0)}</span>;
  return offer ? <RetailComparison offer={offer} showSource>{price}</RetailComparison> : price;
}
