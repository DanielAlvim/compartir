// pb_hooks/pinn-shopimages.js
// Pictures of the shopping lists: photos and screenshots (since 2.6.0). Not a *.pb.js -> only included via require() (shopimages.pb.js).
// Collection "shopping_images": family, owner (profile), list (ID of the shopping list, "*all*" = the general list), client (ID of the
// app: sent twice = stored once), image (protected file). The family sees them, the owner and the admins of the family delete them.
// Products are never touched here.

const COL = "shopping_images";
const BYTES = 8 * 1024 * 1024;
const MAX = 300;   // per family

function findCol(name) { try { return $app.findCollectionByNameOrId(name); } catch (e) { return null; } }
function fail(code, text, status) { const e = new Error(text); e.pinnCode = code; e.pinnStatus = status || 400; return e; }

function ensureSchema() {
    if (findCol(COL)) return true;
    const fam = findCol("families"), profiles = findCol("profiles");
    if (!fam || !profiles) { console.log("[Shopping pictures] Collections missing - set up at the next start."); return false; }
    $app.save(new Collection({
        type: "base",
        name: COL,
        fields: [
            { name: "family", type: "relation", collectionId: fam.id, cascadeDelete: true, maxSelect: 1, required: true },
            { name: "owner", type: "relation", collectionId: profiles.id, cascadeDelete: false, maxSelect: 1 },
            { name: "list", type: "text", max: 60, required: true },
            { name: "client", type: "text", max: 40, required: true },
            { name: "image", type: "file", maxSelect: 1, maxSize: BYTES, mimeTypes: ["image/jpeg", "image/png", "image/webp"], protected: true, required: true },
            { name: "created", type: "autodate", onCreate: true, onUpdate: false },
        ],
        indexes: ["CREATE UNIQUE INDEX `idx_shopping_images_client` ON `" + COL + "` (`family`, `client`)"],
        listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    }));
    console.log("[Shopping pictures] Collection \"" + COL + "\" created.");
    return true;
}
function who(e) {
    const users = require(`${__hooks}/pinn-users.js`), family = users.familyOf(e);
    if (!family || users.isGuest(e)) throw fail("not_allowed", "Not allowed.", 403);
    return { family: family, id: e.auth.id, admin: users.isAdmin(e) };
}
function one(u, id) {
    let r = null;
    try { r = $app.findFirstRecordByFilter(COL, "id = {:id} && family = {:f}", { id: String(id || ""), f: u.family }); } catch (e) { r = null; }
    if (!r) throw fail("gone", "This picture no longer exists.", 404);
    return r;
}
function view(r, u) { return { id: r.id, list: r.getString("list"), at: r.getString("created"), owner: r.getString("owner"), canDelete: u.admin || r.getString("owner") === u.id }; }

function list(e) {
    const u = who(e);
    return { images: $app.findRecordsByFilter(COL, "family = {:f}", "-created", MAX, 0, { f: u.family }).map(r => view(r, u)) };
}
function add(e) {
    const u = who(e), b = e.requestInfo().body || {}, listId = String(b.list || ""), client = String(b.client || "");
    if (!/^[\w*.:-]{1,60}$/.test(listId)) throw fail("list", "The list is missing.");
    if (!/^[A-Za-z0-9-]{8,40}$/.test(client)) throw fail("client", "The picture has no ID.");
    let r = null, files = [];
    try { r = $app.findFirstRecordByFilter(COL, "family = {:f} && client = {:c}", { f: u.family, c: client }); } catch (err) { r = null; }
    if (r) return { image: view(r, u) };   // the answer to the first try got lost
    if ($app.countRecords(COL, $dbx.hashExp({ family: u.family })) >= MAX) throw fail("full", "Too many pictures.");
    try { files = e.findUploadedFiles("image") || []; } catch (err) { files = []; }
    if (!files.length) throw fail("image", "No picture.");
    r = new Record(findCol(COL));
    r.set("family", u.family); r.set("owner", u.id); r.set("list", listId); r.set("client", client); r.set("image", files[0]);
    try { $app.save(r); } catch (err) { throw fail("image", "This picture cannot be used."); }
    return { image: view(r, u) };
}
function remove(e) {
    const u = who(e), r = one(u, (e.requestInfo().body || {}).id);
    if (!view(r, u).canDelete) throw fail("not_owner", "Only the person who added it or an admin may delete this picture.", 403);
    $app.delete(r);
    return { ok: true };
}
function file(e) {
    const r = one(who(e), e.request.url.query().get("id"));
    const fsys = $app.newFilesystem();
    try { fsys.serve(e.response, e.request, r.baseFilesPath() + "/" + r.getString("image"), "picture.jpg"); } finally { try { fsys.close(); } catch (err) { /* ignore */ } }
}

module.exports = { ensureSchema, list, add, remove, file };
