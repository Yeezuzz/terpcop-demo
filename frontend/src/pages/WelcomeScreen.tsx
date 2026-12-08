import { Link } from 'react-router-dom';
import { buttonClassName } from '../components/buttonStyles';
import MarketplaceShelf from '../components/MarketplaceShelf';
import { SHOP_PATH } from '../marketplaceRoutes';
import { SIGN_IN_PATH } from '../signInRedirect';
import './welcome-screen.css';

export default function WelcomeScreen() {
  return (
    <section className="welcome-screen" aria-labelledby="welcome-wordmark">
      <div className="welcome-screen__copy">
        <svg className="welcome-screen__turtle" viewBox="0 0 52 46" aria-hidden="true">
          <g stroke="#262720" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round">
            <path fill="#ffdc40" d="m11 29-3 7q0 2 4 1l5-6m12-1 4 6q4 1 4-2l-1-7M7 24l-5 2 6 3m26-8 5-5q5-5 10-2 4 4 0 8-3 3-8 2l-7 6z" />
            <path fill="#ffdc40" d="M6 27c1-11 8-19 19-19 10 0 15 8 15 16-9 7-24 10-34 3z" />
            <path fill="none" d="M7 24q13 6 32-4m-26 5 3-9 7-4 8 3 2 7m-17-6-5-1m12-3 1-4m7 7 5-2m-18 4 4 6 8-2" />
            <circle fill="#262720" stroke="none" cx="46.3" cy="16.7" r="1.3" />
          </g>
        </svg>
        <h1 id="welcome-wordmark" className="wordmark">Terp<span>Cop</span></h1>
        <p>Buy, sell, and pass it on with other UMD students.</p>
        <div className="welcome-screen__actions">
          <Link to={SHOP_PATH} className={buttonClassName('primary')}>Shop as guest</Link>
          <Link to={SIGN_IN_PATH} className={buttonClassName('secondary')}>Sign in</Link>
        </div>
      </div>
      <MarketplaceShelf />
    </section>
  );
}
