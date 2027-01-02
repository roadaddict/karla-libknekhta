// Multi-district registry for Irkutsk open world.
// Default ('libknekhta') keeps Karla Libknekhta 130A 100% intact.

export const DISTRICTS = {
  libknekhta: {
    id: 'libknekhta',
    name: 'Карла Либкнехта, 130А',
    shortName: '130А / Центр',
    dataDir: 'data/',
    lat0: 52.2756,
    lon0: 104.3046,
    home: [-11.2, -12.0, -1.07],
    introAutumn: 'Irkutsk, five past eight, just after the rain. A crate of empty beer bottles rattles behind you. The lads squat in every yard and on the hood of an old Lada, waiting for them. Do the round and be at School №14 before nine.',
    introWinter: 'Irkutsk, 27 December, five past six in the evening, twenty below. Lamps, snow up to the knee, a crate of empty beer bottles in the sidecar. The lads still squat in every yard. Do the round and be home at 130A before seven.',
    hasTrams: true,
    hasStory: true,
    hasLife: true,
    landmarks: [],
    portal: { x: 432, y: 215, to: 'airport', label: 'Аэропорт Иркутск (ул. Ширямова)' },
    seamEntry: { airport: [410, 212, 3.1] },
  },
  airport: {
    id: 'airport',
    name: 'Аэропорт Иркутск',
    shortName: 'Аэропорт (IKT)',
    dataDir: 'data/airport/',
    lat0: 52.2725,
    lon0: 104.3530,
    // Spawn on ul. Shiryamova / Airport Square facing Domestic & International Terminals
    home: [-55.0, 92.0, -0.05],
    titleCam: { pos: [-16, 4.2, -128], look: [82, 7.0, -56] },
    introAutumn: 'Irkutsk Airport, ul. Shiryamova, just after rain in low golden sun. Domestic and International terminals, Azimut Hotel across the square, and parked aircraft on the apron. Ride the Jawa or Niva around Airport Square.',
    introWinter: 'Irkutsk Airport, 27 December, five past six in the evening, twenty below. Floodlit blue terminals, warm sodium lamps along ul. Shiryamova, deep snowbanks across Airport Square, and frosty airliners on the apron.',
    hasTrams: false,
    hasStory: false,
    hasLife: false,
    landmarks: [
      { p: [56, 36], c: '#2f82d8', t: 'В' },
      { p: [206, 56], c: '#1c5fb8', t: 'М' },
      { p: [108, 152], c: '#e05b4c', t: 'О' },
      { p: [180, -140], c: '#66b86a', t: 'П' },
    ],
    portal: { x: -240, y: 98, to: 'libknekhta', label: 'ул. Карла Либкнехта, 130А' },
    seamEntry: { libknekhta: [-215, 92, 0.0] },
  },
  gagarina: {
    id: 'gagarina',
    name: 'Бульвар Гагарина · Ангара',
    shortName: 'Бульвар Гагарина',
    dataDir: 'data/gagarina/',
    lat0: 52.27664,
    lon0: 104.27397,
    home: [185, -35, 1.92],
    titleCam: { pos: [88, 5.0, -320], look: [62, 4.0, -365] },
    introAutumn: 'Irkutsk, Gagarina Boulevard by the Angara River. White concrete embankment parapet, sloped precast revetment plunging into cobalt water, White House, Regional Museum, Alexander III Monument, and Glazkovsky Bridge ahead.',
    introWinter: 'Irkutsk, 27 December, five past six in the evening, twenty below. Steaming Angara River beside Gagarina Boulevard, glowing arched lamps along the snowy embankment, White House, and Alexander III Monument.',
    hasTrams: false,
    hasStory: false,
    hasLife: false,
    landmarks: [
      { p: [186, -42], c: '#e0b34c', t: 'А' },
      { p: [248, -14], c: '#c85a3c', t: 'М' },
      { p: [148, 178], c: '#e6deb8', t: 'Б' },
      { p: [-108, 636], c: '#4c96d8', t: 'Г' },
    ],
    portal: { x: -102, y: 642, to: 'kirov', label: 'Сквер Кирова · Нижняя набережная' },
    seamEntry: { kirov: [-92, 618, -1.25] },
  },
  kirov: {
    id: 'kirov',
    name: 'Сквер Кирова · Набережная',
    shortName: 'Сквер Кирова',
    dataDir: 'data/kirov/',
    lat0: 52.28704,
    lon0: 104.27697,
    home: [259, 45, 1.57],
    titleCam: { pos: [262, 4.5, -80], look: [252, 10.0, -230] },
    introAutumn: 'Irkutsk, Kirov Square and the Lower Embankment. Central granite fountain, Sery Dom, Angara Hotel, Spasskaya Church, Polish Roman Catholic Church, Epiphany Cathedral with gold domes, and the ornate cast-iron riverfront balustrade.',
    introWinter: 'Irkutsk, 27 December, five past six in the evening, twenty below. Giant lit Christmas tree in Kirov Square, floodlit Sery Dom, five-globe candelabra lamps, steaming Angara River, and glowing Epiphany Cathedral domes.',
    hasTrams: false,
    hasStory: false,
    hasLife: false,
    landmarks: [
      { p: [259, 92], c: '#4ca6e0', t: 'К' },
      { p: [250, 240], c: '#9ba4ad', t: 'Д' },
      { p: [305, 465], c: '#56a868', t: 'С' },
      { p: [380, 620], c: '#e6b83c', t: 'Б' },
    ],
    portal: { x: 195, y: -52, to: 'gagarina', label: 'Бульвар Гагарина · Ангара' },
    seamEntry: { gagarina: [195, -36, 1.57] },
  },
};

export function getDistrictId() {
  const qs = new URLSearchParams(location.search);
  const id = (qs.get('district') || '').toLowerCase();
  return DISTRICTS[id] ? id : 'libknekhta';
}

export const DISTRICT = DISTRICTS[getDistrictId()];

export function districtUrl(id, season) {
  const u = new URL(location.href);
  if (id === 'libknekhta') u.searchParams.delete('district');
  else u.searchParams.set('district', id);
  if (season === 'winter') {
    u.searchParams.set('winter', '');
    u.searchParams.delete('autumn');
  } else if (season === 'autumn') {
    u.searchParams.set('autumn', '');
    u.searchParams.delete('winter');
  }
  return u.pathname + (u.search ? u.search : '');
}
