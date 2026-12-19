import type { Product, SearchAlias } from './types.ts';

/**
 * 60+ built-in Hinglish, Nepali & trade showroom aliases so staff and walk-in
 * customers can search naturally (e.g., "safed italian farsh", "kala mandir pathar").
 */
export const DEFAULT_HINGLISH_ALIASES: Record<string, string[]> = {
  // Colours
  safed: ['white', 'alabaster', 'ivory', 'statuario', 'calacatta', 'carrara'],
  seto: ['white', 'ivory', 'alabaster', 'statuario'],
  white: ['safed', 'seto', 'alabaster', 'ivory'],
  kala: ['black', 'obsidian', 'nero', 'marquina', 'dark'],
  kalo: ['black', 'nero', 'dark'],
  black: ['kala', 'kalo', 'nero', 'obsidian'],
  hara: ['green', 'emerald', 'verde', 'serpentine'],
  hariyo: ['green', 'verde', 'emerald'],
  laal: ['red', 'rosso', 'maroon'],
  rato: ['red', 'rosso'],
  peela: ['yellow', 'gold', 'amber'],
  pahelo: ['gold', 'amber', 'yellow'],
  sunahra: ['gold', 'amber', 'calacatta'],
  bhura: ['brown', 'taupe', 'greige', 'travertine'],
  khairo: ['brown', 'taupe', 'grey', 'travertine'],
  silver: ['grey', 'slate', 'silver', 'navona'],
  chandi: ['silver', 'grey', 'slate'],
  grey: ['slate', 'silver', 'greige', 'graphite'],
  gray: ['slate', 'silver', 'greige', 'graphite'],
  // Stone types
  pathar: ['marble', 'granite', 'travertine', 'limestone', 'stone'],
  patthar: ['marble', 'granite', 'travertine', 'stone'],
  sangmarmar: ['marble', 'statuario', 'calacatta', 'carrara'],
  dhunga: ['stone', 'marble', 'granite', 'travertine'],
  // Finishes & texture
  chamkila: ['polished', 'gloss', 'mirror'],
  glossy: ['polished', 'mirror', 'high gloss'],
  matte: ['honed', 'unfilled', 'raw', 'satin', 'velvet'],
  khurdura: ['raw', 'unfilled', 'porous', 'honed'],
  chikna: ['polished', 'smooth', 'crystalline', 'mirror'],
  saada: ['minimal', 'plain', 'subtle', 'fine'],
  // Applications / rooms
  farsh: ['floor', 'flooring', 'foyer', 'lobby'],
  bhoomi: ['floor', 'flooring'],
  deewar: ['wall', 'feature walls', 'cladding', 'facade'],
  bitta: ['wall', 'feature walls'],
  bhitta: ['wall', 'feature walls', 'cladding'],
  seedi: ['stairs', 'staircase', 'foyer', 'lobby'],
  bharyang: ['stairs', 'staircase', 'foyer'],
  rasoi: ['kitchen', 'countertops', 'islands', 'vanity'],
  kitchen: ['countertops', 'islands', 'vanity'],
  mandir: ['white', 'alabaster', 'statuario', 'calacatta', 'foyer'],
  puja: ['white', 'alabaster', 'statuario', 'marble'],
  pooja: ['white', 'alabaster', 'statuario', 'marble'],
  bathroom: ['bath', 'spa', 'vanity', 'travertine'],
  snangriha: ['bath', 'spa', 'vanity'],
  bahar: ['exterior', 'facade', 'courtyard', 'paving', 'travertine'],
  counter: ['countertops', 'islands', 'bars', 'reception'],
  table: ['tabletops', 'islands', 'vanity'],
  hotel: ['hospitality', 'lobby', 'reception', 'bars'],
  // Price / tier / origin cues
  sasta: ['domestic', 'own_manufactured', 'third_party', 'travertine', 'select'],
  mahanga: ['reserve', 'extra', 'gallery prime', 'imported', 'calacatta', 'statuario'],
  videshi: ['imported', 'italy', 'spain', 'european'],
  deshi: ['domestic', 'own_manufactured'],
  italian: ['italy', 'carrara', 'calacatta', 'statuario', 'verde', 'travertine'],
  italy: ['italian', 'carrara', 'calacatta', 'statuario', 'verde', 'travertine'],
  spanish: ['spain', 'nero', 'marquina', 'basque'],
  design: ['bookmatch', 'vein', 'brecciated', 'strata'],
  daag: ['vein', 'ribbon', 'calcite', 'fractures'],
  lakir: ['vein', 'linear', 'ribbon', 'vein-cut'],
};

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const matrix: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array(b.length + 1).fill(0),
  );
  for (let i = 0; i <= a.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }
  return matrix[a.length][b.length];
}

export function buildMergedAliasMap(customAliases: SearchAlias[] = []): Record<string, string[]> {
  const merged: Record<string, string[]> = {};
  for (const [key, vals] of Object.entries(DEFAULT_HINGLISH_ALIASES)) {
    merged[key.toLowerCase()] = vals.map((v) => v.toLowerCase());
  }
  for (const alias of customAliases) {
    const k = alias.term.trim().toLowerCase();
    if (!k) continue;
    const extra = alias.expandsTo.map((v) => v.trim().toLowerCase()).filter(Boolean);
    merged[k] = Array.from(new Set([...(merged[k] || []), ...extra]));
  }
  return merged;
}

export interface SearchMatchResult {
  matched: boolean;
  score: number;
  expandedTerms: string[];
}

export function scoreProductMatch(
  product: Product,
  rawQuery: string,
  aliasMap: Record<string, string[]>,
): SearchMatchResult {
  const clean = rawQuery.trim().toLowerCase();
  if (!clean) return { matched: true, score: 1, expandedTerms: [] };

  const tokens = clean.split(/\s+/).filter(Boolean);
  const haystack = [
    product.productName,
    product.productCode,
    product.alternativeName,
    product.categoryName,
    product.subcategory,
    product.colour,
    product.design,
    product.pattern,
    product.brandName,
    product.materialType,
    product.surfaceFinish,
    product.texture,
    product.grade,
    product.usage,
    product.originType,
    product.originDetails?.countryOfOrigin,
    product.description,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const hayWords = haystack.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  let totalScore = 0;
  const usedExpansions = new Set<string>();

  for (const token of tokens) {
    // 1. Direct substring match
    if (haystack.includes(token)) {
      totalScore += product.productCode.toLowerCase().includes(token) ? 10 : 5;
      continue;
    }

    // 2. Hinglish / custom synonym alias match
    const synonyms = aliasMap[token] || [];
    const hitSyn = synonyms.find((syn) => haystack.includes(syn));
    if (hitSyn) {
      totalScore += 4;
      usedExpansions.add(`${token} → ${hitSyn}`);
      continue;
    }

    // 3. Fuzzy typo-tolerant word match (max edit distance 1 for short, 2 for long)
    if (token.length >= 4) {
      const maxDist = token.length >= 7 ? 2 : 1;
      const fuzzyHit = hayWords.some(
        (hw) => Math.abs(hw.length - token.length) <= maxDist && levenshtein(hw, token) <= maxDist,
      );
      if (fuzzyHit) {
        totalScore += 2;
        usedExpansions.add(`${token} (fuzzy)`);
        continue;
      }
    }

    return { matched: false, score: 0, expandedTerms: [] };
  }

  return {
    matched: true,
    score: totalScore + (product.isFeatured ? 0.5 : 0),
    expandedTerms: Array.from(usedExpansions),
  };
}
