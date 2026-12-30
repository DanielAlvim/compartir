// pb_hooks/pinn-habits.js
// Add-on "habits" (Compartir 2.3): daily habits with one star per habit and day. Not a *.pb.js -> only included via require().
// Collections (API locked for everyone, only the routes in habits.pb.js):
//   habits       family, member (member ID: children without a profile have habits too), name, days ("135" = Mon, Wed, Fri), position,
//                ended (day it was put aside, "" = active)
//   habit_stars  family, habit, day (YYYY-MM-DD); the unique index allows one star per habit and day
// Who sees them: the person themself; for a child also the adults of the family. Same rule as the health page (add-on "health",
// pinn-health.js) - written here again because that add-on may be missing. The export asks visibleHabits() (pinn-export.js).
// Stars go together with the habit, both with the family (cascadeDelete) and with the person (pinn-erase.js).

const HABITS = "habits", STARS = "habit_stars";
const NAME_MAX = 60, MAX_HABITS = 50, DAYS_BACK = 8;
const ID_RE = /^[a-z0-9]{15}$/;

function findCol(name) { try { return $app.findCollectionByNameOrId(name); } catch (e) { return null; } }
function fail(code, text) { const e = new Error(text); e.pinnCode = code; return e; }

function ensureSchema() {
    if (findCol(HABITS) && findCol(STARS)) return true;
    const fam = findCol("families");
    if (!fam) { console.log("[Habits] Collection \"families\" missing - set up at the next start."); return false; }
    const rel = (name, col) => ({ name: name, type: "relation", collectionId: col.id, cascadeDelete: true, maxSelect: 1, minSelect: 0, required: true });
    const created = { name: "created", type: "autodate", onCreate: true, onUpdate: false };
    const create = (name, fields, index) => {
        if (findCol(name)) return;
        $app.save(new Collection({ type: "base", name: name, fields: fields, indexes: [index], listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null }));
        console.log("[Habits] Collection \"" + name + "\" created.");
    };
    create(HABITS, [
        rel("family", fam),
        { name: "member", type: "text", max: 40, required: true },
        { name: "name", type: "text", max: NAME_MAX, required: true },
        { name: "days", type: "text", pattern: "^[1-7]{1,7}$", required: true },
        { name: "position", type: "number", onlyInt: true, min: 0 },
        { name: "ended", type: "text", max: 10 },
        created, { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ], "CREATE INDEX `idx_habits_member` ON `" + HABITS + "` (`family`, `member`)");
    create(STARS, [
        rel("family", fam), rel("habit", findCol(HABITS)),
        { name: "day", type: "text", max: 10, pattern: "^\\d{4}-\\d{2}-\\d{2}$", required: true },
        created,
    ], "CREATE UNIQUE INDEX `idx_habit_stars_day` ON `" + STARS + "` (`habit`, `day`)");
    return true;
}

// ---------------------------------------------------------------------------------------------
// Who may see whose habits
// ---------------------------------------------------------------------------------------------
function ageOf(birth, now) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(birth || ""));
    if (!m) return null;
    const month = now.getMonth() + 1 - Number(m[2]);
    return now.getFullYear() - Number(m[1]) - (month < 0 || (month === 0 && now.getDate() < Number(m[3])) ? 1 : 0);
}
function isChild(member, passes) {
    if (member.childLock || (member.kid && member.kid.enabled)) return true;
    const now = new Date(), own = ageOf(member.birthday, now), age = own !== null ? own : ageOf((passes[member.id] || {}).birth, now);
    return age !== null && age < 18;
}
// -> [{ member, child }], the own person first
function people(familyId, profile) {
    const lib = require(`${__hooks}/pinn-users.js`), data = lib.loadFamilyDataFor(familyId) || {};
    const members = (Array.isArray(data.members) ? data.members : []).filter(m => m && m.id), passes = data.emergencyPasses || {};
    const me = profile.getString("member"), own = members.find(m => m.id === me);
    const adult = own ? !isChild(own, passes) : profile.getString("role") === "admin";
    return members.map(m => ({ member: m.id, child: isChild(m, passes) })).filter(m => m.member === me || (adult && m.child))
        .sort((a, b) => (b.member === me) - (a.member === me));
}
function visibleHabits(familyId, profile) {
    const out = {};
    if (!findCol(HABITS)) return out;
    const seen = people(familyId, profile).map(p => p.member);
    $app.findRecordsByFilter(HABITS, "family = {:f}", "", 0, 0, { f: familyId }).forEach(r => { if (seen.indexOf(r.getString("member")) >= 0) out[r.id] = true; });
    return out;
}

// ---------------------------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------------------------
function isDate(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ""));
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
function addDays(iso, n) { return new Date(Date.parse(iso + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10); }
function clean(body) {
    const name = String((body && body.name) || "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
    if (!name) throw fail("name", "Please give the habit a name.");
    const days = "1234567".split("").filter(d => String((body && body.days) || "").indexOf(d) >= 0).join("");
    if (!days) throw fail("days", "Please choose at least one day.");
    return { name: name, days: days };
}
// today = day in UTC. Tomorrow is allowed because of the time zones, the past as far as the week on display reaches
function cleanDay(day, today) {
    if (!isDate(day) || day > addDays(today, 1) || day < addDays(today, -DAYS_BACK)) throw fail("date", "This day is not possible.");
    return day;
}

// ---------------------------------------------------------------------------------------------
// Read / write
// ---------------------------------------------------------------------------------------------
function view(r) {
    return { id: r.id, name: r.getString("name"), days: r.getString("days"), position: r.getInt("position"), ended: r.getString("ended"), since: r.getString("created").slice(0, 10) };
}
// week = its first day -> { me, week, people: [{ member, child, habits: [...], stars: { <habit>: [days] } }] }
function list(familyId, profile, week) {
    if (!isDate(week)) throw fail("date", "This day is not possible.");
    const seen = people(familyId, profile), byHabit = {};
    const habits = $app.findRecordsByFilter(HABITS, "family = {:f}", "position,created", 0, 0, { f: familyId });
    seen.forEach(p => { p.habits = habits.filter(h => h.getString("member") === p.member).map(view); p.stars = {}; p.habits.forEach(h => { byHabit[h.id] = p.stars[h.id] = []; }); });
    $app.findRecordsByFilter(STARS, "family = {:f} && day >= {:a} && day <= {:b}", "day", 0, 0, { f: familyId, a: week, b: addDays(week, 6) })
        .forEach(s => { const l = byHabit[s.getString("habit")]; if (l) l.push(s.getString("day")); });
    return { me: profile.getString("member"), week: week, people: seen };
}
function own(familyId, profile, id) {
    let rec = null;
    try { rec = $app.findFirstRecordByFilter(HABITS, "id = {:id} && family = {:f}", { id: String(id || ""), f: familyId }); } catch (e) { rec = null; }
    if (!rec || !people(familyId, profile).some(p => p.member === rec.getString("member"))) throw fail("gone", "This habit no longer exists.");
    return rec;
}
// body: { id, new, member, name, days } - the app chooses the ID of a new habit, so sending it again after a lost answer saves it once
function save(familyId, profile, body) {
    const v = clean(body), id = String(body.id || "");
    if (!ID_RE.test(id)) throw fail("id", "The ID of the habit is missing.");
    let rec = null;
    try { rec = own(familyId, profile, id); } catch (e) { if (!body.new) throw e; }
    if (!rec) {
        const member = String(body.member || "");
        if (!people(familyId, profile).some(p => p.member === member)) throw fail("person", "Unknown person.");
        const all = $app.findRecordsByFilter(HABITS, "family = {:f} && member = {:m}", "", 0, 0, { f: familyId, m: member });
        if (all.length >= MAX_HABITS) throw fail("many", "There are too many habits.");
        rec = new Record(findCol(HABITS));
        rec.set("id", id);
        rec.set("family", familyId);
        rec.set("member", member);
        rec.set("position", all.reduce((n, r) => Math.max(n, r.getInt("position") + 1), 0));
    }
    rec.set("name", v.name);
    rec.set("days", v.days);
    $app.save(rec);
    return view(rec);
}
// body: { id, day } - put aside from this day on, day "" = follow it again
function end(familyId, profile, body) {
    const rec = own(familyId, profile, body.id);
    rec.set("ended", body.day ? cleanDay(String(body.day), new Date().toISOString().slice(0, 10)) : "");
    $app.save(rec);
    return view(rec);
}
function remove(familyId, profile, id) {
    let rec = null;
    try { rec = own(familyId, profile, id); } catch (e) { return; }   // already gone: that is what was asked for
    $app.delete(rec);
}
// body: { habit, day, on }
function star(familyId, profile, body) {
    const rec = own(familyId, profile, body.habit), day = cleanDay(String(body.day || ""), new Date().toISOString().slice(0, 10));
    const find = () => { try { return $app.findFirstRecordByFilter(STARS, "habit = {:h} && day = {:d}", { h: rec.id, d: day }); } catch (e) { return null; } };
    const there = find();
    if (body.on !== true) { if (there) $app.delete(there); return; }
    if (there) return;
    const s = new Record(findCol(STARS));
    s.set("family", familyId);
    s.set("habit", rec.id);
    s.set("day", day);
    try { $app.save(s); } catch (e) { if (!find()) throw e; }   // two devices at the same moment: the star is there, that is enough
}

module.exports = { ensureSchema, clean, cleanDay, isChild, people, visibleHabits, list, save, end, remove, star };
