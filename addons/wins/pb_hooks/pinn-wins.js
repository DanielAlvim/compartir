// pb_hooks/pinn-wins.js
// Add-on "wins" (Little Wins). Not a *.pb.js -> only included via require() (wins.pb.js).
// Collection "wins": one record per win – family, owner (profile), text, date (YYYY-MM-DD), category ("" = none).
// Private to its owner: the collection API is locked for everyone, the routes only ever touch records of the signed-in profile.
// A win goes together with its profile or family (cascadeDelete).

const COL = "wins";
const CATEGORIES = ["family", "health", "work", "home", "learning", "me"];
const TEXT_MAX = 280;
const MAX_WINS = 10000;

function findCol(name) { try { return $app.findCollectionByNameOrId(name); } catch (e) { return null; } }
function fail(code, text) { const e = new Error(text); e.pinnCode = code; return e; }

function ensureSchema() {
    if (findCol(COL)) return true;
    const fam = findCol("families"), profiles = findCol("profiles");
    if (!fam || !profiles) { console.log("[Wins] Collections \"families\"/\"profiles\" missing - set up at the next start."); return false; }
    $app.save(new Collection({
        type: "base",
        name: COL,
        fields: [
            { name: "family", type: "relation", collectionId: fam.id, cascadeDelete: true, maxSelect: 1, required: true },
            { name: "owner", type: "relation", collectionId: profiles.id, cascadeDelete: true, maxSelect: 1, required: true },
            { name: "text", type: "text", max: TEXT_MAX, required: true },
            { name: "date", type: "text", max: 10, required: true },
            { name: "category", type: "text", max: 20 },
            { name: "created", type: "autodate", onCreate: true, onUpdate: false },
            { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: ["CREATE INDEX `idx_wins_owner_date` ON `" + COL + "` (`owner`, `date`)"],
        listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    }));
    console.log("[Wins] Collection \"" + COL + "\" created.");
    return true;
}

function isDate(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ""));
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
// Checks what the app sent; latest = last day allowed (tomorrow in UTC, so no time zone is refused)
function clean(body, latest) {
    const text = String((body && body.text) || "").replace(/\s+/g, " ").trim().slice(0, TEXT_MAX);
    if (!text) throw fail("text", "Please write what went well.");
    const date = String((body && body.date) || "");
    if (!isDate(date) || date > latest) throw fail("date", "This date is not possible.");
    const category = String((body && body.category) || "");
    return { text: text, date: date, category: CATEGORIES.indexOf(category) >= 0 ? category : "" };
}
function view(r) { return { id: r.id, text: r.getString("text"), date: r.getString("date"), category: r.getString("category") }; }
function own(familyId, userId, id) {
    try { return $app.findFirstRecordByFilter(COL, "id = {:id} && owner = {:u} && family = {:f}", { id: String(id), u: userId, f: familyId }); }
    catch (e) { throw fail("gone", "This win no longer exists."); }
}

function list(familyId, userId) {
    return $app.findRecordsByFilter(COL, "owner = {:u} && family = {:f}", "-date,-created", MAX_WINS, 0, { u: userId, f: familyId }).map(view);
}
function save(familyId, userId, body) {
    const v = clean(body, new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    let rec;
    if (body.id) rec = own(familyId, userId, body.id);
    else {
        rec = new Record(findCol(COL));
        rec.set("family", familyId);
        rec.set("owner", userId);
    }
    Object.keys(v).forEach(k => rec.set(k, v[k]));
    $app.save(rec);
    return view(rec);
}
function remove(familyId, userId, id) { $app.delete(own(familyId, userId, id)); }

module.exports = { ensureSchema, clean, list, save, remove };
