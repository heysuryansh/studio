// What the home page hands to the reel maker, and the examples a visitor can start from.
const KEY = 'studio-start';
const night = (file, title, author, licence, page) => ({ src: `./starters/${file}.jpg`, credit: { title, author, licence, words: 'Free to use, no credit needed', page } });

export const EXAMPLES = [
  {
    id: 'update', name: 'Product update', accent: '#74bcff', caption: 'Big type',
    text: 'We shipped dark mode today.\nYour eyes can rest now.\nFind it in Settings, under Appearance.\nTell us what to darken next.'
  },
  {
    id: 'tips', name: 'Quick tips', accent: '#e8b84a', caption: 'Big type',
    text: 'Most screens ask you to read before you can act.\nStart with the one thing people came to do.\nPut it where the eye lands first.\nThen remove a step and test again.'
  },
  {
    id: 'stars', name: 'With pictures', accent: '#e8b84a', caption: 'Karaoke', title: 'See more stars',
    text: 'Want to see more stars tonight?\nFirst, get away from the city lights.\nGive your eyes twenty minutes in the dark.\nThen look up and find the Milky Way.',
    pictures: [
      night('aurora-shore', 'Lofoten, Norway (Unsplash)', 'Johannes Groll', 'CC0', 'https://commons.wikimedia.org/wiki/File:Lofoten,_Norway_(Unsplash).jpg'),
      night('dunes', 'Free sand dunes, desert image', 'Unknown author', 'CC0', 'https://www.rawpixel.com/image/5917279/photo-image-public-domain-free-landscape'),
      night('lake', 'Snowy mountains lake reflection Wasserauen', 'Unknown author', 'CC0', 'https://www.rawpixel.com/image/3305359/free-photo-image-landscape-river-lake-nature'),
      night('night-sky', 'Night Sky - Boney Mountain & Milky Way', 'Santa Monica Mountains National Recreation Area', 'Public domain', 'https://commons.wikimedia.org/wiki/File:Night_Sky_-_Boney_Mountain_%26_Milky_Way_(11074300594).jpg')
    ]
  }
];

// The words travel in this tab only. An example travels by name, so its pictures come along.
export function begin(text) {
  const same = EXAMPLES.find(x => x.text === text.trim());
  try { sessionStorage.setItem(KEY, JSON.stringify(same ? { example: same.id } : { text })); } catch { location.hash = '#/make?say=' + encodeURIComponent(text); return; }
  location.hash = '#/make';
}

// Read once: a link such as #/make?say=... from another site, or the words typed on the home page.
export function takeStart() {
  const q = new URLSearchParams(location.hash.split('?')[1] || '');
  let s = null;
  if (q.get('say')) s = { text: q.get('say').slice(0, 1500) };
  else if (q.get('example')) s = { example: q.get('example') };
  else { try { s = JSON.parse(sessionStorage.getItem(KEY)); sessionStorage.removeItem(KEY); } catch { /* nothing waiting */ } }
  if (!s) return null;
  const ex = EXAMPLES.find(x => x.id === s.example);
  if (ex) return ex;
  return s.text?.trim() ? { text: s.text, caption: 'Big type', accent: '#74bcff' } : null;
}
