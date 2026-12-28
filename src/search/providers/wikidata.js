import { getJson } from '../http.js';

export const id = 'wikidata';
export const label = 'Great museums of Europe';
export const kind = 'museum';
export const restricted = true; // Volunteers entered the licenses, not the museums.
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 60;
// These museums have no open search of their own. Wikidata lists their works, with public domain pictures.
const MUSEUMS = {
  // The Louvre's works are listed under its departments: paintings, Egypt, Near East, drawings, antiquities, sculpture.
  Q19675: 'Louvre, Paris',
  Q3044768: 'Louvre, Paris',
  Q3044749: 'Louvre, Paris',
  Q3044751: 'Louvre, Paris',
  Q3044753: 'Louvre, Paris',
  Q3044747: 'Louvre, Paris',
  Q3044772: 'Louvre, Paris',
  Q23402: "Musée d'Orsay, Paris",
  Q160112: 'Museo del Prado, Madrid',
  Q132783: 'Hermitage Museum, Saint Petersburg',
  Q6373: 'British Museum, London',
  Q180788: 'National Gallery, London',
  Q51252: 'Uffizi, Florence',
  Q95569: 'Kunsthistorisches Museum, Vienna',
  Q165631: 'Gemäldegalerie, Berlin',
  Q176251: 'Thyssen-Bornemisza Museum, Madrid',
};

export async function search({ query, page }, { fetch }) {
  // Quotes, colons and backslashes would change the meaning of the search.
  const words = query.replace(/["\\:|{}\n]/g, ' ').trim();
  const inMuseums = Object.keys(MUSEUMS).map((q) => `P195=${q}`).join('|');
  const sparql = `SELECT ?i (SAMPLE(?p) AS ?img) (MIN(?n) AS ?rank) (SAMPLE(?c) AS ?museum) (SAMPLE(?t) AS ?title) (SAMPLE(?an) AS ?artist) (MIN(?d) AS ?date) WHERE {
  hint:Query hint:optimizer "None".
  SERVICE wikibase:mwapi {
    bd:serviceParam wikibase:api "Search"; wikibase:endpoint "www.wikidata.org"; wikibase:limit ${(page + 1) * PER_PAGE};
      mwapi:srsearch "${words} haswbstatement:P18 haswbstatement:P6216=Q19652 haswbstatement:${inMuseums}".
    ?i wikibase:apiOutputItem mwapi:title. ?n wikibase:apiOrdinal true.
  }
  FILTER(?n >= ${page * PER_PAGE})
  ?i wdt:P195 ?c. FILTER(?c IN (${Object.keys(MUSEUMS).map((q) => `wd:${q}`).join(', ')}))
  ?i wdt:P18 ?p.
  OPTIONAL { ?i rdfs:label ?en. FILTER(LANG(?en) = "en") }
  OPTIONAL { ?i rdfs:label ?any. FILTER(LANG(?any) IN ("mul", "fr", "es", "de", "it")) }
  BIND(COALESCE(?en, ?any) AS ?t)
  OPTIONAL { ?i wdt:P170 ?a. ?a rdfs:label ?an. FILTER(LANG(?an) = "en") }
  OPTIONAL { ?i wdt:P571 ?d }
} GROUP BY ?i ORDER BY ?rank`;
  const params = new URLSearchParams({ format: 'json', query: sparql });
  const { results } = await getJson(label, `https://query.wikidata.org/sparql?${params}`, {
    fetch,
    headers: { 'User-Agent': 'ADTool/1.0 (art reference search)' },
  });
  return { results: results.bindings.map(toResult), hasMore: results.bindings.length > PER_PAGE * 0.9 };
}

function toResult(r) {
  const item = r.i.value.split('/').at(-1);
  const file = r.img.value.replace(/^http:/, 'https:');
  return {
    id: `wikidata:${item}`,
    title: [r.title?.value ?? 'Untitled', r.date && Number.parseInt(r.date.value, 10)].filter(Boolean).join(', '),
    // Wikimedia keeps ready-made copies at these widths.
    thumbUrl: `${file}?width=500`,
    imageUrl: `${file}?width=1920`,
    pageUrl: `https://www.wikidata.org/wiki/${item}`,
    source: MUSEUMS[r.museum.value.split('/').at(-1)],
    artist: r.artist?.value ?? null,
    license: 'Public domain',
    width: null,
    height: null,
  };
}
