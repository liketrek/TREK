import { CarTaxiFront, MountainSnow, Plane, ReceiptText, ShoppingBag, Ticket, Utensils } from 'lucide-react';
import {
  siAirasia, siAirbnb, siAircanada, siAirfrance, siAmericanairlines, siBookingdotcom,
  siBritishairways, siDeliveroo, siDelta, siDoordash, siEmirates, siEtihadairways,
  siExpedia, siFoodpanda, siGmail, siGojek, siGrab, siHilton, siJapanairlines, siKlm,
  siKlook, siLufthansa, siLyft, siMarriott, siQatarairways, siRyanair, siSingaporeairlines,
  siSouthwestairlines, siTripadvisor, siTripdotcom, siTurkishairlines, siUber, siUbereats,
  siUnitedairlines, type SimpleIcon,
} from 'simple-icons';
import type { BookingImportPreviewItem } from '@trek/shared';
import { RES_ICONS } from '../Planner/DayPlanSidebar.constants';

const airlines = new Map<string, SimpleIcon>([
  ['AA', siAmericanairlines], ['AC', siAircanada], ['AF', siAirfrance], ['AK', siAirasia],
  ['BA', siBritishairways], ['DL', siDelta], ['EK', siEmirates], ['EY', siEtihadairways],
  ['FR', siRyanair], ['JL', siJapanairlines], ['KL', siKlm], ['LH', siLufthansa],
  ['QR', siQatarairways], ['SQ', siSingaporeairlines], ['TK', siTurkishairlines],
  ['UA', siUnitedairlines], ['WN', siSouthwestairlines], ['Z2', siAirasia],
]);

const categories = new Map(Object.entries({
  ...RES_ICONS, activity: Ticket, transport: CarTaxiFront, food: Utensils, shopping: ShoppingBag,
}));

function normalize(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

const carrierNames = [...new Set(airlines.values())];
const agencies = [siBookingdotcom, siExpedia, siTripdotcom];
const services = [
  siUbereats, siUber, siGojek, siLyft, siDoordash, siFoodpanda, siDeliveroo,
  siAirbnb, ...agencies, siKlook, siTripadvisor, siHilton, siMarriott,
];

function matchName(icons: SimpleIcon[]) {
  const names = icons.map((icon) => ({ name: ` ${normalize(icon.title)} `, icon }));
  return (value: unknown) => {
    if (typeof value !== 'string') return;
    const text = ` ${normalize(value)} `;
    return names.find(({ name }) => text.includes(name))?.icon;
  };
}

const namedCarrier = matchName(carrierNames);
const flightProvider = matchName([...carrierNames, ...agencies]);
const namedService = matchName(services);

function namedProvider(value: unknown) {
  if (typeof value !== 'string') return;
  const name = normalize(value);
  if (name === 'grab' || /^grab ?(food|car|taxi|bike|express|mart|ride|transport)\b/.test(name)) return siGrab;
  if (/^ubereats\b/.test(name)) return siUbereats;
  return namedService(name);
}

function bookingProvider({ type, metadata, title }: BookingImportPreviewItem, subject?: string) {
  if (type === 'flight') {
    const carrier = metadata?.airline ?? metadata?.carrier;
    if (typeof carrier === 'string') {
      const logo = airlines.get(carrier.trim().toUpperCase()) ?? namedCarrier(carrier);
      if (logo) return logo;
    }
    const number = metadata?.flight_number;
    if (typeof number === 'string') {
      const code = /^([A-Z0-9]{2})[ -]?\d{1,4}[A-Z]?$/.exec(number.trim().toUpperCase())?.[1];
      if (code && airlines.has(code)) return airlines.get(code);
    }
    return flightProvider(metadata?.provider) ?? flightProvider(title) ?? flightProvider(subject);
  }
  return namedProvider(metadata?.provider) ?? namedProvider(title);
}

function Logo({ icon }: { icon: SimpleIcon }) {
  return <span className="sync-service" aria-hidden="true" data-brand={icon.slug} title={icon.title}>
    <svg viewBox="0 0 24 24" width={26} height={26} fill={`#${icon.hex}`}>
      <path d={icon.path} />
    </svg>
  </span>;
}

export function GmailThumbnail() {
  return <Logo icon={siGmail} />;
}

type Props = {
  item: BookingImportPreviewItem | { merchant: string; category: string };
  ticket?: boolean;
  subject?: string;
};

export function ServiceThumbnail({ item, ticket, subject }: Props) {
  const receipt = 'merchant' in item;
  const brand = receipt ? namedProvider(item.merchant) : bookingProvider(item, subject);
  if (brand) return <Logo icon={brand} />;
  if (ticket) return <>
    <MountainSnow className="sync-mountains" size={64} strokeWidth={1} />
    <Plane className="sync-plane" size={23} />
  </>;
  const Icon = categories.get(receipt ? item.category : item.type) ?? ReceiptText;
  return <span className="sync-service" aria-hidden="true"><Icon size={20} /></span>;
}