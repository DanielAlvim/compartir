// pb_hooks/pinn-diary.js
// Emotional diary of a family (since 2.6.0). Not a *.pb.js -> only included via require() (diary.pb.js).
// Collection "diary_entries": family, author (profile), client (ID the app gives a new entry: sent twice = stored once), day,
// emotion ("" = none), mood (0 = not rated, never filled in by itself), text, photos (protected files).
// Everybody of the family reads, only the author changes or deletes. The collection API is locked; the family always comes from the
// signed-in profile, never from the request. Nothing of an entry goes into logs, notices or push messages.

const COL = "diary_entries";
const EMOTIONS = ["happy", "calm", "sad", "angry", "tired", "anxious", "excited", "surprised"];
const TEXT_MAX = 20000;
const PHOTOS_MAX = 6;
const PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_ENTRIES = 20000;   // shortcut: the whole history in one answer, ask by period once a family gets near this

function findCol(name) { try { return $app.findCollectionByNameOrId(name); } catch (e) { return null; } }
function fail(code, text, status) { const e = new Error(text); e.pinnCode = code; e.pinnStatus = status || 400; return e; }

function ensureSchema() {
    if (findCol(COL)) return true;
    const fam = findCol("families"), profiles = findCol("profiles");
    if (!fam || !profiles) { console.log("[Diary] Collections \"families\"/\"profiles\" missing - set up at the next start."); return false; }
    $app.save(new Collection({
        type: "base",
        name: COL,
        fields: [
            { name: "family", type: "relation", collectionId: fam.id, cascadeDelete: true, maxSelect: 1, required: true },
            { name: "author", type: "relation", collectionId: profiles.id, cascadeDelete: true, maxSelect: 1, required: true },
            { name: "client", type: "text", max: 40, required: true },
            { name: "day", type: "text", max: 10, required: true },
            { name: "emotion", type: "text", max: 20 },
            { name: "mood", type: "number", onlyInt: true, min: 0, max: 10 },
            { name: "text", type: "text", max: TEXT_MAX },
            { name: "photos", type: "file", maxSelect: PHOTOS_MAX, maxSize: PHOTO_BYTES, mimeTypes: ["image/jpeg", "image/png", "image/webp"], protected: true },
            { name: "created", type: "autodate", onCreate: true, onUpdate: false },
            { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: [
            "CREATE INDEX `idx_diary_entries_family_day` ON `" + COL + "` (`family`, `day`)",
            "CREATE UNIQUE INDEX `idx_diary_entries_client` ON `" + COL + "` (`author`, `client`)",
        ],
        listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    }));
    console.log("[Diary] Collection \"" + COL + "\" created.");
    return true;
}

// Who asks: a profile with a family that is no guest
function who(e) {
    const users = require(`${__hooks}/pinn-users.js`);
    const family = users.familyOf(e);
    if (!family || users.isGuest(e)) throw fail("not_allowed", "Not allowed.", 403);
    return { family: family, id: e.auth.id };
}
function isDate(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ""));
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
// Checks what the app sent; latest = last day allowed (tomorrow in UTC, so no time zone is refused). photos = how many there will be
function clean(body, latest, photos) {
    const b = body || {}, text = String(b.text || "").replace(/\r\n?/g, "\n").replace(/^\s*\n|\s+$/g, "");
    if (text.length > TEXT_MAX) throw fail("long", "The text is too long.");
    const day = String(b.day || "");
    if (!isDate(day) || day > latest) throw fail("date", "This date is not possible.");
    const emotion = String(b.emotion || "");
    if (emotion && EMOTIONS.indexOf(emotion) < 0) throw fail("emotion", "Unknown emotion.");
    const mood = String(b.mood || "") === "" ? 0 : Number(b.mood);
    if (Math.floor(mood) !== mood || mood < 0 || mood > 10) throw fail("mood", "The mood is a whole number from 1 to 10.");
    if (!text && !emotion && !mood && !photos) throw fail("empty", "The entry is empty.");
    return { text: text, day: day, emotion: emotion, mood: mood };
}
function photosOf(r) { const p = r.get("photos"); return (Array.isArray(p) ? p : p ? [p] : []).map(String).filter(Boolean); }
function view(r, me, names) {
    return { id: r.id, author: r.getString("author"), name: (names[r.getString("author")] || {}).name || "", member: (names[r.getString("author")] || {}).member || "", mine: r.getString("author") === me, day: r.getString("day"),
        at: r.getString("created"), emotion: r.getString("emotion"), mood: r.getInt("mood"), text: r.getString("text"), photos: photosOf(r) };
}
function namesOf(family) {
    const out = {};
    $app.findRecordsByFilter("profiles", "family = {:f}", "", 0, 0, { f: family }).forEach(p => { out[p.id] = { name: p.getString("username"), member: p.getString("member") }; });
    return out;
}
function own(u, id) {
    let r = null;
    try { r = $app.findFirstRecordByFilter(COL, "id = {:id} && family = {:f}", { id: String(id || ""), f: u.family }); } catch (e) { r = null; }
    if (!r) throw fail("gone", "This entry no longer exists.", 404);
    if (r.getString("author") !== u.id) throw fail("not_author", "Only the author may change this entry.", 403);
    return r;
}

function list(e) {
    const u = who(e), names = namesOf(u.family);
    let space = "";
    try { space = $app.findRecordById("families", u.family).getString("name"); } catch (err) { space = ""; }
    const rows = $app.findRecordsByFilter(COL, "family = {:f}", "-day,-created", MAX_ENTRIES, 0, { f: u.family });
    return { space: space, entries: rows.map(r => view(r, u.id, names)) };
}
// body (multipart or JSON): id (change) or client (new), family (the space the person saw and agreed to), day, emotion, mood, text,
// keep (JSON list of the stored photos that stay, change only); files "photos"
function save(e) {
    const u = who(e), body = e.requestInfo().body || {};
    // a draft written for another space never lands in this one
    if (String(body.family || "") !== u.family) throw fail("other_space", "The active family has changed.", 409);
    let files = [];
    try { files = e.findUploadedFiles("photos") || []; } catch (err) { files = []; }
    let rec = null, keep = [];
    if (body.id) {
        rec = own(u, body.id);
        try { keep = JSON.parse(String(body.keep || "[]")); } catch (err) { keep = []; }
        keep = photosOf(rec).filter(n => Array.isArray(keep) && keep.indexOf(n) >= 0);
    } else {
        const client = String(body.client || "");
        if (!/^[A-Za-z0-9-]{8,40}$/.test(client)) throw fail("client", "The entry has no ID.");
        try { rec = $app.findFirstRecordByFilter(COL, "author = {:a} && client = {:c}", { a: u.id, c: client }); } catch (err) { rec = null; }
        if (rec) return { entry: view(rec, u.id, namesOf(u.family)), again: true };   // the answer to the first try got lost
        rec = new Record(findCol(COL));
        rec.set("family", u.family); rec.set("author", u.id); rec.set("client", client);
    }
    if (keep.length + files.length > PHOTOS_MAX) throw fail("photos", "Too many photos.");
    const v = clean(body, new Date(Date.now() + 86400000).toISOString().slice(0, 10), keep.length + files.length);
    Object.keys(v).forEach(k => rec.set(k, v[k]));
    rec.set("photos", keep.concat(files));
    try { $app.save(rec); } catch (err) {
        if (/photos/i.test(err.message)) throw fail("photo", "A photo cannot be used.");
        throw fail("save", "The entry could not be saved.");   // never the reason in full: it could quote the text
    }
    return { entry: view(rec, u.id, namesOf(u.family)) };
}
function remove(e) { const u = who(e); $app.delete(own(u, (e.requestInfo().body || {}).id)); return { ok: true }; }
function photo(e) {
    const u = who(e), q = e.request.url.query(), name = String(q.get("name") || "");
    let r = null;
    try { r = $app.findFirstRecordByFilter(COL, "id = {:id} && family = {:f}", { id: String(q.get("id") || ""), f: u.family }); } catch (err) { r = null; }
    if (!r || photosOf(r).indexOf(name) < 0) throw fail("gone", "Not found.", 404);
    const fsys = $app.newFilesystem();
    try { fsys.serve(e.response, e.request, r.baseFilesPath() + "/" + name, "photo.jpg"); } finally { try { fsys.close(); } catch (err) { /* ignore */ } }
}

module.exports = { ensureSchema, clean, list, save, remove, photo };
