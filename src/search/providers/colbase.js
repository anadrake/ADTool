import { getJson } from '../http.js';

export const id = 'colbase';
export const label = 'National Museums of Japan';
export const kind = 'museum';
export const restricted = true; // Every use needs the credit "ColBase".
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 60;
const MUSEUMS = {
  tnm: 'Tokyo National Museum',
  kyohaku: 'Kyoto National Museum',
  narahaku: 'Nara National Museum',
  kyuhaku: 'Kyushu National Museum',
};

// ColBase holds the collections of Japan's national museums. Japan Search, run by the National Diet Library, searches it.
export async function search({ query, page }, { fetch }) {
  const params = new URLSearchParams({
    keyword: `"${query.replaceAll('"', ' ').trim().replace(/(\w{3,})s$/, '$1')}"`, // quoted, or loose matches come first
    'f-db': 'cobas',
    'f-contents': 'thumb',
    size: String(PER_PAGE),
    from: String(page * PER_PAGE),
  });
  const { list, hit } = await getJson(label, `https://jpsearch.go.jp/api/item/search/jps-cross?${params}`, { fetch });
  return {
    results: list.map((r) => r.common).filter((r) => r.contentsRightsType === 'ccby' && r.thumbnailUrl?.[0] && MUSEUMS[museumOf(r)]).map(toResult),
    hasMore: (page + 1) * PER_PAGE < hit,
  };
}

function toResult(r) {
  return {
    id: `colbase:${r.id}`,
    title: clean(r.titleEn || r.title),
    // The listed picture is tiny; the same address has larger copies, though Nara has no middle size.
    thumbUrl: r.thumbnailUrl[0].replace('/slideshow_s/', museumOf(r) === 'narahaku' ? '/slideshow_s/' : '/slideshow_l/'),
    imageUrl: r.thumbnailUrl[0].replace('/slideshow_s/', '/slideshow/'),
    pageUrl: r.linkUrl,
    source: MUSEUMS[museumOf(r)],
    artist: null,
    license: 'CC BY (credit ColBase)',
    width: null,
    height: null,
  };
}

const museumOf = (r) => r.linkUrl.split('/').at(-2);
const clean = (s) => s.replace(/&lt;.*?&gt;|<.*?>/g, '').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
