interface ListingFactsProps {
  description: string;
  sellerName: string;
  // null marks a private pickup. An empty string is an unfinished draft.
  pickupLocation: string | null;
  pickupWindow?: string;
}

export default function ListingFacts({ description, sellerName, pickupLocation, pickupWindow }: ListingFactsProps) {
  return (
    <>
      {description && (
        <div className="listing-about">
          <h2>About this item</h2>
          <p className="listing-page-description">{description}</p>
        </div>
      )}
      <dl className="listing-page-dl">
        <div>
          <dt>Seller</dt>
          <dd>{sellerName}</dd>
        </div>
        {pickupLocation !== '' && (
          <div>
            <dt>Campus pickup</dt>
            <dd>{pickupLocation ?? 'Location and time shared only with the buyer and seller.'}</dd>
            {pickupWindow && <dd>{pickupWindow}</dd>}
          </div>
        )}
      </dl>
    </>
  );
}
