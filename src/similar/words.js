import { call } from '../models/http.js';
import { SearchError } from '../search/http.js';

const MODEL = 'gemini-3.1-flash-lite';
// Dollars a token, read December 2026.
const PRICE = { in: 0.25 / 1e6, out: 1.5 / 1e6 };
const LIST = { type: 'ARRAY', items: { type: 'STRING' } };

// What the results should share with the image, and what to describe for it.
export const MATCHES = {
  style: 'its style: era or movement, medium, color, composition and mood',
  colors: 'its colors: name the main ones and how they are combined',
  subject: 'its subject: what is shown, and what it is doing',
  layout: 'its layout: where things sit, how much is empty, and how the lettering is placed',
};

const search = (match, wish, several) => `You help an art director find more images that share something with ${several ? 'these. They were grouped because they belong together. Describe what most of them have in common, not any one of them' : 'this one'}: ${match.map((m) => MATCHES[m]).join('; and ')}.
For "web", write 5 image search phrases, each 3 to 5 words. Describe what should be shared, and nothing that only this image has. Add the kind of thing it is (poster, packaging, photo and so on).
Never name the exact work, its maker, or any words printed in it. Make the phrases different from each other.
For "museum", write 5 search terms of 1 or 2 words that museum catalogs use for works that would look like this: object types, techniques, subjects or movements.${
  wish ? `\nThe art director also wants the results to fit these words, so work them into every phrase and term: ${JSON.stringify(wish)}` : ''}`;

const SHARED = `These images were grouped by an art director because together they show one style. Say what they have in common, so that a new image could be made in that style.
Answer with one line of 6 to 14 words: short descriptions separated by commas, such as "curling art nouveau lines, muted gold and green, flat poster lettering".
Only name what most of them share, out of medium, era or movement, color, line, light, texture, composition and lettering. Never name artists, works or brands.`;

async function ask(text, images, schema, { env, fetch }) {
  const body = await call('Google', `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    fetch,
    method: 'POST',
    headers: { 'x-goog-api-key': env.GEMINI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text }, ...images.map(({ type, bytes, url }) => (url ? { fileData: { mimeType: type, fileUri: url } } : { inlineData: { mimeType: type, data: bytes.toString('base64') } }))] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: schema, required: Object.keys(schema) } },
    }),
  });
  const { promptTokenCount: read = 0, candidatesTokenCount: wrote = 0, thoughtsTokenCount: thought = 0 } = body?.usageMetadata ?? {};
  try {
    return { ...JSON.parse(body.candidates[0].content.parts.map((p) => p.text ?? '').join('')), cost: read * PRICE.in + (wrote + thought) * PRICE.out };
  } catch {
    throw new SearchError(`Google could not describe ${images.length > 1 ? 'those images' : 'that image'}`);
  }
}

/**
 * Describes the style of one image, or what a group shares, as search words.
 * @returns {Promise<{ web: string[], museum: string[], cost: number }>} cost in dollars
 */
export async function styleWords(images, match, wish, deps) {
  const { web, museum, cost } = await ask(search(match, wish, images.length > 1), images, { web: LIST, museum: LIST }, deps);
  return { web: web.slice(0, 5), museum: museum.slice(0, 5), cost };
}

/** Says in one short line what several images have in common. */
export async function sharedStyle(images, deps) {
  const { style, cost } = await ask(SHARED, images, { style: { type: 'STRING' } }, deps);
  return { style: style.trim().replace(/\.$/, ''), cost };
}
