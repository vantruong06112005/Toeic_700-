# Vocabulary data

The static catalog is `manifest.json`. It contains Test and Part metadata only;
each Part points to a separate JSON array in `parts/`. The browser fetches the
catalog at startup and fetches a Part's word file only when that Part is opened.
The management table renders 50 rows per page.

## Adding a Test or Part

1. Add a JSON file under `parts/` containing word objects with `id`, `word`,
   `pos`, `phonetic`, `meaning`, and `example` fields.
2. Add the Test and Part metadata to `manifest.json`, including the word count
   and relative `dataPath`.
3. Keep IDs unique. New catalog entries are merged into the browser's saved
   catalog, so additions remain visible to users with existing local data.

Test and Part metadata can be extended with fields such as `source`, `topics`,
or `level`; word records can likewise carry optional `topics`, `part`, and
`level` fields. The loader and IndexedDB store keep these fields intact.
User-specific favorites and review schedules should be stored separately from
the static word records, keyed by user and word ID.

For example:

```json
{
  "id": "toeic-2027-test-11",
  "name": "ETS 2027 - Test 11",
  "expanded": false,
  "parts": [
    {
      "id": "toeic-2027-test-11-p5",
      "name": "Part 5: Incomplete Sentences",
      "description": "Vocabulary for Part 5",
      "wordCount": 0,
      "dataPath": "data/parts/toeic-2027-test-11-p5.json"
    }
  ]
}
```

## User data and hosting limits

Vocabulary added or edited in the website is stored in IndexedDB, partitioned
by Test and Part; only catalog metadata is stored separately. Existing
`toeic_vocab_master_v3` LocalStorage data is migrated on first load. Browser
storage is local to that browser and is not synchronized between users or
devices; use JSON export/import for backups and transfer.

GitHub Pages is static hosting, not a writeable database. Keep the repository
and individual JSON assets within GitHub's current limits. If the catalog or
word files become too large for the repository or slow to download, keep the
manifest/API contract and change the data loader to fetch Part assets from an
object store or a database-backed API. User edits that must synchronize across
devices also require an authenticated write API; IndexedDB alone cannot provide
that.
