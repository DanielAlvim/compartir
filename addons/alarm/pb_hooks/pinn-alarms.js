// pb_hooks/pinn-alarms.js
// Add-on "alarm" (alarm clock). Not a *.pb.js -> only included via require() (alarms.pb.js). (pinn-alarm.js of the core is something else:
// the security warnings.)
// Collection "alarms": family, owner (profile), data (JSON):
//   { time "HH:MM", days [1-7, 1 = Monday], date "YYYY-MM-DD" (only without days), label, sound, on, snooze (ms, 0 = none), sent "<day> <time>" }
// The app rings by itself while it is open (js/alarm.js). This module sends the notification for devices where it is closed: every minute,
// in the time zone of the profile (pinn-time.js). Late by at most LATE_MIN minutes (server restart) – an older alarm is not sent any more.
// Only the owner sees an alarm.

const COL = "alarms";
const SOUNDS = ["soft", "bell", "loud"];
const MAX_ALARMS = 50;
const LATE_MIN = 5;
const SNOOZE_MAX = 60;

function findCol(name) { try { return $app.findCollectionByNameOrId(name); } catch (e) { return null; } }
function fail(code, text) { const e = new Error(text); e.pinnCode = code; return e; }

function ensureSchema() {
    if (findCol(COL)) return true;
    const fam = findCol("families"), profiles = findCol("profiles");
    if (!fam || !profiles) { console.log("[Alarm] Collections \"families\"/\"profiles\" missing - set up at the next start."); return false; }
    $app.save(new Collection({
        type: "base",
        name: COL,
        fields: [
            { name: "family", type: "relation", collectionId: fam.id, cascadeDelete: true, maxSelect: 1, required: true },
            { name: "owner", type: "relation", collectionId: profiles.id, cascadeDelete: true, maxSelect: 1, required: true },
            { name: "data", type: "json", maxSize: 4096 },
            { name: "created", type: "autodate", onCreate: true, onUpdate: false },
            { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
        ],
        indexes: ["CREATE INDEX `idx_alarms_owner` ON `" + COL + "` (`owner`)"],
        listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    }));
    console.log("[Alarm] Collection \"" + COL + "\" created.");
    return true;
}

function clean(d) {
    d = d && typeof d === "object" ? d : {};
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(d.time || ""))) throw fail("time", "The time is missing.");
    const days = (Array.isArray(d.days) ? d.days : []).map(Number).filter((x, i, a) => x >= 1 && x <= 7 && x === Math.floor(x) && a.indexOf(x) === i).sort();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")) ? String(d.date) : "";
    if (!days.length && !date) throw fail("date", "Choose a day or weekdays.");
    return { time: String(d.time), days: days, date: days.length ? "" : date, label: String(d.label || "").replace(/\s+/g, " ").trim().slice(0, 80),
        sound: SOUNDS.indexOf(d.sound) >= 0 ? d.sound : SOUNDS[0], on: d.on !== false, snooze: 0, sent: "" };
}
// Is the alarm due at this moment? w = wall clock { iso, wd (0 = Sunday), minutes }, now = ms.
// -> key of this ringing ("<day> <time>" or "snooze <ms>"), "" = not due. Looks back LATE_MIN minutes (never past midnight).
function dueKey(a, w, now) {
    if (a.snooze) return now >= a.snooze && now - a.snooze < LATE_MIN * 60000 ? "snooze " + a.snooze : "";
    if (!a.on) return "";
    const late = w.minutes - (Number(a.time.slice(0, 2)) * 60 + Number(a.time.slice(3, 5)));
    if (late < 0 || late >= LATE_MIN) return "";
    if (a.days.length ? a.days.indexOf(w.wd === 0 ? 7 : w.wd) < 0 : a.date !== w.iso) return "";
    return w.iso + " " + a.time;
}

function dataOf(r) { try { return JSON.parse(r.getString("data")) || {}; } catch (e) { return {}; } }
function view(r) { const d = dataOf(r); delete d.sent; return Object.assign(d, { id: r.id }); }
function own(familyId, userId, id) {
    try { return $app.findFirstRecordByFilter(COL, "id = {:id} && owner = {:u} && family = {:f}", { id: String(id), u: userId, f: familyId }); }
    catch (e) { throw fail("gone", "This alarm no longer exists."); }
}
function list(familyId, userId) {
    return $app.findRecordsByFilter(COL, "owner = {:u} && family = {:f}", "created", 0, 0, { u: userId, f: familyId }).map(view);
}
function save(familyId, userId, body) {
    const d = clean(body);
    let rec;
    if (body.id) rec = own(familyId, userId, body.id);
    else {
        if (list(familyId, userId).length >= MAX_ALARMS) throw fail("many", "Too many alarms.");
        rec = new Record(findCol(COL));
        rec.set("family", familyId);
        rec.set("owner", userId);
    }
    rec.set("data", d);
    $app.save(rec);
    return view(rec);
}
// minutes > 0: ring again later; 0: stopped – a single alarm is switched off then
function answer(familyId, userId, id, minutes) {
    const rec = own(familyId, userId, id);
    const d = dataOf(rec), m = Math.max(0, Math.min(SNOOZE_MAX, Math.round(Number(minutes) || 0)));
    d.snooze = m ? Date.now() + m * 60000 : 0;
    if (!m && !(d.days || []).length) d.on = false;
    rec.set("data", d);
    $app.save(rec);
    return view(rec);
}
function remove(familyId, userId, id) { $app.delete(own(familyId, userId, id)); }

function runCron() {
    const time = require(`${__hooks}/pinn-time.js`), clocks = {}, now = Date.now();
    $app.findRecordsByFilter(COL, "id != ''", "", 0, 0).forEach(rec => {
        const a = dataOf(rec);
        if (!a.time || (!a.on && !a.snooze)) return;
        const user = rec.getString("owner");
        const w = clocks[user] || (clocks[user] = time.wallOf(time.clockOfUser(user, rec.getString("family")), now));
        const key = dueKey(a, w, now);
        // a single alarm nobody answered: off from the next day on; a snooze nobody answered is forgotten after an hour
        const over = !a.days.length && a.on && !a.snooze && a.date < w.iso, stale = a.snooze && now - a.snooze > 3600000;
        if (over) a.on = false;
        if (stale) a.snooze = 0;
        if (key && a.sent !== key) {
            a.sent = key;
            // raw: the name was typed by a person and is never translated
            require(`${__hooks}/pinn-push.js`).notifyUser(user, { raw: true, notice: false, urgency: "high", title: "⏰ " + (a.label || a.time), text: a.time, tag: "alarm-" + rec.id, url: "/?alarm=" + rec.id });
        } else if (!over && !stale) return;
        rec.set("data", a);
        $app.save(rec);
    });
}

module.exports = { ensureSchema, clean, dueKey, list, save, answer, remove, runCron };
