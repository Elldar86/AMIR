// Plain HTTP on a home network can use IndexedDB read/write transactions to
// serialize synchronous localStorage updates across tabs of the same origin.
export function browserLocks() {
  if (navigator.locks) return navigator.locks;
  let connection;
  function connect() {
    if (!connection) connection = new Promise((resolve, reject) => {
      const request = indexedDB.open('amirkhan-racing-write-lock', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('locks');
      request.onerror = () => { connection = undefined; reject(request.error); };
      request.onsuccess = () => resolve(request.result);
    });
    return connection;
  }
  return {
    async request(key, update) {
      const db = await connect();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('locks', 'readwrite');
        let result;
        const read = tx.objectStore('locks').get(key);
        read.onsuccess = () => {
          try { result = update(); }
          catch (error) { tx.abort(); reject(error); }
        };
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error ?? new Error('Запись прервана'));
      });
    },
  };
}
