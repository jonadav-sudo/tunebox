// Curated directory of free, legal internet radio streams (verified public endpoints).
// Users can always add their own stream URL in the Radio view.

export const STATIONS = [
  // SomaFM
  { id: 'soma-groove', name: 'Groove Salad', genre: 'Chill', desc: 'A nicely chilled plate of ambient/downtempo beats.', url: 'https://ice2.somafm.com/groovesalad-256-mp3', home: 'https://somafm.com/groovesalad/' },
  { id: 'soma-drone', name: 'Drone Zone', genre: 'Ambient', desc: 'Served best chilled, safe with most medications.', url: 'https://ice2.somafm.com/dronezone-256-mp3', home: 'https://somafm.com/dronezone/' },
  { id: 'soma-space', name: 'Deep Space One', genre: 'Ambient', desc: 'Deep ambient, from the edges of the galaxy.', url: 'https://ice2.somafm.com/deepspaceone-128-mp3', home: 'https://somafm.com/deepspaceone/' },
  { id: 'soma-lush', name: 'Lush', genre: 'Chill', desc: 'Sensuous vocals over lush electronic textures.', url: 'https://ice2.somafm.com/lush-128-mp3', home: 'https://somafm.com/lush/' },
  { id: 'soma-blender', name: 'Beat Blender', genre: 'House', desc: 'Late-night deep house and downtempo.', url: 'https://ice2.somafm.com/beatblender-128-mp3', home: 'https://somafm.com/beatblender/' },
  { id: 'soma-agent', name: 'Secret Agent', genre: 'Lounge', desc: 'The soundtrack for your stylish, mysterious life.', url: 'https://ice2.somafm.com/secretagent-128-mp3', home: 'https://somafm.com/secretagent/' },
  { id: 'soma-indie', name: 'Indie Pop Rocks', genre: 'Indie', desc: 'Indie pop, new and classic.', url: 'https://ice2.somafm.com/indiepop-128-mp3', home: 'https://somafm.com/indiepop/' },
  { id: 'soma-metal', name: 'Metal Detector', genre: 'Metal', desc: 'Detecting the heaviest riffs in the universe.', url: 'https://ice2.somafm.com/metal-128-mp3', home: 'https://somafm.com/metal/' },
  { id: 'soma-defcon', name: 'DEF CON Radio', genre: 'Electronic', desc: 'Music for hacking. Selected by DEF CON.', url: 'https://ice2.somafm.com/defcon-256-mp3', home: 'https://somafm.com/defcon/' },
  { id: 'soma-fluid', name: 'Fluid', genre: 'Hip-Hop', desc: 'Instrumental hip-hop, triphop and future soul.', url: 'https://ice2.somafm.com/fluid-128-mp3', home: 'https://somafm.com/fluid/' },
  { id: 'soma-cliqhop', name: 'Cliqhop', genre: 'IDM', desc: 'IDM, glitch and bleeps.', url: 'https://ice2.somafm.com/cliqhop-256-mp3', home: 'https://somafm.com/cliqhop/' },
  { id: 'soma-boot', name: 'Boot Liquor', genre: 'Americana', desc: 'Americana for cowboys, outlaws and barflies.', url: 'https://ice2.somafm.com/bootliquor-128-mp3', home: 'https://somafm.com/bootliquor/' },
  { id: 'soma-goa', name: 'Suburbs of Goa', genre: 'World', desc: 'Desi-influenced Asian world beats.', url: 'https://ice2.somafm.com/suburbsofgoa-128-mp3', home: 'https://somafm.com/suburbsofgoa/' },
  { id: 'soma-u80s', name: 'Underground 80s', genre: '80s', desc: 'New wave, post-punk and synthpop.', url: 'https://ice2.somafm.com/u80s-256-mp3', home: 'https://somafm.com/u80s/' },
  { id: 'soma-sonic', name: 'Sonic Universe', genre: 'Jazz', desc: 'Jazz from the outer edges.', url: 'https://ice2.somafm.com/sonicuniverse-256-mp3', home: 'https://somafm.com/sonicuniverse/' },
  { id: 'soma-trip', name: 'The Trip', genre: 'Psychedelic', desc: 'Prog rock and psychedelic sounds.', url: 'https://ice2.somafm.com/thetrip-128-mp3', home: 'https://somafm.com/thetrip/' },
  { id: 'soma-xmas', name: 'Christmas Lounge', genre: 'Seasonal', desc: 'Chilled holiday classics.', url: 'https://ice2.somafm.com/christmas-256-mp3', home: 'https://somafm.com/christmas/' },

  // Radio Paradise (hand-curated, listener supported)
  { id: 'rp-main', name: 'Radio Paradise', genre: 'Eclectic', desc: 'DJ-mixed blend of rock, world, folk and electronica.', url: 'https://stream.radioparadise.com/mp3-192', home: 'https://radioparadise.com/' },
  { id: 'rp-mellow', name: 'RP Mellow Mix', genre: 'Chill', desc: 'The calmer side of Radio Paradise.', url: 'https://stream.radioparadise.com/mellow-128', home: 'https://radioparadise.com/' },
  { id: 'rp-rock', name: 'RP Rock Mix', genre: 'Rock', desc: 'Rock-leaning mix from Radio Paradise.', url: 'https://stream.radioparadise.com/rock-128', home: 'https://radioparadise.com/' },
  { id: 'rp-global', name: 'RP Global Mix', genre: 'World', desc: 'World music mix from Radio Paradise.', url: 'https://stream.radioparadise.com/global-128', home: 'https://radioparadise.com/' },

  // Others
  { id: 'kexp', name: 'KEXP 90.3', genre: 'Indie', desc: 'Listener-powered indie radio from Seattle.', url: 'https://kexp.streamguys1.com/kexp160.aac', home: 'https://kexp.org/' },
  { id: 'swiss-jazz', name: 'Radio Swiss Jazz', genre: 'Jazz', desc: 'Jazz, soul and blues, 24/7 from Switzerland.', url: 'https://stream.srg-ssr.ch/m/rsj/mp3_128', home: 'https://radioswissjazz.ch/' },
  { id: 'swiss-classic', name: 'Radio Swiss Classic', genre: 'Classical', desc: 'The finest classical music, 24/7.', url: 'https://stream.srg-ssr.ch/m/rsc_de/mp3_128', home: 'https://radioswissclassic.ch/' },
  { id: 'swiss-pop', name: 'Radio Swiss Pop', genre: 'Pop', desc: 'Pop hits from the last decades.', url: 'https://stream.srg-ssr.ch/m/rsp/mp3_128', home: 'https://radioswisspop.ch/' },
  { id: 'wqxr', name: 'WQXR Classical', genre: 'Classical', desc: 'New York classical public radio.', url: 'https://stream.wqxr.org/wqxr', home: 'https://wqxr.org/' },
  { id: 'npr', name: 'NPR News', genre: 'News', desc: 'NPR news and talk.', url: 'https://npr-ice.streamguys1.com/live.mp3', home: 'https://npr.org/' },
];
