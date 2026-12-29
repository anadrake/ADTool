import * as europeana from './providers/europeana.js';
import * as pexels from './providers/pexels.js';
import * as smithsonian from './providers/smithsonian.js';
import { SearchError } from './http.js';
import { searchesLeft } from './serpapi-client.js';
import { checkKey as checkSerper } from '../similar/serper.js';

/** Museums have no way to check a key on its own, so this runs one small free search with it. */
const tryMuseum = (museum, envName) => (key, { fetch = globalThis.fetch } = {}) => museum.search({ query: 'poster', page: 0 }, { env: { [envName]: key }, fetch }).catch(() => {
  throw new SearchError(`${museum.label} did not accept that key. A new key can take a few minutes to work`, 400);
});

/** The search services that need a key. Everyone uses their own, and adds it in Settings. */
export const services = [
  {
    web: true, id: 'serpapi', label: 'SerpApi', use: 'Pinterest, Google Images and more', envName: 'SERPAPI_KEY', keyPage: { name: 'SerpApi', url: 'https://serpapi.com/manage-api-key' },
    checkKey: (key, { fetch = globalThis.fetch } = {}) => searchesLeft({ env: { SERPAPI_KEY: key }, fetch }),
  },
  { web: true, id: 'serper', label: 'Serper', use: 'More Like This', envName: 'SERPER_KEY', keyPage: { name: 'Serper', url: 'https://serper.dev/api-keys' }, checkKey: checkSerper },
  { web: true, id: 'pexels', label: 'Pexels', use: 'Optional and free, stock videos', envName: 'PEXELS_KEY', keyPage: { name: 'Pexels', url: 'https://www.pexels.com/api/' }, checkKey: tryMuseum(pexels, 'PEXELS_KEY') },
  { id: 'smithsonian', label: 'Smithsonian', use: 'Optional and free, one more museum', envName: 'SMITHSONIAN_KEY', keyPage: { name: 'Data.gov', url: 'https://api.data.gov/signup/' }, checkKey: tryMuseum(smithsonian, 'SMITHSONIAN_KEY') },
  { id: 'europeana', label: 'Europeana', use: 'Optional and free, European museums', envName: 'EUROPEANA_KEY', keyPage: { name: 'Europeana', url: 'https://www.europeana.eu' }, checkKey: tryMuseum(europeana, 'EUROPEANA_KEY') },
];
