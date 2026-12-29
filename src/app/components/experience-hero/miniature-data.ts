export const miniatures = {
  gastronomia: {
    file: 'cafe',
    label: 'Kawiarnia',
    alt: 'Kawiarnia z ekspresem i stolikiem pod pasiastą markizą',
  },
  wizyty: {
    file: 'salon',
    label: 'Salon',
    alt: 'Salon fryzjerski z dwoma fotelami i podświetlanymi lustrami',
  },
  fachowcy: {
    file: 'workshop',
    label: 'Serwis',
    alt: 'Serwis rowerowy z rowerem na stojaku i stołem narzędziowym',
  },
} as const;

export const streetOrder = ['wizyty', 'gastronomia', 'fachowcy'] as const;
