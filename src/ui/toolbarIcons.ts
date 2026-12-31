// Line icons for the toolbar, drawn on a 24×24 grid and stroked in the
// button's text colour. To add one, add a path here and name it in Toolbar.ts.

const p = (d: string) => `<path d="${d}"/>`;

const ICONS = {
  view: p('M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3'),
  // A landmark: a stepped skyscraper with its mast, and a star beside it.
  landmark: p('M5 21h12M8 21V8h6v13M9.5 8V5h3v3M11 5V2M10 11h2M10 14h2M10 17h2M18.5 6l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z'),
  inspect: '<circle cx="10.5" cy="10.5" r="6.5"/>' + p('M15.5 15.5L21 21M10.5 8v.1M10.5 10.5v3'),
  bulldoze: p('M4 17h10M5 17v-4h8l1 4M7 13V8h4l1 5M14 15h3M17 11v8h3M3 20h12'),
  street: p('M2 8h20M2 16h20M4 12h3M10.5 12h3M17 12h3'),
  avenue: p('M2 5h20M2 19h20M2 12h20M4 8.5h3M10.5 8.5h3M17 8.5h3M4 15.5h3M10.5 15.5h3M17 15.5h3'),
  highway: p('M2 4h20M2 20h20M2 11h20M2 13h20M4 7.5h3M10.5 7.5h3M17 7.5h3M4 16.5h3M10.5 16.5h3M17 16.5h3'),
  res: p('M3 11l9-7 9 7M6 9.5V20h12V9.5M10 20v-5h4v5'),
  com: p('M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3'),
  ind: p('M3 21V11l5 3v-3l5 3V4h4v17zM3 21h18'),
  power: p('M7 21c2-6 2-10 0-16h10c-2 6-2 10 0 16zM4 21h16M10 2c-1 1 1 1 0 2M14 2c-1 1 1 1 0 2'),
  water: p('M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z'),
  sewage: p('M3 7h8v6h10M3 11h4v6h14M17 20c0-1 1-1.5 1-2.5'),
  police: p('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM12 8.5l1 2.2 2.4.2-1.8 1.6.6 2.3-2.2-1.3-2.2 1.3.6-2.3-1.8-1.6 2.4-.2z'),
  fire: p('M12 3c1 4 5 6 5 11a5 5 0 01-10 0c0-2 1-3.5 2-4.5 0 2 .8 3 1.8 3C11 9 10 7 12 3z'),
  school: p('M2 9l10-5 10 5-10 5zM6 11.5V16c3 3 9 3 12 0v-4.5M22 9v6'),
  // A drive-in cinema: the big screen on its posts and a car watching.
  driveIn: p('M2.5 3h19v9.5h-19zM6 12.5V16M18 12.5V16M10.3 5.6l4 2.2-4 2.2zM7 21v-2.6l1.6-2.4h6.8l1.6 2.4V21zM7 18.4h10'),
  // A columned museum front under a pediment.
  museum: p('M3 9l9-5 9 5zM4 20h16M3 22h18M6 10v9M10 10v9M14 10v9M18 10v9'),
  // A stadium bowl seen from above, with its pitch.
  stadium: '<ellipse cx="12" cy="12" rx="10" ry="7"/><rect x="7.5" y="9.5" width="9" height="5" rx=".5"/>' + p('M12 9.5v5'),
  // An obelisk on its steps.
  monument: p('M10.5 18l.8-13L12 3l.7 2 .8 13zM7 18h10v2H7zM5 20h14v2H5z'),
  // A beach umbrella over the waves.
  beach: p('M4 11a8 6 0 0116 0zM12 11v8M8 5.5c1.5 1 1.5 4 0 5.5M16 5.5c-1.5 1-1.5 4 0 5.5M2 21c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5'),
  // A pool with its ladder.
  lido: '<rect x="3" y="7" width="18" height="12" rx="2"/>' + p('M6 12c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0M6 15.5c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0M16 3v6M19 3v6M16 5h3'),
  // The Herculean Games' buildings, each from its own art: a diver over the lanes; a ring of arches under its awning; two
  // stepped blocks of flats; a domed temple with its medal's star.
  aquatics: p('M3 4h7M5 4v8M12.5 7.5l5 3.5M11 9.5l2-2.5M2 15.5c1.7-1.2 3.3-1.2 5 0s3.3 1.2 5 0 3.3-1.2 5 0 3.3 1.2 5 0M2 20c1.7-1.2 3.3-1.2 5 0s3.3 1.2 5 0 3.3-1.2 5 0 3.3 1.2 5 0') + '<circle cx="19.6" cy="12" r="1.2"/>',
  arena: '<ellipse cx="12" cy="8" rx="9.5" ry="4.5"/><ellipse cx="12" cy="8" rx="4.5" ry="1.9"/>' + p('M2.5 8v8c0 2.5 4.2 4.5 9.5 4.5s9.5-2 9.5-4.5V8M5.5 18.8v-2.6a1.3 1.3 0 012.6 0v3.5M10.7 20.4v-3.2a1.3 1.3 0 012.6 0v3.2M15.9 19.7v-3.5a1.3 1.3 0 012.6 0v2.6'),
  village: p('M2 21h20M3 21V7h3v4h2.5v5H11v5M21 21V7h-3v4h-2.5v5H13v5M5.5 14v.1M5.5 17.5v.1M18.5 14v.1M18.5 17.5v.1M12 2.5v6M12 3h3.5v2.5H12'),
  gamesMonument: p('M6 10a6 6 0 0112 0M4.5 10h15v2.5h-15zM6.5 12.5V19M10 12.5V19M14 12.5V19M17.5 12.5V19M4 19h16v2.5H4zM12 4V2'),
  hospital: p('M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'),
  // An anchor.
  port: p('M12 8v13M12 21c-4 0-7-3-7-7h3M12 21c4 0 7-3 7-7h-3M9 12h6') + '<circle cx="12" cy="5.5" r="2.5"/>',
  // A plane seen from above.
  // Rail: two rails on sleepers; a station hall with its platform track; the corner station's bend.
  track: p('M8 2v20M16 2v20M5 5h14M5 9.5h14M5 14h14M5 18.5h14'),
  station: p('M3 10l9-6 9 6M5 10v6h14v-6M10 16v-4h4v4M2 20h20'),
  trackElevated: p('M3 7h18M3 11h18M6 11v9M18 11v9M5 20h3M16 20h3'),
  stationElevated: p('M3 12h18M3 15h18M6 15v6M18 15v6M5 8l7-4 7 4M8 8v4M16 8v4'),
  trackSubway: p('M3 20v-8a9 9 0 0 1 18 0v8M8 20v-7M16 20v-7M8 15h8M8 18h8'),
  rampUp: p('M2 19h5l10-8h5M2 19v2h20v-10M7 19l10-8'),
  // Freeways: the open road to the horizon (owner's pick, 2026-12-06); a ramp curving up alongside the deck to merge;
  // a freeway ending at a crossing road; a cloverleaf from above.
  freeway: p('M10 2L3 22M14 2l7 20M12 3v2M12 8.5v3M12 15.5v5'),
  freewayRamp: p('M2 4h20M2 9h20M4 6.5h2.5M10.75 6.5h2.5M17.5 6.5h2.5M2 21c7 0 9-7 15-9.6M2 17c5 0 6.5-5 10.5-7'),
  freewayEnd: p('M3 2v20M8 2v20M22 5H8M22 19H8M22 12H8M20 8.5h-2.5M13.5 8.5h-2.5M20 15.5h-2.5M13.5 15.5h-2.5'),
  freewayCloverleaf: p('M10 2v20M14 2v20M2 10h20M2 14h20') + '<circle cx="6" cy="6" r="2.6"/><circle cx="18" cy="6" r="2.6"/><circle cx="6" cy="18" r="2.6"/><circle cx="18" cy="18" r="2.6"/>',
  portal: p('M2 20V9h20v11M6 20v-6a6 6 0 0 1 12 0v6M2 13h4M18 13h4'),
  subway: p('M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18zM8 16V8l4 5 4-5v8'),
  // The subway cross station: two lines crossing at an interchange ring, as a transit map marks a change of lines
  // (the same mark as its entrance's sign, clay/rail.ts drawSubwayEntrance).
  subwayCross: p('M2 12h6M16 12h6M12 2v6M12 16v6') + '<circle cx="12" cy="12" r="4"/>',
  underground: p('M2 9h20M2 9l3-4h14l3 4M4 13h16M6 17h12M9 21h6'),
  // A battery with a leaf's worth of charge: Reduce animation.
  sound: p('M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z'),
  reduceAnimation: p('M3 8h15v9H3zM18 11h3v3h-3M6.5 11v3M10 11v3'),
  // A crescent: Day and night.
  dayNight: p('M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z'),
  lowBuildings: p('M3 21h18M5 21v-6h5v6M14 21V11h5v10M14 7h5M14 4h5'),
  stationL: p('M4 21V13a9 9 0 0 1 9-9h8M8 21v-8a5 5 0 0 1 5-5h8'),
  plane: p('M12 2.5c1 0 1.6 1 1.6 2.4V9l7.4 4.4v2.2l-7.4-2.3v4.4l2.2 1.7v1.9L12 20.4l-3.8.9v-1.9l2.2-1.7v-4.4L3 15.6v-2.2L10.4 9V4.9c0-1.4.6-2.4 1.6-2.4z'),
  // A conifer, and drops with a plus or a minus (the Landscape tools).
  tree: p('M12 3l5 7h-3l4 6H6l4-6H7zM12 16v5'),
  addWater: p('M10 4c3 4 5 6.5 5 9.5a5 5 0 01-10 0c0-3 2-5.5 5-9.5zM19 13v6M16 16h6'),
  removeWater: p('M10 4c3 4 5 6.5 5 9.5a5 5 0 01-10 0c0-3 2-5.5 5-9.5zM16 16h6'),
  // A park bench: two back slats, the seat, legs.
  park: p('M4 5h16M4 9h16M6 5v8M18 5v8M2 13h20v3H2zM5 16v5M19 16v5'),
  layers: p('M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5'),
  traffic: p('M5 16v-3l2-5h10l2 5v3zM6 13h12M7 16v2M17 16v2'),
  // A farmstead: a barn with its gable and door, a silo beside it.
  farmstead: p('M2 21h20M3 21V11l5-4 5 4v10M3 11h10M6.5 21v-5h3v5M16 21V8a2 2 0 014 0v13M16 12h4'),
  // The Ground brush: grass blades, a scrub clump, a cactus.
  groundGrass: p('M3 20h18M6 20c0-4 1-7 2-9M10 20c0-5 1-9 3-12M14 20c0-4 1-6 3-8M18 20c0-3 0-5 1-6'),
  groundScrub: p('M3 20h18M5 20a4 4 0 017-3 4 4 0 017 3M8 16a3 3 0 015-3 3 3 0 014 1'),
  groundDesert: p('M3 21h18M10 21V5a2 2 0 014 0v16M10 12H8a2 2 0 01-2-2V8M14 14h2a2 2 0 002-2v-2'),
  // The Land view (annexing): a folded map with a stake in it.
  land: p('M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5zM9 4v13.5M15 6.5V20M12 15.5v-6l3.5 1.5L12 12.5'),
  vibe: p('M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 3v4M17 5h4'),
  // A price tag: what each lot is worth.
  landValue: p('M3 11V4a1 1 0 011-1h7l10 10-8 8z') + '<circle cx="7.5" cy="7.5" r="1.6"/>',
  ordinances: p('M7 4h11a2 2 0 012 2v1h-4M7 4a2 2 0 00-2 2v12a2 2 0 002 2h9a2 2 0 002-2V7M7 4a2 2 0 012 2M9 10h6M9 14h6'),
  requests: p('M9 6h11M9 12h11M9 18h11M4.5 6h.1M4.5 12h.1M4.5 18h.1'),
  budget: '<circle cx="12" cy="12" r="9"/>' + p('M14.6 9.3c-.5-1-1.5-1.5-2.6-1.5-1.5 0-2.6.8-2.6 2s1 1.8 2.6 2.1 2.6.9 2.6 2.1-1.1 2-2.6 2c-1.2 0-2.2-.6-2.7-1.6M12 6v12'),
  undo: p('M9 6L4 11l5 5M4 11h10a5 5 0 010 10h-3'),
  redo: p('M15 6l5 5-5 5M20 11H10a5 5 0 000 10h3'),
  menu: p('M4 6h16M4 12h16M4 18h16'),
  newCity: p('M6 3h8l4 4v14H6zM14 3v4h4M12 11v6M9 14h6'),
  save: p('M5 3h11l3 3v15H5zM8 3v6h7V3M8 21v-7h8v7'),
  load: p('M3 6h6l2 3h10v11H3z'),
  // A question mark in a circle.
  tutorial: '<circle cx="12" cy="12" r="9"/>' + p('M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1.9-1.1 1.6v.7M12 17v.1'),
  // Capstones (their own art, owner's pick B): the Victorian pumping station with its clock tower; the deco pump hall
  // with its water tank; the water bomber dropping its load; the police HQ under its helicopter; the medevac
  // helicopter with its cross; twin cooling towers; the campus round its clock tower.
  capSewage: p('M2 21h20M3 21v-6l2.5-2.5H10M14 12.5h4.5L21 15v6M10 21V9l2-4 2 4v12M11 21v-2a1 1 0 012 0v2') + '<circle cx="12" cy="12" r="1.2"/>',
  capWater: p('M2 21h20M3 21v-8h5v8M16 21v-8h5v8M8 21V9h2V6h4v3h2v12M11 21v-4h2v4M10.5 11.5v2.5M13.5 11.5v2.5M17.5 13V6a1.5 1.5 0 013 0v7'),
  capFire: p('M2 12.5c2-1.3 5.5-1.8 9-1.8h6.5L20.5 7H22l-.6 5.6c-.2 1-.9 1.4-1.9 1.4H5.5c-1.8 0-3-.5-3.5-1.5zM7 9h10M9 17.5v1.5M12 18v1.5M15 17.5v1.5'),
  capPolice: p('M6 21V10h12v11M3 21h18M10.5 21v-3h3v3M9 13.5h.1M15 13.5h.1M6 3h10M11 3v1.5M8.5 4.5h4.5a1.75 1.75 0 010 3.5h-4.5a1.75 1.75 0 010-3.5zM14.75 6.25H20M20 5v2.5'),
  capHospital: p('M3 6h14M10 6v3M5.5 9H13a4 4 0 014 4v1a1.5 1.5 0 01-1.5 1.5H7A3.5 3.5 0 013.5 12v-1a2 2 0 012-2zM17 11.5h4l1-2M6 19.5h10M8 15.5v4M14 15.5v4M10 10.5v3.5M8.25 12.25h3.5'),
  capNuclear: p('M2.5 21c1.3-3.5 1.3-7.5 0-11h6.5c-1.3 3.5-1.3 7.5 0 11zM13 21c1.3-3.5 1.3-7.5 0-11h6.5c-1.3 3.5-1.3 7.5 0 11zM1 21h22M5.5 7.5c-1-1 0-2.2 1.2-2.6M16 7.5c-1-1 0-2.2 1.2-2.6'),
  capCampus: p('M2 21h20M3 21v-7h5v7M16 21v-7h5v7M8 21V11h8v10M10 11V6h4v5M12 3v3M11 21v-3h2v3') + '<circle cx="12" cy="8.3" r="1"/>',
} as const;

export type IconName = keyof typeof ICONS;

export function iconSvg(name: IconName): string {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
}
