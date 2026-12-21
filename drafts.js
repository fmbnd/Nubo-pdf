// Keep each draft's metadata separate so listing drafts never reads every PDF.
const dbName = "nubo-drafts-" + new URL(".", location.href).pathname;
function transaction(mode, start) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("index", { keyPath: "id" });
      request.result.createObjectStore("files");
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(["index", "files"], mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () =>
        reject(tx.error || new Error("Draft changed in another tab"));
      start(
        tx.objectStore("index"),
        tx.objectStore("files"),
        (value) => {
          result = value;
        },
        () => tx.abort(),
      );
      db.close();
    };
  });
}

export function listDrafts() {
  return transaction("readonly", (index, files, done) => {
    const all = index.getAll();
    all.onsuccess = () =>
      done(all.result.sort((a, b) => b.updated - a.updated));
  });
}

// Check and update the revision in one transaction. A stale tab cannot
// silently overwrite or recreate a draft changed in another tab.
function access(mode, draft, action) {
  return transaction(mode, (index, files, done, abort) => {
    const check = index.get(draft.id);
    check.onsuccess = () => {
      if (check.result?.revision !== draft.revision) return abort();
      action(index, files, done);
    };
  });
}

export function readDraft(draft) {
  return access("readonly", draft, (index, files, done) => {
    const file = files.get(draft.id);
    file.onsuccess = () => done(file.result);
  });
}

export function saveDraft({ draft, name, list, i }, page) {
  const previous = draft || { id: crypto.randomUUID() };
  return access("readwrite", previous, (index, files, done) => {
    const next = {
      id: previous.id,
      revision: (previous.revision || 0) + 1,
      name,
      page,
      updated: Date.now(),
    };
    index.put(next);
    files.put(list[i], next.id);
    done(next);
  });
}

export function deleteDraft(draft) {
  return access("readwrite", draft, (index, files) => {
    index.delete(draft.id);
    files.delete(draft.id);
  });
}
