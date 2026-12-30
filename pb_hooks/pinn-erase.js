// pb_hooks/pinn-erase.js
// Not a *.pb.js file -> not loaded as a hook by itself, only through require() (users.pb.js).
//
// Deleting an account means deleting its data (also a condition of Google Play). The database removes everything that is linked
// to the profile by a relation (sign-ins, notifications, calendar accounts, wins, alarms, library). This module removes the rest,
// which only knows the profile or the family member as text:
//   person(rec)      after a profile was deleted, however that happened: health record, shift plans, own chat messages with their
//                    photos, chat keys, live location with its trail, own documents, funds, lists and loans nobody else could see
//   family(fam)      deletes a family with everything in it
// What several people share (calendar, tasks, board, recipes, shared funds) stays with the family.
// Every step stands alone: a missing add-on or a failing step never stops the others.

const PAGE = 500;
const POS_FILE = "/pb_data/pinn_positions.json";   // as in the add-on "location" (pinn-location.js)
const TRACK_DIR = "/pb_data/pinn_tracks";

function step(name, fn) { try { fn(); } catch (e) { console.log("[Delete account] " + name + ": " + e.message); } }
function has(col) { try { return !!$app.findCollectionByNameOrId(col); } catch (e) { return false; } }
function find(col, filter, vals) { return has(col) ? $app.findRecordsByFilter(col, filter, "", 0, 0, vals) : []; }
function dropAll(col, filter, vals) {
    if (!has(col)) return;
    for (;;) {
        const list = $app.findRecordsByFilter(col, filter, "", PAGE, 0, vals);
        list.forEach(r => $app.delete(r));
        if (list.length < PAGE) return;
    }
}
function parse(v) {
    if (v == null || v === "") return null;
    try { return JSON.parse(toString(v)); } catch (e) { return null; }
}
// IDs in a text field: JSON list or separated by commas
function idsOf(text) {
    const list = parse(text);
    return Array.isArray(list) ? list.map(String) : String(text || "").split(",").map(x => x.trim()).filter(Boolean);
}

// ---------------------------------------------------------------------------------------------
// Live location: device entries of the family member, last position and trail
// ---------------------------------------------------------------------------------------------
function dropPositions(uids) {
    const keys = uids.map(u => String(u || "").replace(/\s+/g, "").toLowerCase().slice(0, 64)).filter(Boolean);
    if (!keys.length) return;
    let map = null;
    try { map = JSON.parse(require(`${__hooks}/calendar-sync.js`).bytesToText($os.readFile(POS_FILE))); } catch (e) { map = null; }
    if (map && typeof map === "object") {
        keys.forEach(k => { delete map[k]; });
        $os.writeFile(POS_FILE, JSON.stringify(map), 420);
    }
    keys.forEach(k => { try { $os.remove(TRACK_DIR + "/" + k.replace(/[^a-z0-9._-]/g, "_") + ".json"); } catch (e) { /* no trail */ } });
    ["pinnOwnPos", "pinnLocationPos"].forEach(k => { try { $app.store().remove(k); } catch (e) { /* not cached */ } });
}
function dropLocation(familyId, memberId) {
    find("locations", "family = {:f}", { f: familyId }).forEach(rec => {
        const cfg = parse(rec.get("data"));
        if (!cfg || !Array.isArray(cfg.devices)) return;
        const own = cfg.devices.filter(d => d && d.memberId === memberId);
        const gone = d => own.some(o => o.id === d);
        cfg.devices = cfg.devices.filter(d => own.indexOf(d) < 0);
        if (cfg.onWay) own.forEach(d => { delete cfg.onWay[d.id]; });
        if (Array.isArray(cfg.waysHome)) cfg.waysHome = cfg.waysHome.filter(w => w && w.memberId !== memberId);
        if (Array.isArray(cfg.places)) cfg.places.forEach(p => { if (p && Array.isArray(p.devices)) p.devices = p.devices.filter(d => !gone(d)); });
        rec.set("data", JSON.stringify(cfg));
        $app.save(rec);
        dropPositions(own.map(d => d.uniqueId));
    });
}

// ---------------------------------------------------------------------------------------------
// Chat
// ---------------------------------------------------------------------------------------------
function dropChat(familyId, id) {
    // conversations between two people go completely, in the others the own messages keep an empty place (as "delete for everybody" does)
    dropAll("chat_files", "sender = {:p} || room ~ {:r}", { p: id, r: id });
    dropAll("chat_messages", "room ~ {:r}", { r: id });
    find("chat_messages", "sender = {:p} && deleted = false", { p: id }).forEach(r => {
        r.set("data", ""); r.set("deleted", true); r.set("changed", Date.now());
        $app.save(r);
    });
    dropAll("chat_keys", "profile = {:p}", { p: id });
    dropAll("chat_marks", "profile = {:p}", { p: id });
    find("chat_groups", "family = {:f} && members ~ {:p}", { f: familyId, p: id }).forEach(g => {
        const raw = g.getString("members");
        const left = idsOf(raw).filter(x => x !== id);
        if (left.length) {
            g.set("members", raw.trim().charAt(0) === "[" ? JSON.stringify(left) : left.join(","));
            if (g.getString("creator") === id) g.set("creator", left[0]);
            $app.save(g);
            return;
        }
        const room = { f: familyId, r: "gr:" + g.id };
        ["chat_files", "chat_messages", "chat_pictures"].forEach(c => dropAll(c, "family = {:f} && room = {:r}", room));
        $app.delete(g);
    });
}

// ---------------------------------------------------------------------------------------------
// Funds and documents
// ---------------------------------------------------------------------------------------------
function dropFunds(familyId, id) {
    find("funds", "family = {:f}", { f: familyId }).forEach(k => {
        const kind = k.getString("kind");
        if (kind === "family" || kind === "household") return;
        const before = idsOf(k.getString("members"));
        const left = before.filter(x => x !== id);
        const mine = k.getString("owner") === id;
        if (!mine && left.length === before.length) return;
        if (mine && !left.length && !k.getBool("all_members")) {
            ["expenses", "finance_documents", "documents", "contracts"].forEach(c => step(c, () => dropAll(c, "fund = {:k}", { k: k.id })));
            $app.delete(k);
            return;
        }
        k.set("members", left);
        if (mine && left.length) k.set("owner", left[0]);   // a shared fund goes on with the next person
        $app.save(k);
    });
}
function dropDocuments(id) {
    find("documents", "visible ~ {:p}", { p: id }).forEach(d => {
        const left = idsOf(d.getString("visible")).filter(x => x !== id);
        if (!left.length) { $app.delete(d); return; }
        d.set("visible", left.join(","));
        $app.save(d);
    });
}

function person(rec) {
    const id = rec.id, familyId = rec.getString("family"), memberId = rec.getString("member");
    const areas = require(`${__hooks}/pinn-areas.js`);
    const keep = (area, key, mine) => step(area, () => areas.updateArea(familyId, area, (data) => {
        if (!Array.isArray(data[key]) || !data[key].some(mine)) return false;
        data[key] = data[key].filter(x => !mine(x));
        return true;
    }));
    step("Shift plans", () => dropAll("shift_plans", "owner = {:p}", { p: id }));
    step("Error log", () => dropAll("error_log", "profile = {:p}", { p: id }));
    step("Chat", () => dropChat(familyId, id));
    step("Funds", () => dropFunds(familyId, id));
    step("Documents", () => dropDocuments(id));
    let familyThere = false;
    try { familyThere = !!$app.findRecordById("families", familyId); } catch (e) { familyThere = false; }
    if (!familyThere) return;
    keep("lists", "familyLists", l => l && l.privateTo === id);
    keep("loans", "loans", l => l && l.priv && l.by === id);
    // the person in the family, unless another profile belongs to the same person
    if (!memberId || require(`${__hooks}/pinn-users.js`).profileLinkedTo(familyId, memberId, id)) return;
    step("Health", () => dropAll("health", "family = {:f} && member = {:m}", { f: familyId, m: memberId }));
    step("Habits", () => dropAll("habits", "family = {:f} && member = {:m}", { f: familyId, m: memberId }));   // the stars go with them
    step("Location", () => dropLocation(familyId, memberId));
}

// Throws when the family cannot be deleted; the rest is cleaned up afterwards
function family(fam) {
    const id = fam.id;
    let uids = [];
    step("Location", () => find("locations", "family = {:f}", { f: id }).forEach(r => {
        uids = uids.concat(((parse(r.get("data")) || {}).devices || []).map(d => d && d.uniqueId));
    }));
    $app.delete(fam); // profiles, areas and credentials are linked to it and go with it
    step("Location", () => dropPositions(uids));
    // some collections (chat, location, calendars …) only know the family as text
    step("Collections", () => $app.findAllCollections("base").forEach(c => {
        const field = c.fields.getByName("family");
        if (field && field.type() === "text") step(c.name, () => dropAll(c.name, "family = {:f}", { f: id }));
    }));
    step("Calendar file", () => require(`${__hooks}/calendar-sync.js`).removeCalendarFile(id));
    step("Calendar", () => $app.store().remove("pinnAppleSync:" + id));
}

module.exports = { person, family };
