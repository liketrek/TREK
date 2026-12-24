import { implausible } from '../../../../src/nest/mail-ingest/mail-ingest-checks';
import type { BookingImportPreviewItem } from '@trek/shared';

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** Units per euro in December 2026, for every currency the app offers. */
const PER_EURO = new Map(
  `
  AED=3.93 AFN=71.9 ALL=89.5 AMD=383 ANG=1.91 AOA=983 ARS=1740 AUD=1.65 AWG=1.91 AZN=1.82 BAM=1.96 BBD=2.14
  BDT=134 BHD=0.402 BIF=3230 BMD=1.07 BND=1.39 BOB=12.5 BRL=6.06 BSD=1.08 BTN=99.1 BWP=15.3 BYN=3.23 BZD=2.14
  CAD=1.54 CDF=2450 CHF=0.925 CLP=1080 CNH=7.18 CNY=7.17 COP=3710 CRC=474 CUP=25.7 CVE=110 CZK=24.5 DJF=190
  DKK=7.48 DOP=65.5 DZD=150 EGP=57.6 ERN=16.2 ETB=173 EUR=1.0 FJD=2.49 FKP=0.836 GBP=0.836 GEL=2.76 GGP=0.836
  GHS=12.7 GIP=0.846 GMD=79.0 GNF=9590 GTQ=8.19 GYD=226 HKD=8.39 HNL=28.7 HTG=140 HUF=367 IDR=19700 ILS=3.57
  IMP=0.836 INR=99.1 IQD=1620 IRR=2170000 ISK=136 JEP=0.836 JMD=169 JOD=0.758 JPY=173 KES=139 KGS=93.6 KHR=4360
  KMF=493 KPW=139 KRW=1430 KWD=0.333 KYD=0.896 KZT=496 LAK=24100 LBP=96700 LKR=356 LRD=172 LSL=19.1 LYD=7.0
  MAD=11.1 MDL=20.1 MGA=4940 MKD=61.6 MMK=2250 MNT=3870 MOP=8.64 MRO=438 MRU=43.8 MUR=50.8 MVR=16.5 MWK=1850
  MXN=21.4 MYR=4.47 MZN=68.1 NAD=19.1 NGN=1500 NIO=39.2 NOK=10.6 NPR=159 NZD=1.99 OMR=0.411 PAB=1.07 PEN=3.73
  PGK=4.85 PHP=68.7 PKR=296 PLN=4.44 PYG=6630 QAR=3.89 RON=5.35 RSD=118 RUB=88.4 RWF=1580 SAR=4.01 SBD=8.79
  SCR=15.6 SDG=642 SEK=11.3 SGD=1.39 SHP=0.836 SLE=25.1 SOS=611 SRD=40.0 SSP=6480 STN=24.5 SVC=9.36 SYP=131
  SZL=19.1 THB=36.5 TJS=9.91 TMT=3.74 TND=3.33 TOP=2.63 TRY=55.1 TTD=7.24 TWD=35.4 TZS=2980 UAH=48.3 UGX=4640
  USD=1.07 UYU=44.3 UZS=12900 VES=1010 VND=27900 VUV=131 WST=3.03 XAF=656 XAG=0.0259 XAU=0.000297 XCD=2.92
  XCG=1.92 XDR=0.805 XOF=656 XPD=0.00118 XPF=119 XPT=0.000814 YER=253 ZAR=19.0 ZMW=24.0 ZWG=28.5
`
    .trim()
    .split(/\s+/)
    .map((pair): [string, number] => [pair.slice(0, 3), Number(pair.slice(4))]),
);

const NOW = new Date('2026-12-01T12:00:00Z');
const refused = (price: number, priceCurrency?: string, tripCurrency?: string) => {
  const stay: BookingImportPreviewItem = {
    type: 'hotel',
    title: 'Hotel',
    confirmation_number: 'ABC123',
    _accommodation: { check_in: '2027-03-01', check_out: '2027-03-05' },
    metadata: { price, ...(priceCurrency ? { priceCurrency } : {}) },
    source: { fileName: 'mail', index: 0 },
  };
  return implausible(stay, NOW, () => true, tripCurrency);
};

describe('the price limit per currency', () => {
  it('knows a rate for every currency the app offers', () => {
    const file = path.resolve(__dirname, '../../../../../client/src/components/Budget/BudgetPanel.constants.ts');
    const list = /export const CURRENCIES = \[([^\]]*)\]/.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? '';
    const offered = [...list.matchAll(/[A-Z]{3}/g)].map(([code]) => code);
    expect(offered.length).toBeGreaterThan(100);
    expect(offered.filter((code) => !PER_EURO.has(code))).toEqual([]);
  });

  it('accepts a stay worth 20,000 euros in every one of them, named or from the trip', () => {
    const wrong = [...PER_EURO].filter(
      ([code, rate]) => refused(20_000 * rate, code) || refused(20_000 * rate, undefined, code),
    );
    expect(wrong).toEqual([]);
  });

  it('still refuses a hundred million euros in every one of them', () => {
    const metals = ['XAU', 'XPD', 'XPT'];
    const wrong = [...PER_EURO].filter(([code, rate]) => !metals.includes(code) && !refused(100_000_000 * rate, code));
    expect(wrong).toEqual([]);
  });

  it('gives a currency it does not know a generous limit, but a limit', () => {
    expect(refused(5_000_000, 'SLL')).toBe(false);
    expect(refused(1e9, 'SLL')).toBe(true);
  });
});
