// Captured from the live services on 16 Nov 2026 through the store's own browser.
export const EVENTS_TEXT = "Events\nEVENTS\nAUTHOR EVENTS · SIGNINGS · BOOK CLUBS · SPECIAL SCREENINGS\nMANAYUNK · PHILADELPHIA\nNovember 2026\nSU\nMO\nTU\nWE\nTH\nFR\nSA\n1\n\t\n2\n\t\n3\n\n\n29\n\t\n30\n\t\n1\n\t\n2\nNOV\n22\n2026\nKailey Tedesco Signing\n1:00 PM\n-\n3:00 PM\nAuthor Event\n Thrillerdelphia\n\nKailey Tedesco visits Thrillerdelphia on Sunday, November 22, from 1 to 3 PM for *MOTHERDEVIL*, a horror poetry collection.\n\nRead More...\nNOV\n27\n2026\nTimothy Hedden Signing\n5:00 PM\n-\n7:00 PM\nAuthor Event\n Thrillerdelphia\n\nTimothy Hedden Book Signing: Dead Housewives of Philadelphia\nNovember 27, 5-7PM.\n\nJoin us for a signing with Timothy Hedden.\n\nRead More...\nAll Events\nLorem ipsum dolor sit amet, consectetur adipiscing elit.\n\n\nKailey Tedesco Signing\nSunday Nov 22nd, 2026\n1:00 PM\n-\n3:00 PM\nAuthor Event\n Thrillerdelphia\n\nKailey Tedesco visits Thrillerdelphia on Sunday, November 22, from 1 to 3 PM for *MOTHERDEVIL*.\n\nRead More...\nBuy Books\n\n\nTimothy Hedden Signing\nFriday Nov 27th, 2026\n5:00 PM\n-\n7:00 PM\nAuthor Event\n Thrillerdelphia\n\nTimothy Hedden Book Signing: Dead Housewives of Philadelphia\nNovember 27, 5-7PM.\n\nRead More...\nBuy Books\nRSVP\n\n\nBlitzkid In-Store Appearance\nMonday Nov 30th, 2026\n7:00 PM\n-\n8:30 PM\nSpecial Events\n Thrillerdelphia\n\nA Corpse With No Name Productions and Thrillerdelphia present a special in-store appearance by Blitzkid on Monday, November 30 at 7PM.\n\nTickets are $30.\n\nRead More...\nPurchase Ticket\nGet on the List\n\nWe don't run events constantly.\n\nSubscribe";
const OL = {
  // isbn: [edition record (jscmd=data), search doc]
  '9781526687876': [{ title: 'Femme Feral', authors: [{ name: 'Sam Beckbessinger' }], cover: { small: 's', medium: 'm', large: 'https://covers.openlibrary.org/b/id/15138606-L.jpg' } }, { title: 'Femme Feral', author_name: ['Sam Beckbessinger'], cover_i: 15138606 }],
  '9798892424011': [{ title: 'The Better Mother', authors: [{ name: 'Jennifer van der Kleut' }], cover: { large: 'https://covers.openlibrary.org/b/id/15231855-L.jpg' } }, { title: 'The Better Mother', author_name: ['Jennifer van der Kleut'], cover_i: 15231855 }],
  '9781035030880': [{ title: 'Witches of Wellwood', authors: [{ name: 'Grady Hendrix' }] }, { title: 'Witchcraft for Wayward Girls', author_name: ['Grady Hendrix'], cover_i: 14833775 }],
  '9783453022539': [{ title: 'Es', authors: [{ name: 'Stephen King' }] }, { title: 'It', author_name: ['Stephen King'], cover_i: 8569284 }],
  '9781668016138': [null, { title: 'Holly', author_name: ['Stephen King'], cover_i: 14655773 }]
};
const QUOTA = { error: { code: 429, message: "Quota exceeded for quota metric 'Queries' and limit 'Queries per day' of service 'books.googleapis.com' for consumer 'project_number:624717413613'.", status: 'RESOURCE_EXHAUSTED' } };
const J = (o, status = 200) => ({ ok: status < 400, status, json: async () => o });
export const calls = [];
// Stands in for the three book services, answering exactly as the real ones did.
export function bookFetch(realFetch) {
  return async (url, opts) => {
    const u = String(url);
    if (!/openlibrary\.org|googleapis\.com|archive\.org|musicbrainz\.org|metmuseum\.org/.test(u)) return realFetch(url, opts);
    calls.push(u.replace(/key=[^&]+/, 'key=<hidden>'));
    const n = /ISBN:(\w+)|isbn[=:](\w+)/.exec(u); const isbn = n && (n[1] || n[2]);
    if (u.includes('metmuseum.org/public/collection/v1.1/search')) return J(MET_SEARCH);
    if (u.includes('metmuseum.org/public/collection/v1/objects/')) { const o = MET_OBJECTS[u.split('/').pop()]; return o ? J(o) : new Response('{}', { status: 404 }); }
    if (u.startsWith('https://images.metmuseum.org/')) return new Response(PNG_1PX, { status: 200, headers: { 'content-type': 'image/png' } });
    if (u.includes('archive.org/advancedsearch')) return J({ response: { numFound: FILMS.length, docs: FILMS } });
    if (u.includes('musicbrainz.org/ws/2/release-group')) return J({ count: MUSIC.length, 'release-groups': MUSIC });
    if (u.includes('search.json?author=')) { const who = decodeURIComponent(/author=([^&]+)/.exec(u)[1]).replace(/"/g, ''); return J({ docs: AUTHORS[who] || [] }); }
    if (u.includes('/api/books')) return J(OL[isbn]?.[0] ? { ['ISBN:' + isbn]: OL[isbn][0] } : {});
    if (u.includes('search.json')) return J({ numFound: OL[isbn]?.[1] ? 1 : 0, docs: OL[isbn]?.[1] ? [OL[isbn][1]] : [] });
    const key = /key=([^&]+)/.exec(u)?.[1];
    if (!key) return J(QUOTA, 429);
    if (key !== 'good-key') return J({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }, 400);
    return J(isbn === '9781250874665' || isbn === '9780593548981' ? { totalItems: 1, items: [{ volumeInfo: { title: 'Witchcraft for Wayward Girls', authors: ['Grady Hendrix'], imageLinks: { thumbnail: 'http://books.google.com/books/content?id=abc&printsec=frontcover&img=1&zoom=1&edge=curl' } } }] } : { totalItems: 0 });
  };
}

// The store's own search page for one ISBN, as rendered on 16 Nov 2026.
export const CATALOG_TEXT = "Browse\nBrowse\nBrowse  \n(1 product)\n\nFilters\n: 9780593548981 \n  See all editions of Witchcraft for Wayward Girls\nShowing 1 to 1 of 1 results\nPrevious\n1\nNext\nSort:\nWhat's in store\n\n\nWitchcraft for Wayward Girls\nby Grady Hendrix\n\nHardcover\nPublished: Jan 14, 2025\nAvailable to order\nAbout 13 days for in-store pick up\n$30.00\n\n\n\t\nAdd to cart\n Add to favorites\n Registry\nShowing 1 to 1 of 1 results\nPrevious\n1\nNext";
export const CATALOG_HTML = '<div class="ant-spin-container"><div class="wrapper"><a class="nav" href="/item/wCIDqQu6pg-ba3IMwksIbQ"><div class="listItem"><div class="ant-row"><h3><strong>Witchcraft for Wayward Girls</strong><span></span></h3><span style="display: block; line-height: 1.2em;">by <span>Grady Hendrix</span><br></span><strong>Hardcover</strong><br><span>Published: Jan 14, 2025</span></div></div></a></div></div>';
export const CATALOG_NONE = "Browse\nFilters\n: 9781526687876 \nShowing 0 of 0 results\nPrevious\n1\nNext\nSort:\nWhat's in store\nNo matches found!\nPlease change your search terms\nSpelling counts: Our site does not perform a spell check";

// Open Library author searches, as answered on 16 Nov 2026 (trimmed).
export const AUTHORS = {
  'Grady Hendrix': [
    { title: 'Unquiet Guests', first_publish_year: 2025, author_name: ['Dan Coxon', 'Chuck Palahniuk', 'Grady Hendrix'], isbn: ['9781917792073'] },
    { title: 'Witchcraft for Wayward Girls', first_publish_year: 2024, author_name: ['Grady Hendrix'], isbn: ['9780593548981'], cover_i: 14833775 }],
  'T. Kingfisher': [
    { title: 'Daggerbound', first_publish_year: 2026, author_name: ['T. Kingfisher'], isbn: ['9780356530888'] },
    { title: 'Wolf Worm', first_publish_year: 2026, author_name: ['T. Kingfisher'], isbn: ['9781035052738'], cover_i: 15262589 },
    { title: 'Hemlock and Silver', first_publish_year: 2025, author_name: ['T. Kingfisher'], isbn: ['9781035052684'], cover_i: 15111947 }],
  'Paul Tremblay': [
    { title: 'Another', first_publish_year: 2025, author_name: ['Paul Tremblay'], isbn: ['9780063396357'] },
    { title: 'Return of Multiculturalism?', first_publish_year: 2024, author_name: ['Arjun Tremblay', 'Paul May'], isbn: ['9783031717185'] }]
};

// Internet Archive, collection:feature_films AND subject:horror, by downloads. Answered 17 Nov 2026 (first 40).
export const FILMS = [
  { downloads: 4098402, identifier: 'silenthalloffame', title: 'Silent Hall of Fame' },
  { downloads: 1041782, identifier: 'house_on_haunted_hill_ipod', title: 'House on Haunted Hill', year: 1959 },
  { downloads: 830606, identifier: 'BloodyPitOfHorror', title: 'Bloody Pit of Horror', year: 1965 },
  { downloads: 670222, identifier: 'TheNakedWitch', title: 'The Naked Witch' },
  { downloads: 628127, identifier: 'ThePhantomoftheOpera', title: 'The Phantom of the Opera', year: 1925 },
  { downloads: 605444, identifier: 'House_On_Haunted_Hill.avi', title: 'The House On Haunted Hill', year: 1959 },
  { downloads: 553401, identifier: 'InvasionOfTheBeeGirls', title: 'Invasion of the Bee girls' },
  { downloads: 534655, identifier: 'DasKabinettdesDoktorCaligariTheCabinetofDrCaligari', title: 'Das Kabinett des Doktor Caligari ( The Cabinet of Dr. Caligari )', year: 1919 },
  { downloads: 489427, identifier: 'Horror_Express', title: 'Horror Express', year: 1973 },
  { downloads: 475923, identifier: 'CarnivalofSouls', title: 'Carnival of Souls', year: 1962 },
  { downloads: 433851, identifier: 'Nosferatu_most_complete_version_93_mins.', title: 'Nosferatu, eine Symphonie des Grauens (A Symphony of Horror)', year: 1922 },
  { downloads: 427761, identifier: 'TheGhoul', title: 'The Ghoul', year: 1933 },
  { downloads: 412646, identifier: 'teenagers_from_outerspace', title: 'Teenagers from Outer Space', year: 1959 },
  { downloads: 401458, identifier: 'horror_express_ipod', title: 'Horror Express', year: 1976 },
  { downloads: 374222, identifier: 'FrankensteinfullMovie', title: 'Frankenstein', year: 1910 },
  { downloads: 360007, identifier: 'NakedMassacre1976', title: 'Naked Massacre', year: 1976 },
  { downloads: 359669, identifier: 'Haxan_tinted_and_subtitled', title: 'Haxan', year: 1922 },
  { downloads: 340243, identifier: 'Horror_Hotel', title: 'City of the Dead/Horror Hotel', year: 1960 },
  { downloads: 320140, identifier: 'Night.Of.The.Living.Dead_1080p', title: 'Night of the Living Dead', year: 1968 },
  { downloads: 317755, identifier: 'Little_ShopOf_Horrors.avi', title: 'The Little Shop Of Horrors' },
  { downloads: 305491, identifier: 'night_of_the_living_dead_dvd', title: 'Night of the Living Dead', year: 1968 },
  { downloads: 303885, identifier: 'TheMostDangerousGame', title: 'The Most Dangerous Game', year: 1932 },
  { downloads: 291096, identifier: 'cco_attackofthegiantleeches', title: 'Attack of the Giant Leeches', year: 1959 },
  { downloads: 276335, identifier: 'nightmare_castle', title: 'Nightmare Castle', year: 1965 },
  { downloads: 258550, identifier: 'The_House_On_Haunted_Hill', title: 'House on Haunted Hill', year: 1959 },
  { downloads: 251973, identifier: 'Snowbeast_436', title: 'Snowbeast', year: 1977 },
  { downloads: 247351, identifier: 'DeepRed1975', title: 'Deep Red', year: 1975 },
  { downloads: 244071, identifier: 'TheGhostTrain', title: 'The Ghost Train', year: 1941 },
  { downloads: 236241, identifier: 'AtomAgeVampire', title: 'Atom Age Vampire', year: 1960 },
  { downloads: 221558, identifier: 'WhiteZombie', title: 'White Zombie', year: 1932 },
  { downloads: 208444, identifier: 'y-2-mate.is-satans-cheerleaders-1977-stwnpjg-io-pq-1080p-1637125171901', title: "Satan's Cheerleaders ( 1977)", year: 1977 },
  { downloads: 206444, identifier: 'CarnivalOfSouls_ipod', title: 'Carnival of Souls', year: 1962 },
  { downloads: 203776, identifier: 'King_of_the_Zombies', title: 'King of the Zombies', year: 1941 },
  { downloads: 203588, identifier: 'rogues_tavern', title: "Rogue's Tavern", year: 1936 },
  { downloads: 198567, identifier: 'hellhole.-1985.1080p.-blu-ray.-h-264.-aac-rarbg', title: 'Hellhole (1985)', year: 1985 },
  { downloads: 197816, identifier: 'DrillerKillerUncut1979', title: 'Driller Killer-Uncut', year: 1979 },
  { downloads: 194726, identifier: 'HowAwfulAboutAllan', title: 'How Awful About Allan', year: 1970 },
  { downloads: 193597, identifier: 'Bluebeard', title: 'Bluebeard', year: 1944 },
  { downloads: 182081, identifier: 'DrJekyllandMrHyde', title: 'Dr. Jekyll and Mr. Hyde', year: 1920 },
  { downloads: 180684, identifier: 'phantom_ship', title: 'Phantom Ship , The', year: 1936 }
];
// MusicBrainz release-group search by tag and date window. Answered 17 Nov 2026 (trimmed to the fields used).
export const MUSIC = [
  { id: '8471d490-2267-422e-841d-eafdda6f9346', title: 'For Akira I', 'first-release-date': '2026-10-30', 'primary-type': 'Album', 'artist-credit': [{ name: 'Lopsha', artist: { name: 'Aleksei Prokhorov' } }], tags: [{ name: 'industrial' }, { name: 'post-punk' }, { name: 'darkwave' }, { name: 'gothic rock' }] },
  { id: '129c3dcb-818c-4ed8-88fc-2ffca2db8cbd', title: 'Witch Wife in an Alien World', 'first-release-date': '2026-10-09', 'primary-type': 'Album', 'artist-credit': [{ name: 'Smoulder', artist: { name: 'Smoulder' } }], tags: [{ name: 'doom metal' }, { name: 'epic doom metal' }] },
  { id: 'd9951c22-b799-4755-853e-ced83ea6a26e', title: 'Spacefold', 'first-release-date': '2026-10-06', 'primary-type': 'Album', 'artist-credit': [{ name: 'Ruptured World', artist: { name: 'Ruptured World' } }], tags: [{ name: 'dark ambient' }] },
  { id: '84ebcd68-1947-4cda-b9d3-8c2253bf8e0e', title: 'In The Days Of Dust', 'first-release-date': '2026-11-20', 'primary-type': 'Album', 'artist-credit': [{ name: 'Unveiling', artist: { name: 'Unveiling' } }], tags: [{ name: 'doom metal' }, { name: 'sludge metal' }] },
  { id: 'e6d04742-1d4b-4a85-bc4e-01ec9db6cc9b', title: 'From the Dark', 'first-release-date': '2026-10-23', 'primary-type': 'Album', 'artist-credit': [{ name: 'Iommi', artist: { name: 'Tony Iommi' } }], tags: [{ name: 'heavy metal' }, { name: 'metal' }, { name: 'doom metal' }] },
  { id: '594649bf-9978-4930-b7e3-b27fb0354b9f', title: 'Eye of the Monolithicrypt', 'first-release-date': '2026-11-06', 'primary-type': 'Album', 'artist-credit': [{ name: 'Besotten', artist: { name: 'Besotten' } }], tags: [{ name: 'death metal' }, { name: 'death doom metal' }] },
  { id: '9ea13e4a-b5e2-4963-ba3a-7cace089b9bd', title: 'Steamroom 70', 'first-release-date': '2026-10-28', 'primary-type': 'Album', 'artist-credit': [{ name: 'Jim O’Rourke', artist: { name: 'Jim O’Rourke' } }], tags: [{ name: 'electroacoustic' }, { name: 'drone' }, { name: 'dark ambient' }] },
  { id: '9f24dc7d-2bf6-44b8-9af1-e68b0d64cab2', title: 'Echoes of Mandylion', 'first-release-date': '2026-10-12', 'primary-type': 'Album', 'secondary-types': ['Live'], 'artist-credit': [{ name: 'The Gathering', artist: { name: 'The Gathering' } }], tags: [{ name: 'alternative rock' }, { name: 'gothic rock' }] }
];

// The Met collection API. Search answered 23 Nov 2026 (v1.1; the v1 search address was retired on 1 Oct 2026);
// object 729582 is the real record, trimmed. 999001 stands for a work that is not public domain.
export const MET_SEARCH = { total: 692, objectIDs: [729582, 999001] };
export const MET_OBJECTS = {
  729582: { objectID: 729582, isPublicDomain: true, primaryImage: 'https://images.metmuseum.org/CRDImages/dp/original/DP864822.jpg', primaryImageSmall: 'https://images.metmuseum.org/CRDImages/dp/web-large/DP864822.jpg',
    department: 'Drawings and Prints', objectName: 'Print', title: "Cupid's Skeleton", artistDisplayName: 'José Guadalupe Posada', objectDate: 'ca. 1892', medium: 'Type-metal engraving and letterpress on buff paper', objectURL: 'https://www.metmuseum.org/art/collection/search/729582' },
  999001: { objectID: 999001, isPublicDomain: false, primaryImage: '', primaryImageSmall: '', title: 'Not open', artistDisplayName: 'Someone' }
};
// A one-pixel PNG, standing in for the museum's picture file.
export const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64');
