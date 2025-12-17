import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { createBloomFilter } from './bloom-filter';
import { djb2 } from './string-hash';
import { tokenize, parseTrigrams } from './trigram';

export interface Document {
  path: string;
  title: string;
  description?: string;
  keywords?: string;
  [index: string]: unknown;
}

const ensureDir = async (dir: string) => mkdir(dir, { recursive: true });
const writeJson = async (filePath: string, payload: unknown) => {
  await ensureDir(dirname(filePath));
  await writeFile(filePath, JSON.stringify(payload), 'utf8');
};

interface IndexOpts {
  indexPath: string;
  trigramPrefixBundling?: number;
  wordHashPrefixBundling?: number;
}

export async function indexDocuments(docs: Document[], opts: string | IndexOpts): Promise<void> {
  const indexPath = typeof opts === 'string' ? opts : opts.indexPath;
  const bloomFilterPath = join(indexPath, 'words.json');
  const documentsPath = join(indexPath, 'd');
  const trigramPath = join(indexPath, 't');
  const wordsPath = join(indexPath, 'w');
  const trigramPrefixBundling = typeof opts !== 'string' ? (opts?.trigramPrefixBundling ?? 1) : 1;
  const wordHashPrefixBundling = typeof opts !== 'string' ? (opts?.wordHashPrefixBundling ?? 2) : 2;

  const bloomFilter = createBloomFilter({ m: 1024 * 1024 * 8, k: 4 });
  // [trigram: string]: word[]
  const trigramIndex: Record<string, string[]> = {};
  // [word: string]: docId[]
  const wordIndex: Record<string, string[]> = {};

  for (const doc of docs) {
    const docId = djb2(doc.path).toString(36);

    // Gather words for the document
    const docWords = tokenize([doc.title, doc.description, doc.keywords].filter(Boolean).join(' '));
    const words = new Set<string>(docWords);

    // Add words to the global words index
    for (const word of words) {
      wordIndex[word] ??= [];
      wordIndex[word].push(docId);
    }

    // Add words to the bloom filter
    for (const word of words) {
      bloomFilter.add(word);
    }

    // Add trigrams to inverted index for fuzzy searching
    for (const word of words) {
      const trigrams = parseTrigrams(word);
      for (const trigram of trigrams) {
        trigramIndex[trigram] ??= [];
        trigramIndex[trigram].push(word);
      }
    }

    // Write the document to file
    const docPath = join(documentsPath, `${doc.slug}.json`);
    await writeJson(docPath, doc);
  }

  // Write word bloom filter to file
  await writeJson(bloomFilterPath, bloomFilter);

  // Write word index files after bundling by prefix
  // [prefix: string]: Record<word: string, docId[]>
  const bundledWordIndex: Record<string, Record<string, string[]>> = {};
  for (const [word, docIds] of Object.entries(wordIndex)) {
    const wordHash = djb2(word).toString(36);
    const prefix = wordHash.slice(0, wordHashPrefixBundling);
    bundledWordIndex[prefix] ??= {};
    bundledWordIndex[prefix][word] = docIds;
  }
  for (const [prefix, words] of Object.entries(bundledWordIndex)) {
    const bundlePath = join(wordsPath, `${prefix}.json`);
    await writeJson(bundlePath, words);
  }

  //Write trigram index files after bundling by prefix
  // [prefix: string]: Record<trigram: string, word[]>
  const bundledTrigramIndex: Record<string, Record<string, string[]>> = {};
  for (const [trigram, words] of Object.entries(trigramIndex)) {
    const prefix = trigram.slice(0, trigramPrefixBundling);
    bundledTrigramIndex[prefix] ??= {};
    bundledTrigramIndex[prefix][trigram] = words;
  }
  for (const [prefix, trigrams] of Object.entries(bundledTrigramIndex)) {
    const bundlePath = join(trigramPath, `${prefix}.json`);
    await writeJson(bundlePath, trigrams);
  }
}
