const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'but',
  'by',
  'for',
  'if',
  'in',
  'into',
  'is',
  'it',
  'no',
  'not',
  'of',
  'on',
  'or',
  'such',
  'that',
  'the',
  'their',
  'then',
  'there',
  'these',
  'they',
  'this',
  'to',
  'was',
  'will',
  'with',
  'you',
  'your',
  'i',
  'he',
  'she',
  'we',
  'him',
  'her',
  'us',
  'what',
  'which',
  'who',
  'whom',
  'whose',
  'my',
  'mine',
  'yours',
  'his',
  'hers',
  'ours',
  'theirs',
  'me',
  'do',
  'does',
  'did',
  'have',
  'has',
  'had',
  'having',
  'can',
  'could',
  'shall',
  'should',
  'may',
  'might',
  'must',
]);

export function tokenize(str: string): string[] {
  const tokens = str
    .toLowerCase()
    .split(/\s+/)
    .map(t => t.replace(/(?:ing|'s)$/, ''))
    .map(w => w.replace(/[^a-z0-9]/g, ''))
    .filter(token => token.length > 2 && !STOP_WORDS.has(token.toLowerCase()));
  return tokens;
}

export function getTokenTrigrams(token: string): string[] {
  const trigrams: string[] = [];
  for (let i = 0; i < token.length - 2; i++) {
    trigrams.push(token.slice(i, i + 3));
  }
  return trigrams;
}

export function parseTrigrams(str: string): string[] {
  return tokenize(str)
    .map(token => getTokenTrigrams(token))
    .flat();
}
