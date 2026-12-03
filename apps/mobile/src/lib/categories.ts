// Spending category and merchant from a transaction description (#140).
// Whole words only: the old substring checks filed "Sarah" and "Noah" under
// Albert Heijn (they contain "ah") and "chair" under transport ("air").
// Server-side categories (roadmap F6) will replace this guess.

export type SpendCategory = 'groceries' | 'dining' | 'transport' | 'subs' | 'bills' | 'shopping' | 'travel' | 'other';

interface Rule { cat: SpendCategory; words: string[]; merchant?: string }

// Checked in order; the first rule with a matching word wins. Multi-word
// entries must appear as that phrase.
const RULES: Rule[] = [
  { cat: 'groceries', merchant: 'Albert Heijn', words: ['albert heijn', 'ah'] },
  { cat: 'groceries', merchant: 'Delhaize', words: ['delhaize'] },
  { cat: 'groceries', merchant: 'Colruyt', words: ['colruyt'] },
  { cat: 'groceries', words: ['groceries', 'supermarket', 'grocery'] },
  { cat: 'transport', merchant: 'Uber', words: ['uber'] },
  { cat: 'transport', merchant: 'NMBS', words: ['nmbs', 'sncb'] },
  { cat: 'transport', words: ['taxi', 'train', 'transport', 'bus', 'metro', 'parking', 'fuel'] },
  { cat: 'travel', merchant: 'Brussels Airlines', words: ['brussels airlines'] },
  { cat: 'travel', words: ['airline', 'airlines', 'flight', 'hotel', 'booking.com', 'airbnb'] },
  { cat: 'dining', merchant: 'Starbucks', words: ['starbucks'] },
  { cat: 'dining', words: ['restaurant', 'coffee', 'cafe', 'café', 'dining', 'lunch', 'dinner', 'pizza', 'food'] },
  { cat: 'subs', merchant: 'Spotify', words: ['spotify'] },
  { cat: 'subs', merchant: 'Netflix', words: ['netflix'] },
  { cat: 'subs', words: ['youtube', 'subscription', 'premium'] },
  { cat: 'bills', words: ['bill', 'bills', 'rent', 'utilities', 'invoice', 'tax', 'electricity', 'water', 'internet'] },
  { cat: 'shopping', merchant: 'Amazon', words: ['amazon'] },
  { cat: 'shopping', merchant: 'Bol.com', words: ['bol.com', 'bol'] },
  { cat: 'shopping', words: ['shopping', 'clothes', 'store', 'shop'] },
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const COMPILED = RULES.map(r => ({ ...r, re: new RegExp(`(^|[^\\p{L}\\p{N}])(${r.words.map(escape).join('|')})(?=$|[^\\p{L}\\p{N}])`, 'iu') }));

export function categorize(description: string | null | undefined): { cat: SpendCategory; merchant: string } {
  const desc = (description || '').trim();
  for (const r of COMPILED) {
    if (r.re.test(desc)) return { cat: r.cat, merchant: r.merchant ?? (desc || 'Other') };
  }
  return { cat: 'other', merchant: desc || 'Other' };
}
