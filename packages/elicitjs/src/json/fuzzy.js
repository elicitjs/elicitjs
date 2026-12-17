// @ts-check
// fuzzy.js — lightweight edit-distance suggestions for unknown keywords and options.

/**
 * Levenshtein distance between two strings.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function levenshtein(a, b) {
    const m = a.length;
    const n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    /** @type {number[]} */
    let prev = new Array(n + 1);
    /** @type {number[]} */
    let curr = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
        curr[0] = i;
        const ca = a.charCodeAt(i - 1);
        for (let j = 1; j <= n; j++) {
            const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
            curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        }
        const tmp = prev;
        prev = curr;
        curr = tmp;
    }
    return prev[n];
}

/**
 * Rank the closest candidate names to `query`.
 * Prefers case-insensitive exact/prefix/substring matches, then bounded edit distance.
 * @param {string} query
 * @param {Iterable<string>} candidates
 * @param {number} [limit]
 * @returns {string[]}
 */
export function closestKeywords(query, candidates, limit = 5) {
    const q = String(query || '').trim();
    if (!q) return [];
    const ql = q.toLowerCase();
    /** @type {Array<{ name: string, score: number }>} */
    const scored = [];
    for (const name of candidates) {
        const nl = name.toLowerCase();
        if (nl === ql) {
            scored.push({ name, score: 0 });
            continue;
        }
        const dist = levenshtein(ql, nl);
        const maxDist = Math.max(2, Math.floor(Math.max(ql.length, nl.length) * 0.45));
        const suffix = nl.includes('.') ? nl.slice(nl.lastIndexOf('.') + 1) : nl;
        const suffixDist = suffix !== nl ? levenshtein(ql, suffix) : dist;
        const bestDist = Math.min(dist, suffixDist);

        if (nl.startsWith(ql) || ql.startsWith(nl)) {
            scored.push({ name, score: 0.5 + bestDist * 0.1 });
        } else if (nl.includes(ql) || ql.includes(nl)) {
            scored.push({ name, score: 1 + bestDist * 0.1 });
        } else if (bestDist <= maxDist) {
            scored.push({ name, score: 2 + bestDist });
        }
    }
    scored.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
    return scored.slice(0, limit).map((s) => s.name);
}

/**
 * Format a compact suggestion tail for an unknown-keyword error.
 * Short candidate lists (<= 8) print in full; larger lists print the closest matches.
 * @param {string} query
 * @param {string[]} candidates
 * @param {number} [limit]
 * @returns {string}
 */
export function formatSuggestions(query, candidates, limit = 5) {
    if (candidates.length <= 8) return `Known: ${candidates.join(', ')}.`;
    const near = closestKeywords(query, candidates, limit);
    if (near.length) return `Did you mean: ${near.join(', ')}?`;
    return `(${candidates.length} keywords available.)`;
}
