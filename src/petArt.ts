export type PetArt = { id: string; name: string; url: string };
function openArt(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("ditto-companions", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("sheets", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function getArt(id: string): Promise<PetArt | undefined> {
  const db = await openArt();
  return new Promise((resolve, reject) => {
    const req = db.transaction("sheets").objectStore("sheets").get(id);
    req.onsuccess = () => {
      db.close();
      resolve(req.result);
    };
    req.onerror = () => {
      db.close();
      reject(req.error);
    };
  });
}
export async function importArt(file: File) {
  if (
    !["image/png", "image/webp"].includes(file.type) ||
    file.size > 20 * 1024 * 1024
  )
    throw Error("Choose a PNG or WebP sprite sheet under 20 MiB.");
  const bitmap = await createImageBitmap(file);
  const valid = bitmap.width === 1536 && bitmap.height === 1872;
  bitmap.close();
  if (!valid)
    throw Error("Choose a 1536 × 1872 sheet arranged in 8 columns and 9 rows.");
  const url = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  const record = {
    id: "custom-" + crypto.randomUUID(),
    name: file.name.replace(/\.[^.]+$/, ""),
    url,
  };
  const db = await openArt();
  await new Promise<void>((resolve, reject) => {
    const txn = db.transaction("sheets", "readwrite");
    txn.objectStore("sheets").put(record);
    txn.oncomplete = () => resolve();
    txn.onerror = () => reject(txn.error);
    txn.onabort = () => reject(txn.error);
  }).finally(() => db.close());
  return { id: record.id, name: record.name };
}
