import { Link } from 'react-router-dom';
import { formatWindow } from '../../format';
import type { PickupDetails } from '../../types';
import ListingPhoto from '../ListingPhoto';
import SizeBadge from '../SizeBadge';
import { pickupModeLine, type PickupRole } from './pickupText';

interface PickupListItemProps {
  details: PickupDetails;
  role: PickupRole;
}

// One row in My pickups. The whole card links to the pickup detail page.
export default function PickupListItem({ details, role }: PickupListItemProps) {
  const { pickup, listing, buyer, seller } = details;
  const otherLabel = role === 'buyer' ? 'From' : 'To';
  const otherName = role === 'buyer' ? seller.name : buyer.name;

  return (
    <li>
      <Link to={`/pickups/${pickup.id}`} className="pickup-row">
        <ListingPhoto listing={listing} className="pickup-row__photo" decorative />
        <div className="pickup-row__body">
          <h3 className="pickup-row__title">{listing.title}</h3>
          <p className="pickup-row__mode">{pickupModeLine(details, role)}</p>
          <dl className="pickup-row__facts">
            <div>
              <dt>{otherLabel}</dt>
              <dd>{otherName}</dd>
            </div>
            <div>
              <dt>Where</dt>
              <dd>{pickup.location}</dd>
            </div>
            <div>
              <dt>When</dt>
              <dd>
                <time dateTime={pickup.windowStart}>
                  {formatWindow(pickup.windowStart, pickup.windowEnd)}
                </time>
              </dd>
            </div>
          </dl>
          <SizeBadge size={listing.size} />
        </div>
        <span className="pickup-row__chevron" aria-hidden="true">
          ›
        </span>
      </Link>
    </li>
  );
}
