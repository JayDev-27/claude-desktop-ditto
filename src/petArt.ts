export type PetArt = { id: string; name: string; url: string; rows?: number };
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
/** Accept Codex/ChatGPT pet atlases: v1 is 8×9 cells, v2 adds two look-direction rows. */
async function atlasRows(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  const { width, height } = bitmap;
  bitmap.close();
  if (width === 1536 && height === 1872) return 9;
  if (width === 1536 && height === 2288) return 11;
  throw Error(
    "Choose a Codex pet sheet: 1536 × 1872 (v1, 8×9) or 1536 × 2288 (v2, 8×11) with 192 × 208 cells.",
  );
}
const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
export async function saveArt(blob: Blob, name: string) {
  if (
    !["image/png", "image/webp"].includes(blob.type) ||
    blob.size > 20 * 1024 * 1024
  )
    throw Error("Choose a PNG or WebP sprite sheet under 20 MiB.");
  const rows = await atlasRows(blob);
  const record = {
    id: "custom-" + crypto.randomUUID(),
    name,
    url: await dataUrl(blob),
    rows,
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
export const importArt = (file: File) =>
  saveArt(file, file.name.replace(/\.[^.]+$/, ""));
/** Import a pet hatched by Codex (stored under ~/.codex/pets). */
export async function importCodexPet(pet: {
  name: string;
  mime: string;
  data: string;
}) {
  const bytes = Uint8Array.from(atob(pet.data), (c) => c.charCodeAt(0));
  return saveArt(new Blob([bytes], { type: pet.mime }), pet.name);
}
