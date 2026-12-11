// The ghosts' store for the HD view (hires-view.js): one per track, your best run there, kept in the browser (IndexedDB).
'use strict';
(function (root) {
  // the ghosts: one per track (its contents), your best run there, in this browser's IndexedDB ('stunts-ghosts': room
  // for every track, apart from the tracks and replays in localStorage). Those once kept in localStorage move over.
  let ghostDb = null;
  const gdb = () => ghostDb || (ghostDb = new Promise((res, rej) => {
    const r = indexedDB.open('stunts-ghosts', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('g');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }).then(async db => {
    // (each kept one moved over and dropped from localStorage at once; one that won't read is dropped)
    let keys = []; try { for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i)); } catch (_) {}
    for (const k of keys) {
      const m = /^stunts-ghost:(.+:.+)$/.exec(k);
      if (m) try {
        const t = m[1], b = new Float32Array(Uint8Array.from(atob(localStorage.getItem(k)), c => c.charCodeAt(0)).buffer);
        let car = null; try { car = JSON.parse(localStorage.getItem('stunts-ghost-car:' + t)); } catch (_) {}
        const sc = +localStorage.getItem('stunts-ghost-t:' + t);
        await putBetter(db, t, { best: b, score: sc > 0 ? sc : b[0], car });
      } catch (_) {}
      try { if (/^stunts-ghost(-car|-t)?:|^stunts-ghosts$|^stunts-ghost-idx-v2$/.test(k)) localStorage.removeItem(k); } catch (_) {}
    }
    return db;
  }));
  // (a run is stored only if it beats the one stored: one transaction, so two never cross)
  const putBetter = (db, track, v) => new Promise(res => {
    const q = db.transaction('g', 'readwrite'), st = q.objectStore('g'), r = st.get(track);
    r.onsuccess = () => { if (!r.result || v.score < r.result.score) st.put(v, track); };
    q.oncomplete = q.onerror = q.onabort = res;
  });
  const ghostGet = track => gdb().then(db => new Promise(res => { const r = db.transaction('g').objectStore('g').get(track); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); })).catch(() => null);
  const ghostSet = (track, v) => gdb().then(db => putBetter(db, track, v)).catch(() => {});
  root.StuntsGhostDb = { ghostGet, ghostSet };
})(window);
