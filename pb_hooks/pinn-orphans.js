// pb_hooks/pinn-orphans.js
// Compartir: uploaded files whose record no longer exists. Not a *.pb.js -> only included via require() (orphans.pb.js).
//
// PocketBase deletes the files of a record together with it. On a host without a disk of its own the copy in Supabase only hears of a
// deletion when the server stops normally (compartir/render/start.sh). After a crash the next start therefore brings back photos and
// documents somebody has deleted - unreachable in the app, but still stored. This module removes them again; the next normal stop
// carries the deletion over to Supabase.
//
// Careful on purpose: only folders storage/<collection>/<record> of an existing collection, only if the database answers and does not
// know the record, and only files older than a day (an upload is written before its record is saved).

const AGE_S = 24 * 3600;
const ID_RE = /^[a-z0-9]{15}$/;

function names(dir) { return $os.readDir(dir).filter(d => d.isDir()).map(d => String(d.name())); }
// storage = folder of the uploads, nowS = seconds; returns the number of removed folders
function run(storage, nowS) {
    let cols = [], removed = 0;
    try { cols = names(storage); } catch (e) { return 0; }   // nothing uploaded yet
    cols.forEach(c => {
        let col = null;
        try { col = $app.findCollectionByNameOrId(c); } catch (e) { return; }   // unknown (e.g. an add-on that is not installed now): keep
        if (!col || col.id !== c) return;
        const ids = names(storage + "/" + c).filter(id => ID_RE.test(id));
        for (let i = 0; i < ids.length; i += 200) {
            const part = ids.slice(i, i + 200), known = {};
            $app.findRecordsByIds(col, part).forEach(r => { known[r.id] = true; });   // throws if the database does not answer
            part.filter(id => !known[id]).forEach(id => {
                const dir = storage + "/" + c + "/" + id;
                if ($os.readDir(dir).some(f => nowS - Number(f.info().modTime().unix()) < AGE_S)) return;
                $os.removeAll(dir);
                removed++;
            });
        }
    });
    if (removed) console.log("[Files] " + removed + " folder(s) of deleted records removed.");
    return removed;
}

module.exports = { run };
