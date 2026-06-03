/* ================================================================
   db.js – IndexedDB wrapper for CricShort
   Stores all match data offline with simple promise-based API
================================================================ */

const DB = (() => {
  const DB_NAME    = 'CricShortDB';
  const DB_VERSION = 1;
  const STORE      = 'matches';
  let _db = null;

  /* Open / create the database */
  function open() {
    return new Promise((resolve, reject) => {
      if (_db) { resolve(_db); return; }
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = e => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('by_date', 'date', { unique: false });
        }
      };

      req.onsuccess  = e => { _db = e.target.result; resolve(_db); };
      req.onerror    = e => reject(e.target.error);
    });
  }

  /* Save or overwrite a match object */
  async function saveMatch(matchObj) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readwrite');
      const st  = tx.objectStore(STORE);
      const req = st.put(matchObj);
      req.onsuccess = () => resolve(matchObj);
      req.onerror   = e  => reject(e.target.error);
    });
  }

  /* Load a single match by id */
  async function getMatch(id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readonly');
      const st  = tx.objectStore(STORE);
      const req = st.get(id);
      req.onsuccess = e => resolve(e.target.result || null);
      req.onerror   = e => reject(e.target.error);
    });
  }

  /* Get all matches (sorted newest first) */
  async function getAllMatches() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx   = db.transaction(STORE, 'readonly');
      const st   = tx.objectStore(STORE);
      const req  = st.getAll();
      req.onsuccess = e => {
        const matches = e.target.result || [];
        matches.sort((a, b) => b.date - a.date);
        resolve(matches);
      };
      req.onerror = e => reject(e.target.error);
    });
  }

  /* Delete a match by id */
  async function deleteMatch(id) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx  = db.transaction(STORE, 'readwrite');
      const st  = tx.objectStore(STORE);
      const req = st.delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror   = e  => reject(e.target.error);
    });
  }

  return { open, saveMatch, getMatch, getAllMatches, deleteMatch };
})();
