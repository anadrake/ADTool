import { SearchError } from './search/http.js';

/** The services that are paid for, and the page where each shows what is left and sells more. */
export const accounts = {
  google: { label: 'Google', envName: 'GEMINI_API_KEY', page: 'https://aistudio.google.com/billing' },
  openai: { label: 'OpenAI', envName: 'OPENAI_API_KEY', page: 'https://platform.openai.com/settings/organization/billing/overview' },
  openrouter: { label: 'OpenRouter', envName: 'OPENROUTER_API_KEY', page: 'https://openrouter.ai/settings/credits', read: readOpenRouter },
  serpapi: { label: 'SerpApi', envName: 'SERPAPI_KEY', page: 'https://serpapi.com/change-plan', unit: 'searches' },
  serper: { label: 'Serper', envName: 'SERPER_KEY', page: 'https://serper.dev/billing', unit: 'credits' },
};
export const accountOf = (envName) => Object.keys(accounts).find((id) => accounts[id].envName === envName);

/**
 * The error for a service that wants to be paid first. The page offers its billing page with it.
 * `capped` means that a spending limit was reached, so there may still be credit.
 */
export const outOf = (id, { capped = false } = {}) => {
  const { label } = accounts[id];
  return Object.assign(new SearchError(capped ? `You’ve reached your spending limit at ${label}` : `You’re out of ${label} credits`, 402), { out: id, capped });
};

/** Reads a model service's refusal. Returns the error to show when it is about money, and null for anything else. */
export function moneyTrouble(service, status, { code, type, message = '', metadata } = {}) {
  if (service === 'Google' && (status === 402 || (status === 429 && /credits? (are|is) depleted/i.test(message)))) return outOf('google');
  if (service === 'OpenAI' && (/^(credit_balance_exhausted|insufficient_quota)$/.test(code) || type === 'insufficient_quota')) return outOf('openai', { capped: /_limit_exceeded$/.test(code) });
  // OpenRouter also answers 402 while other requests are still being paid for. That passes by itself.
  if (service === 'OpenRouter' && status === 402 && metadata?.limit_source !== 'openrouter_in_flight_budget') return outOf('openrouter', { capped: metadata?.limit_source === 'openrouter_key_limit' });
  return null;
}

/** What is left at OpenRouter, in dollars. Asking is free. Many keys may not see it, and then this is null. */
async function readOpenRouter(key, { fetch }) {
  const ask = async (path) => {
    const res = await fetch(`https://openrouter.ai/api/v1/${path}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(8000) });
    return res.ok ? (await res.json()).data : null;
  };
  const all = await ask('credits');
  if (Number.isFinite(all?.total_credits) && Number.isFinite(all.total_usage)) return { left: all.total_credits - all.total_usage, total: all.total_credits };
  const own = await ask('key'); // A key with its own spending limit does say how much of that is left.
  return Number.isFinite(own?.limit) && Number.isFinite(own.limit_remaining) ? { left: own.limit_remaining, total: own.limit } : null;
}
