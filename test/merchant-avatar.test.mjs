import test from 'node:test';
import assert from 'node:assert/strict';
import { matchMerchantBrand } from '../src/components/MerchantAvatar.tsx';

test('matchMerchantBrand matches observed US merchant descriptors accurately', () => {
  const cases = [
    ['BEST BUY 0001530', 'bestbuy.com'],
    ['ROSS STORE #2241', 'rossstores.com'],
    ['WAL-MART #0908', 'walmart.com'],
    ['BOX LUNCH #4807', 'boxlunch.com'],
    ["VICTORIA'S SECRET #1493", 'victoriassecret.com'],
    ['SQ *HOLLYWOOD HEROES AND', 'squareup.com'],
    ['NikePOS_US', 'nike.com'],
    ['Adidas AMERICA, INC.', 'adidas.com'],
    ['Vans Orlando', 'vans.com'],
    ['LACOSTE #475 ORLANDO PRI', 'lacoste.com'],
    ['HURLEYORLANDOINTXXX103', 'hurley.com'],
    ['HAAGEN-DAZS 10521', 'icecream.com'],
    ['IHOP 360093', 'ihop.com'],
    ['TARGET 0001234', 'target.com'],
    ['PUBLIX #0812', 'publix.com'],
    ['CVS/PHARMACY #0412', 'cvs.com'],
    ['FIVE GUYS 0312', 'fiveguys.com'],
    ['EL CORTE INGLES MADRID', 'elcorteingles.es'],
    ['GALERIES LAFAYETTE PARIS', 'galerieslafayette.com'],
    ['PRIMARK GRAN VIA', 'primark.com'],
    ['LOUIS VUITTON CHAMPS ELYSEES', 'louisvuitton.com'],
    ['TIFFANY & CO NYC', 'tiffany.com'],
    ['LIDL LISBOA', 'lidl.com'],
    ['MERCADONA BARCELONA', 'mercadona.es'],
    ['PRET A MANGER LONDON', 'pret.com'],
    ['TAP AIR PORTUGAL', 'flytap.com'],
    ['RYANAIR DUBLIN', 'ryanair.com'],
    ['EUROSTAR LONDON ST PANCRAS', 'eurostar.com'],
    ['TRENITALIA ROMA TERMINI', 'trenitalia.com'],
    ['GETYOURGUIDE BERLIN', 'getyourguide.com'],
    ['UNIVERSAL ORLANDO RESORT', 'universalorlando.com'],
    ['AIRALO ESIM', 'airalo.com'],
    ['BOLT.EU LISBOA', 'bolt.eu'],
  ];

  for (const [desc, expectedDomain] of cases) {
    const matched = matchMerchantBrand(desc);
    assert.ok(matched, `Expected brand match for "${desc}"`);
    assert.equal(matched.domain, expectedDomain);
  }
});
