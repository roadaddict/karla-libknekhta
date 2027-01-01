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
