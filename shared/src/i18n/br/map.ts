import type { TranslationStrings } from '../types';

const map: TranslationStrings = {
  'map.connections': 'Conexões',
  'map.showConnections': 'Mostrar rotas de reservas',
  'map.hideConnections': 'Ocultar rotas de reservas',
  'poi.searchThisArea': 'Pesquisar nesta área',
  'poi.cat.restaurants': 'Restaurantes',
  'poi.cat.cafes': 'Cafés', // same-as-en
  'poi.cat.bars': 'Bares e vida noturna',
  'poi.cat.hotels': 'Hospedagem',
  'poi.cat.sights': 'Pontos turísticos',
  'poi.cat.museums': 'Museus e cultura',
  'poi.cat.nature': 'Natureza e parques',
  'poi.cat.activities': 'Atividades',
  'poi.cat.bakeries': 'Padarias',
  'poi.cat.groceries': 'Mercados',
  'poi.pluginCategories': 'Categorias de plugins',
  'map.showAllConnections': 'Mostrar todas as rotas de reservas',
  'map.hideAllConnections': 'Ocultar todas as rotas de reservas',
  'map.baseLayer.default': 'Mapa',
  'map.baseLayer.satellite': 'Satélite',
  'map.baseLayer.hiking': 'Trilhas',
  'map.baseLayer.hikingDown':
    'O OpenHikingMap não está respondendo agora. Mude para outro mapa; seu passeio continua como está.',
  'map.baseLayer.cycle': 'Bicicleta',
  'map.baseLayer.cycleDown': 'O CyclOSM não está respondendo agora. Mude para outro mapa; seu passeio continua igual.',
  'map.baseLayer.switchToSatellite': 'Mudar para vista de satélite',
  'map.baseLayer.switchToDefault': 'Mudar para vista de mapa',
  'map.location.denied':
    'O acesso à localização está bloqueado. Verifique as configurações do aparelho; um app instalado tem permissão de localização própria, separada do navegador.',
  'map.location.unavailable': 'Não foi possível determinar sua localização.',
  'map.location.timeout': 'A localização demorou demais. Tente de novo com uma visão mais aberta do céu.',
  'map.placeNames.show': 'Mostrar nomes de lugares',
  'map.placeNames.hide': 'Ocultar nomes de lugares',
  'map.overview.show': 'Mostrar a viagem inteira',
  'map.lock.lock': 'Travar a visualização do mapa',
  'map.lock.unlock': 'Deixar o mapa seguir a seleção',
  'map.overview.hide': 'Ocultar a viagem inteira',
  'map.overview.total': 'Distância total',
  'map.attribution': 'Créditos do mapa',
  'map.overview.distanceAtLeast': 'pelo menos {distance}',
  'map.overview.notRouted': 'rota não calculada',
  'map.overview.unrouted':
    'Não foi possível calcular a rota de {count} trechos, por isso as distâncias estão incompletas.',
  'map.overview.unrouted.one':
    'Não foi possível calcular a rota de {count} trecho, por isso as distâncias estão incompletas.',
  'map.overview.dayUnrouted': 'Não foi possível calcular a rota de {count} trechos deste dia',
  'map.overview.dayUnrouted.one': 'Não foi possível calcular a rota de {count} trecho deste dia',
  'map.baseLayer.topo': 'Topográfico',
  'map.webgl2.fallback':
    'Este navegador não oferece WebGL2, necessário para os mapas GL, por isso os mapas são exibidos com o Leaflet.',
  'map.webgl2.terrain': 'O 3D precisa de WebGL2, que este navegador não oferece. O mapa continua em 2D.',
  'map.offlineBasemap': 'Mapa offline',
  'map.offlineShowStored': 'Mostrar mapa offline',
  'map.templateClassic': 'Modelo de mapa no 2D clássico',
};
export default map;
