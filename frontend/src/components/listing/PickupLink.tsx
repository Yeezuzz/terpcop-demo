import { Link } from 'react-router-dom';
import { buttonClassName } from '../buttonStyles';

interface PickupLinkProps {
  pickupId: string;
}

// The next step once a claim, reservation, or winning bid created a pickup.
export default function PickupLink({ pickupId }: PickupLinkProps) {
  return (
    <Link to={`/pickups/${pickupId}`} className={`${buttonClassName('primary', true)} listing-page-pickup-link`}>
      View pickup card
    </Link>
  );
}
