## Static Indexing

Building the static index is a simple function call to `indexDocuments()` exported from `static-inverted-index/build-index`. Be sure to clear the destination directory or provide a fresh directory for the output before calling.

### indexDocuments() Options

- `indexPath`: Required to path to the output directory
- `trigramPrefixBundling`: 1,2, or 3 - size of the trigram prefix to bundle based on their prefix into a single file e.g. a or (ab, ac, ad) or (abc, abd, abe) - sites with a small number of documents can use 1
- `wordHashPrefixBundling`: size of the word hash prefix to bundle. For example, 71hbfj and 71hgty would be in the same file if bundling is 2 under the file /index/w/71.json - set to -1 to disable bundling

### Index File Structure

- `/{indexPath}/words.json` - bloom filter for all words
- `/{indexPath}/w/{word-hash-prefix}.json` - contains a mapping of words to a flat array of hashed document ids e.g. {apple: [1,7,23,e2], apply: [3,9,j12]}
- `/{indexPath}/t/{trigram-prefix}.json` - trigrams to fuzzy resolve match to words. will contain a mapping of trigrams to an array of words e.g. a.json with a trigram_prefix_bundling of 1 may contain {arc: [arch, march], abs: [abs, absolute], ...}
- `/{indexPath}/d/{doc-id}.json` - document's meta data, doc-id will be the document slug encoded to a number through djb2 hashing function and then converted to a base36 string

## Client Code

Code on the client side can either use the `searchIndex()` function directly or import the provided `SearchInput.tsx` headless component which uses `searchIndex()` on a debounced input and relies on the website to display the search results.

### React Component

### searchIndex function

The `searchIndex()` function performs searches based on the following algorithm:

1. Load the bloom filter of all words using fetch and rely on the browser cache to avoid reloading it multiple times
2. Each word then should be checked in the bloom filter for possible existence in the indexed set
3. For each word that is unable to load or not in the bloom filter do trigram fuzzy matching with Jaccard Index scoring
4. Trigram files should be loaded in paralell and asynchronously using fetch and then the trigram to word mapping looked up within the file when bundling is used
5. For each word that is in the bloom filter and those resolved via fuzzy matching load the word-hash files and get the document ids
6. Aggregate the document ids and rank them based on the number of matching words
7. Load the document meta data for the top N documents and return them
