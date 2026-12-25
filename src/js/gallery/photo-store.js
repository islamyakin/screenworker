let database = null;

export const idbResult = (r) =>
  new Promise((ok, no) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });

export async function openPhotoStore(mode) {
  if (!database) {
    const r = indexedDB.open('kino', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
    database = idbResult(r);
  }
  return (await database).transaction('photos', mode).objectStore('photos');
}

export const getPhoto = async (id) => idbResult((await openPhotoStore('readonly')).get(id));

export const listPhotos = async () =>
  (await idbResult((await openPhotoStore('readonly')).getAll())).reverse();
