import { djb2 } from './string-hash';
import { tokenize, getTokenTrigrams } from './trigram';
import { createBloomFilter, BloomFilter, BloomFilterParams } from './bloom-filter';

const INDEX_PATH = process.env.INDEX_PATH || '/index';
const TRIGRAM_PREFIX_BUNDLING = parseInt(process.env.TRIGRAM_PREFIX_BUNDLING || '1');
const WORD_HASH_PREFIX_BUNDLING = parseInt(process.env.WORD_HASH_PREFIX_BUNDLING || '2');

// Cache for the bloom filter to avoid reloading
let bloomFilterCache: Promise<BloomFilter> = fetch(`${INDEX_PATH}/words.json`)
  .then(res => res.json())
  .then((data: BloomFilterParams) => createBloomFilter(data));

// Jaccard Index
function jaccardIndex(setA: Set<string>, setB: Set<string>): number {
  const intersection = new Set([...setA].filter(x => setB.has(x)));
  const union = new Set([...setA, ...setB]);
  if (union.size === 0) return 0;
  return intersection.size / union.size;
}

export async function searchIndex(input: string): Promise<string[]> {
  // 1. Load Bloom Filter
  // Load the bloom filter of all words using fetch and rely on the browser cache to avoid reloading
  const bloomFilter = await bloomFilterCache;

  // Tokenize input
  const words = tokenize(input);
  const potentialWords: string[] = [];
  const missingWords: string[] = [];

  // 2. Check Bloom Filter
  // Each word then should be checked in the bloom filter for possible existence in the indexed set
  for (const word of words) {
    if (bloomFilter.has(word)) {
      potentialWords.push(word);
    } else {
      missingWords.push(word);
    }
  }

  // Load word index for potential words to confirm existence
  const wordIndexData = new Map<string, string[]>(); // word -> docIds
  const loadedPrefixes = new Set<string>();

  const loadWords = async (wordList: string[]) => {
    const wordsToLoad = new Set<string>();
    const wordToPrefix = new Map<string, string>();

    for (const word of wordList) {
      const hash = djb2(word).toString(36);
      const prefix = hash.slice(0, WORD_HASH_PREFIX_BUNDLING);
      if (!loadedPrefixes.has(prefix)) {
        wordsToLoad.add(prefix);
      }
      wordToPrefix.set(word, prefix);
    }

    // Load the word-hash files
    await Promise.all(
      Array.from(wordsToLoad).map(async prefix => {
        try {
          const res = await fetch(`${INDEX_PATH}/w/${prefix}.json`);
          if (res.ok) {
            const data = await res.json();
            for (const [w, ids] of Object.entries(data)) {
              wordIndexData.set(w, ids as string[]);
            }
          }
        } catch (e) {
          // ignore
        } finally {
          loadedPrefixes.add(prefix);
        }
      })
    );
  };

  // Load potential words
  await loadWords(potentialWords);

  // Identify false positives (unable to load) and move to missingWords
  const confirmedWords: string[] = [];
  for (const word of potentialWords) {
    if (wordIndexData.has(word)) {
      confirmedWords.push(word);
    } else {
      // For each word that is unable to load... do trigram fuzzy matching
      missingWords.push(word);
    }
  }

  // 3. Fuzzy Matching for missing words
  const resolvedWords: string[] = [];
  const trigramFilesToLoad = new Set<string>();
  const wordToTrigrams = new Map<string, string[]>();

  for (const word of missingWords) {
    const trigrams = getTokenTrigrams(word);
    if (trigrams.length === 0) continue;
    wordToTrigrams.set(word, trigrams);

    for (const trigram of trigrams) {
      const prefix = trigram.slice(0, TRIGRAM_PREFIX_BUNDLING);
      trigramFilesToLoad.add(prefix);
    }
  }

  // Trigram files should be loaded in paralell and asynchronously using fetch
  const trigramMap = new Map<string, string[]>();
  await Promise.all(
    Array.from(trigramFilesToLoad).map(async prefix => {
      try {
        const res = await fetch(`${INDEX_PATH}/t/${prefix}.json`);
        if (res.ok) {
          const data = await res.json();
          // trigram to word mapping looked up within the file when bundling is used
          for (const [t, wList] of Object.entries(data)) {
            trigramMap.set(t, wList as string[]);
          }
        }
      } catch (e) {
        // ignore
      }
    })
  );

  for (const word of missingWords) {
    const trigrams = wordToTrigrams.get(word);
    if (!trigrams) continue;

    const candidates = new Set<string>();
    for (const t of trigrams) {
      const matches = trigramMap.get(t);
      if (matches) {
        matches.forEach(m => candidates.add(m));
      }
    }

    // Jaccard Index scoring
    let bestMatch = '';
    let bestScore = 0;
    const wordTrigramSet = new Set(trigrams);

    for (const candidate of candidates) {
      const candidateTrigrams = new Set(getTokenTrigrams(candidate));
      const score = jaccardIndex(wordTrigramSet, candidateTrigrams);
      if (score > bestScore) {
        bestScore = score;
        bestMatch = candidate;
      }
    }

    if (bestScore > 0.3) {
      // Threshold
      resolvedWords.push(bestMatch);
    }
  }

  // Load index for resolved words
  // For each word... resolved via fuzzy matching load the word-hash files
  await loadWords(resolvedWords);

  // 4. Aggregate and Rank
  // Aggregate the document ids and rank them based on the number of matching words
  const docIdCounts = new Map<string, number>();
  const allWords = [...confirmedWords, ...resolvedWords];

  for (const word of allWords) {
    const ids = wordIndexData.get(word);
    if (ids) {
      for (const id of ids) {
        docIdCounts.set(id, (docIdCounts.get(id) || 0) + 1);
      }
    }
  }

  const sortedDocs = [...docIdCounts.entries()].sort((a, b) => b[1] - a[1]).map(entry => entry[0]);
  return sortedDocs;
}

export interface Document {
  slug: string;
  title: string;
  [index: string]: unknown;
}

export async function loadSearchResult(docId: string): Promise<Document> {
  // Given a document id... load the document meta data json file
  const res = await fetch(`${INDEX_PATH}/d/${docId}.json`);
  return await res.json();
}

export async function loadSearchResults(docIds: string[]): Promise<Document[]> {
  return Promise.all(docIds.map(id => loadSearchResult(id)));
}
