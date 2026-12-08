import { Lamp } from '../ShelfObjects';

export default function SellerShelf({ lamp = false }: { lamp?: boolean }) {
  return (
    <svg className="sell-shelf" viewBox={lamp ? '0 0 480 288' : '0 195 480 86'}
      aria-hidden="true" fill="none" stroke="#555549" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
      {lamp && <path d="m139 109 33-14 189 116-177 21z" fill="#fff1b9" stroke="none" />}
      <path d="m18 222 361-22 82 26-359 27z" fill="#fffef9" />
      <path d="m18 222 84 31v7l-84-31zm84 31 359-27v7l-359 27z" fill="#ecebe2" />
      <path d="M84 249v14l12-9m308-16v12l12-14" />
      {lamp && <g transform="translate(107 220) scale(1.43)"><g className="shelf-object"><Lamp /></g></g>}
    </svg>
  );
}
