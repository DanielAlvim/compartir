// pb_hooks/pinn-glucose.js
// Add-on "health": blood glucose (Compartir 2.3). Not a *.pb.js -> only included via require() (health.pb.js).
// Collections (API locked for everyone, only the routes in health.pb.js):
//   glucose_readings  family, profile (the person themself), value (mg/dL, whole number), measured (UTC), note
//   glucose_shares    family, owner (shares), viewer (may read) - since Compartir 2.5 for the whole health page, see sharedMembers
// Only the person sees the readings – neither parents nor admins do – until they share them with a profile of the family. Shared means
// read, never change. The values never appear in a push message, and both collections stay out of the family export (pinn-export.js).
// Readings and shares go together with the profile or the family (cascadeDelete).

const READINGS = "glucose_readings", SHARES = "glucose_shares";
const NOTE_MAX = 300, VALUE_MAX = 9999;
const ID_RE = /^[a-z0-9]{15}$/;

function findCol(name) { try { return $app.findCollectionByNameOrId(name); } catch (e) { return null; } }
function fail(code, text) { const e = new Error(text); e.code = code; return e; }

function ensureSchema() {
    if (findCol(READINGS) && findCol(SHARES)) return true;
    const fam = findCol("families"), profiles = findCol("profiles");
    if (!fam || !profiles) { console.log("[Glucose] Collections \"families\"/\"profiles\" missing - set up at the next start."); return false; }
    const rel = (name, col) => ({ name: name, type: "relation", collectionId: col.id, cascadeDelete: true, maxSelect: 1, minSelect: 0, required: true });
    const create = (name, fields, index) => {
        if (findCol(name)) return;
        $app.save(new Collection({ type: "base", name: name, fields: fields, indexes: [index], listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null }));
        console.log("[Glucose] Collection \"" + name + "\" created.");
    };
    create(READINGS, [
        rel("family", fam), rel("profile", profiles),
        { name: "value", type: "number", onlyInt: true, min: 1, max: VALUE_MAX, required: true },
        { name: "measured", type: "date", required: true },
        { name: "note", type: "text", max: NOTE_MAX },
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ], "CREATE INDEX `idx_glucose_readings_profile` ON `" + READINGS + "` (`profile`, `measured`)");
    create(SHARES, [
        rel("family", fam), rel("owner", profiles), rel("viewer", profiles),
        { name: "created", type: "autodate", onCreate: true, onUpdate: false },
    ], "CREATE UNIQUE INDEX `idx_glucose_shares_pair` ON `" + SHARES + "` (`owner`, `viewer`)");
    return true;
}

// Checks what the app sent; now = milliseconds
function clean(body, now) {
    const value = Number(body && body.value);
    if (!Number.isInteger(value) || value < 1 || value > VALUE_MAX) throw fail("value", "The value must be a whole number in mg/dL.");
    const raw = String((body && body.measured) || "");
    const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(raw) ? Date.parse(raw) : NaN;
    if (isNaN(at) || at < Date.UTC(1900, 0, 1)) throw fail("date", "This date is not possible.");
    if (at > now + 10 * 60000) throw fail("future", "The date is in the future.");   // 10 minutes: clocks differ
    return { value: value, measured: new Date(at).toISOString().replace("T", " "), note: String((body && body.note) || "").trim().slice(0, NOTE_MAX) };
}

function view(r) { return { id: r.id, value: r.getInt("value"), measured: r.getString("measured"), note: r.getString("note") }; }
function readings(familyId, profileId) {
    return $app.findRecordsByFilter(READINGS, "profile = {:p} && family = {:f}", "-measured", 0, 0, { p: profileId, f: familyId }).map(view);
}
// Profiles of the family that readings can be shared with
function others(familyId, userId) {
    return $app.findRecordsByFilter("profiles", "family = {:f} && id != {:u}", "username", 0, 0, { f: familyId, u: userId })
        .filter(r => ["admin", "member"].indexOf(r.getString("role")) >= 0);
}

// -> { readings, people: [{ id, member, name, shared }], from: [{ id, member, name, readings }] }
function list(familyId, userId) {
    const people = others(familyId, userId), who = r => ({ id: r.id, member: r.getString("member"), name: r.getString("username") });
    const shares = $app.findRecordsByFilter(SHARES, "family = {:f} && (owner = {:u} || viewer = {:u})", "", 0, 0, { f: familyId, u: userId });
    const mine = shares.filter(s => s.getString("owner") === userId).map(s => s.getString("viewer"));
    const from = shares.filter(s => s.getString("viewer") === userId).map(s => s.getString("owner"));
    return {
        readings: readings(familyId, userId),
        people: people.map(r => Object.assign(who(r), { shared: mine.indexOf(r.id) >= 0 })),
        from: people.filter(r => from.indexOf(r.id) >= 0).map(r => Object.assign(who(r), { readings: readings(familyId, r.id) })),
    };
}

function own(familyId, userId, id) {
    try { return $app.findFirstRecordByFilter(READINGS, "id = {:id} && profile = {:u} && family = {:f}", { id: String(id || ""), u: userId, f: familyId }); }
    catch (e) { return null; }
}
// body: { id, new, value, measured, note } – the app chooses the ID of a new reading, so sending it again after a lost answer saves it once
function save(familyId, userId, body) {
    const v = clean(body, Date.now());
    if (!ID_RE.test(String(body.id || ""))) throw fail("id", "The ID of the reading is missing.");
    let rec = own(familyId, userId, body.id);
    if (!rec) {
        if (!body.new) throw fail("gone", "This reading no longer exists.");
        rec = new Record(findCol(READINGS));
        rec.set("id", String(body.id));
        rec.set("family", familyId);
        rec.set("profile", userId);
    }
    Object.keys(v).forEach(k => rec.set(k, v[k]));
    $app.save(rec);
    return view(rec);
}
function remove(familyId, userId, id) {
    const rec = own(familyId, userId, id);
    if (rec) $app.delete(rec);   // already gone: that is what was asked for
}
// body: { profile, on }
function share(familyId, userId, body) {
    const viewer = String(body.profile || "");
    let rec = null;
    try { rec = $app.findFirstRecordByFilter(SHARES, "owner = {:u} && viewer = {:v}", { u: userId, v: viewer }); } catch (e) { rec = null; }
    if (body.on !== true) { if (rec) $app.delete(rec); return; }
    if (rec) return;
    if (!others(familyId, userId).some(r => r.id === viewer)) throw fail("unknown_person", "Unknown person.");
    rec = new Record(findCol(SHARES));
    rec.set("family", familyId);
    rec.set("owner", userId);
    rec.set("viewer", viewer);
    $app.save(rec);
}

// Members whose health this profile may read: a share counts for the whole health page (readings, appointments, medicines) since Compartir 2.5
function sharedMembers(familyId, userId) {
    if (!findCol(SHARES)) return [];
    const owners = $app.findRecordsByFilter(SHARES, "family = {:f} && viewer = {:u}", "", 0, 0, { f: familyId, u: userId }).map(s => s.getString("owner"));
    return others(familyId, userId).filter(r => owners.indexOf(r.id) >= 0 && r.getString("member")).map(r => r.getString("member"));
}

module.exports = { ensureSchema, clean, list, save, remove, share, sharedMembers };
