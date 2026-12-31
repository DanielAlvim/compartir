// pb_hooks/pinn-library.js
// Add-on "library" (books, prompts, videos, trainings). Not a *.pb.js -> only included via require() (library.pb.js).
// Collection "library_items": family, owner (profile), kind ("book" | "prompt" | "video" | "training"), private (only for the owner), data (JSON):
//   all       title, category (prompt, video), notes (video, training)
//   book      author, notes
//   prompt    text
//   video     url (as pasted), site ("tiktok" | "instagram" | "facebook"), embed (address of the official player, built here – never taken from the app)
//   training  status ("doing" | "interest" | "done"), url, entity, start, end, progress (0-100)
// Everyone of the family sees what is not private; only the owner changes or deletes an entry. The collection API is locked.

const COL = "library_items";
const KINDS = ["book", "prompt", "video", "training"];
const STATUS = ["doing", "interest", "done"];
const DATA_MAX = 64 * 1024;
const MAX_ITEMS = 2000;
const VIDEO_HOST = /^((www|m|web|vm|vt)\.)?(tiktok\.com|instagram\.com|facebook\.com)$|^fb\.watch$/;

function findCol(name) { try { return $app.findCollectionByNameOrId(name); } catch (e) { return null; } }
function fail(code, text) { const e = new Error(text); e.pinnCode = code; return e; }

function ensureSchema() {
    if (findCol(COL)) return true;
    const fam = findCol("families"), profiles = findCol("profiles");
    if (!fam || !profiles) { console.log("[Library] Collections \"families\"/\"profiles\" missing - set up at the next start."); return false; }
    $app.save(new Collection({
        type: "base",
        name: COL,
        fields: [
            { name: "family", type: "relation", collectionId: fam.id, cascadeDelete: true, maxSelect: 1, required: true },
            { name: "owner", type: "relation", collectionId: profiles.id, cascadeDelete: true, maxSelect: 1, required: true },
            { name: "kind", type: "text", max: 20, required: true },
            { name: "private", type: "bool" },
            { name: "data", type: "json", maxSize: DATA_MAX },
            { name: "created", type: "autodate", onCreate: true, onUpdate: false },
            { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: ["CREATE INDEX `idx_library_family` ON `" + COL + "` (`family`, `kind`)"],
        listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    }));
    console.log("[Library] Collection \"" + COL + "\" created.");
    return true;
}

// ---------------------------------------------------------------------------------------------
// Videos: a pasted link -> { site, embed }; embed "" = a short link that has to be followed first; null = not a video of these sites
// ---------------------------------------------------------------------------------------------
function videoOf(url) {
    const m = /^https:\/\/([a-z0-9.-]+)(\/[^\s"'<>]*)$/i.exec(String(url || ""));
    if (!m || !VIDEO_HOST.test(m[1].toLowerCase())) return null;
    const host = m[1].toLowerCase(), path = m[2];
    let x;
    if (/tiktok\.com$/.test(host)) {
        x = /\/(?:video|v|embed\/v2|player\/v1)\/(\d{8,25})/.exec(path);
        return { site: "tiktok", embed: x ? "https://www.tiktok.com/player/v1/" + x[1] : "" };
    }
    if (/instagram\.com$/.test(host)) {
        x = /^\/(?:[A-Za-z0-9._]+\/)?(p|reels?|tv)\/([A-Za-z0-9_-]{5,40})/.exec(path);
        return { site: "instagram", embed: x ? "https://www.instagram.com/" + (x[1] === "reels" ? "reel" : x[1]) + "/" + x[2] + "/embed/" : "" };
    }
    // Facebook takes the address of the video as a parameter; short links (fb.watch, /share/) have to be followed first
    const video = /^\/(?:reel\/\d+|watch\/?\?(?:.*&)?v=\d+|video\.php\?(?:.*&)?v=\d+|[^\/?]+\/videos\/(?:[^\/?]+\/)?\d+)/.test(path) && host !== "fb.watch";
    return { site: "facebook", embed: video ? "https://www.facebook.com/plugins/video.php?show_text=false&href=" + encodeURIComponent("https://www.facebook.com" + path) : "" };
}
function resolveVideo(url) {
    const v = videoOf(url);
    if (!v) throw fail("video", "Only links of TikTok, Instagram and Facebook.");
    if (v.embed) return v;
    let final = "";
    try { final = String(require(`${__hooks}/pinn-safefetch.js`).fetch(url, { timeout: 10, headers: { "User-Agent": "Mozilla/5.0" } }).url || ""); }
    catch (e) { console.log("[Library] Short link not followed: " + e.message); }
    // a sign-in page keeps the real address in "next"
    const next = /[?&]next=([^&]+)/.exec(final);
    if (next) { try { final = decodeURIComponent(next[1]); } catch (e) { /* keep it */ } }
    const w = videoOf(final);
    return w && w.site === v.site && w.embed ? w : v;   // without a player the app shows a card with "Open"
}

// ---------------------------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------------------------
function str(v, max) { return String(v == null ? "" : v).trim().slice(0, max); }
function date(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? String(v) : ""; }
function link(v) {
    const s = str(v, 2000);
    if (s && !/^https?:\/\/[^\s"'<>]+$/i.test(s)) throw fail("url", "This link is not valid.");
    return s;
}
// Checks what the app sent -> data without "site" and "embed" of a video (they need the network)
function clean(kind, d) {
    d = d && typeof d === "object" ? d : {};
    if (KINDS.indexOf(kind) < 0) throw fail("kind", "Unknown kind.");
    const out = { title: str(d.title, 160) };
    if (kind === "book") {
        out.author = str(d.author, 120);
        out.notes = str(d.notes, 2000);
    } else if (kind === "prompt") {
        out.text = str(d.text, 20000);
        out.category = str(d.category, 40);
        if (!out.text) throw fail("text", "The prompt is empty.");
    } else if (kind === "video") {
        out.url = link(d.url);
        out.category = str(d.category, 40);
        out.notes = str(d.notes, 2000);
        if (!videoOf(out.url)) throw fail("video", "Only links of TikTok, Instagram and Facebook.");
    } else {
        out.status = STATUS.indexOf(d.status) >= 0 ? d.status : "interest";
        out.url = link(d.url);
        out.entity = str(d.entity, 120);
        out.start = date(d.start);
        out.end = date(d.end);
        out.progress = out.status === "done" ? 100 : Math.max(0, Math.min(100, Math.round(Number(d.progress) || 0)));
        out.notes = str(d.notes, 2000);
        if (out.start && out.end && out.end < out.start) throw fail("dates", "The end is before the start.");
    }
    if (kind !== "video" && !out.title) throw fail("title", "The title is missing.");
    return out;
}
function dataOf(r) { try { return JSON.parse(r.getString("data")) || {}; } catch (e) { return {}; } }
function view(r, userId, names) {
    const owner = r.getString("owner");
    return Object.assign({}, dataOf(r), { id: r.id, kind: r.getString("kind"), private: r.getBool("private"), mine: owner === userId,
        by: owner === userId ? "" : (names[owner] || ""), created: r.getString("created") });
}
function list(familyId, userId) {
    const names = {};
    $app.findRecordsByFilter("profiles", "family = {:f}", "", 0, 0, { f: familyId }).forEach(p => { names[p.id] = p.getString("username"); });
    return $app.findRecordsByFilter(COL, "family = {:f} && (private = false || owner = {:u})", "-created", MAX_ITEMS, 0, { f: familyId, u: userId }).map(r => view(r, userId, names));
}
function own(familyId, userId, id) {
    try { return $app.findFirstRecordByFilter(COL, "id = {:id} && owner = {:u} && family = {:f}", { id: String(id), u: userId, f: familyId }); }
    catch (e) { throw fail("gone", "This entry no longer exists or belongs to somebody else."); }
}
function save(familyId, userId, body) {
    let rec = null;
    if (body.id) rec = own(familyId, userId, body.id);
    const kind = rec ? rec.getString("kind") : String(body.kind || "");
    const data = clean(kind, body.data);
    if (kind === "video") {
        const before = rec ? dataOf(rec) : {};
        Object.assign(data, before.url === data.url && before.embed ? { site: before.site, embed: before.embed } : resolveVideo(data.url));
    }
    if (!rec) {
        rec = new Record(findCol(COL));
        rec.set("family", familyId);
        rec.set("owner", userId);
        rec.set("kind", kind);
    }
    rec.set("private", body.private === true);
    rec.set("data", data);
    $app.save(rec);
    return view(rec, userId, {});
}
function remove(familyId, userId, id) { $app.delete(own(familyId, userId, id)); }

module.exports = { ensureSchema, videoOf, clean, list, save, remove };
