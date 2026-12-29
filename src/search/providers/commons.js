import { hasWebSearch } from '../index.js';
import { getJson, SearchError } from '../http.js';

export const id = 'commons';
export const label = 'Wikimedia Commons';
export const kind = 'film';
export const supportsSite = false;
export const isConfigured = () => true;

const PER_PAGE = 40;
const LONGEST = 3600;

export async function search({ query, page }, { env, fetch }) {
  const words = query.replace(/[:"\\|]/g, ' ').trim();
  const params = new URLSearchParams({
    action: 'query', format: 'json', origin: '*',
    generator: 'search', gsrnamespace: '6', gsrlimit: String(PER_PAGE), gsroffset: String(page * PER_PAGE),
    gsrsearch: `${words} filetype:video${hasWebSearch(env) ? '' : ' haslicense:unrestricted'}`,
    prop: 'videoinfo', viprop: 'url|size|mime|extmetadata|derivatives', viurlwidth: '480',
  });
  const data = await getJson(label, `https://commons.wikimedia.org/w/api.php?${params}`, { fetch });
  // It answers a busy search with a 200 and this.
  if (data.error) throw new SearchError(`${label} is too busy right now`);
  const files = Object.values(data.query?.pages ?? {}).sort((a, b) => a.index - b.index);
  return { results: files.map(toResult).filter(Boolean), hasMore: Boolean(data.continue?.gsroffset) };
}

const plain = (html) => html?.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim() || null;

function licenseOf(short = '') {
  if (/^cc0/i.test(short)) return 'CC0';
  return /^(public domain|pd\b)/i.test(short) ? 'Public domain' : short || null;
}

function toResult({ pageid, title, videoinfo: [info] = [] }) {
  if (!info?.thumburl || info.duration > LONGEST) return null;
  const { extmetadata: about = {}, derivatives = [] } = info;
  // A smaller copy that every browser plays. The original comes last.
  const copies = derivatives.filter((d) => /webm|mp4/.test(d.type) && d.height).sort((a, b) => (b.height <= 480) - (a.height <= 480) || Math.abs(a.height - 480) - Math.abs(b.height - 480));
  return {
    id: `commons:${pageid}`,
    title: title.replace(/^File:/, '').replace(/\.\w+$/, '').replaceAll('_', ' '),
    thumbUrl: info.thumburl,
    imageUrl: info.thumburl,
    pageUrl: info.descriptionurl,
    source: label,
    artist: plain(about.Artist?.value),
    license: licenseOf(about.LicenseShortName?.value),
    width: info.width || null,
    height: info.height || null,
    video: copies[0]?.src ?? info.url,
    duration: Math.round(info.duration) || null,
    from: info.duration > 40 ? Math.min(30, Math.round(info.duration / 5)) : 0,
  };
}
