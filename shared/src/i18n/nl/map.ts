import type { TranslationStrings } from '../types';

const map: TranslationStrings = {
  'map.connections': 'Verbindingen',
  'map.showConnections': 'Boekingsroutes tonen',
  'map.hideConnections': 'Boekingsroutes verbergen',
  'poi.searchThisArea': 'Dit gebied doorzoeken',
  'poi.cat.restaurants': 'Restaurants', // same-as-en
  'poi.cat.cafes': 'Cafés', // same-as-en
  'poi.cat.bars': 'Bars & uitgaan',
  'poi.cat.hotels': 'Accommodatie',
  'poi.cat.sights': 'Bezienswaardigheden',
  'poi.cat.museums': 'Musea & cultuur',
  'poi.cat.nature': 'Natuur & parken',
  'poi.cat.activities': 'Activiteiten',
  'poi.cat.bakeries': 'Bakkerijen',
  'poi.cat.groceries': 'Supermarkten',
  'poi.pluginCategories': 'Categorieën uit plugins',
  'map.showAllConnections': 'Alle boekingsroutes tonen',
  'map.hideAllConnections': 'Alle boekingsroutes verbergen',
  'map.baseLayer.default': 'Kaart',
  'map.baseLayer.satellite': 'Satelliet',
  'map.baseLayer.hiking': 'Wandelen',
  'map.baseLayer.hikingDown':
    'OpenHikingMap reageert op dit moment niet. Schakel over naar een andere kaart; je tocht blijft zoals hij is.',
  'map.baseLayer.cycle': 'Fiets',
  'map.baseLayer.cycleDown':
    'CyclOSM reageert nu niet. Schakel over naar een andere kaart; je tocht blijft zoals hij is.',
  'map.baseLayer.switchToSatellite': 'Overschakelen naar satellietweergave',
  'map.baseLayer.switchToDefault': 'Overschakelen naar kaartweergave',
  'map.location.denied':
    'Locatietoegang is geblokkeerd. Controleer de apparaatinstellingen; een geïnstalleerde app heeft een eigen locatiemachtiging, los van de browser.',
  'map.location.unavailable': 'Je locatie kon niet worden bepaald.',
  'map.location.timeout': 'Het bepalen van je locatie duurde te lang. Probeer het opnieuw met vrij zicht op de lucht.',
  'map.placeNames.show': 'Plaatsnamen tonen',
  'map.placeNames.hide': 'Plaatsnamen verbergen',
  'map.overview.show': 'Hele reis tonen',
  'map.lock.lock': 'Kaartweergave vergrendelen',
  'map.lock.unlock': 'Kaart de selectie laten volgen',
  'map.overview.hide': 'Hele reis verbergen',
  'map.overview.total': 'Totale afstand',
  'map.attribution': 'Kaartvermeldingen',
  'map.overview.distanceAtLeast': 'minstens {distance}',
  'map.overview.notRouted': 'niet berekend',
  'map.overview.unrouted': '{count} etappes konden niet worden berekend, dus de afstanden zijn onvolledig.',
  'map.overview.unrouted.one': '{count} etappe kon niet worden berekend, dus de afstanden zijn onvolledig.',
  'map.overview.dayUnrouted': '{count} etappes van deze dag konden niet worden berekend',
  'map.overview.dayUnrouted.one': '{count} etappe van deze dag kon niet worden berekend',
  'map.baseLayer.topo': 'Topografisch',
  'map.webgl2.fallback':
    'Deze browser biedt geen WebGL2, dat GL-kaarten nodig hebben, dus kaarten worden met Leaflet getoond.',
  'map.webgl2.terrain': '3D heeft WebGL2 nodig, dat deze browser niet biedt. De kaart blijft in 2D.',
  'map.offlineBasemap': 'Offline kaart',
  'map.offlineShowStored': 'Offline kaart tonen',
  'map.templateClassic': 'Kaartsjabloon in klassiek 2D',
};
export default map;
