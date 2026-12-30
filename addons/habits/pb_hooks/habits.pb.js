// pb_hooks/habits.pb.js
// Add-on "habits". The logic lives in pinn-habits.js. Signed-in profiles of a family, no guests; everybody reaches the own habits,
// adults also those of the children:
//   GET  /api/pinn/habits/list?week=YYYY-MM-DD   { me, week, people: [{ member, child, habits, stars }] }
//   POST /api/pinn/habits/save     { id, new, member, name, days } -> { habit }
//   POST /api/pinn/habits/star     { habit, day, on }
//   POST /api/pinn/habits/end      { id, day } (day "" = follow it again) -> { habit }
//   POST /api/pinn/habits/delete   { id }
// The collections are set up while the add-on is switched off as well, so the data stays reachable.

onBootstrap((e) => {
    e.next();
    try { require(`${__hooks}/pinn-schema.js`).ensureCurrent(); } catch (err) { console.log("[Habits] App schema check failed: " + err.message); }
    try { require(`${__hooks}/pinn-habits.js`).ensureSchema(); } catch (err) { console.log("[Habits] Set-up failed: " + err.message); }
});

routerAdd("GET", "/api/pinn/habits/list", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    const users = require(`${__hooks}/pinn-users.js`), familyId = users.familyOf(e);
    if (!familyId || users.isGuest(e) || !require(`${__hooks}/pinn-addons.js`).isOn("habits")) return e.json(403, { error: "Not allowed.", code: "not_allowed" });
    try { return e.json(200, require(`${__hooks}/pinn-habits.js`).list(familyId, e.auth, String(e.request.url.query().get("week") || ""))); }
    catch (err) { return e.json(400, { error: err.message, code: err.pinnCode || "error" }); }
}, $apis.requireAuth("profiles"));

routerAdd("POST", "/api/pinn/habits/{action}", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    const users = require(`${__hooks}/pinn-users.js`), familyId = users.familyOf(e);
    if (!familyId || users.isGuest(e) || !require(`${__hooks}/pinn-addons.js`).isOn("habits")) return e.json(403, { error: "Not allowed.", code: "not_allowed" });
    const H = require(`${__hooks}/pinn-habits.js`), body = e.requestInfo().body || {};
    try {
        const action = String(e.request.pathValue("action") || "");
        if (action === "save") return e.json(200, { habit: H.save(familyId, e.auth, body) });
        if (action === "end") return e.json(200, { habit: H.end(familyId, e.auth, body) });
        if (action === "star") { H.star(familyId, e.auth, body); return e.json(200, { ok: true }); }
        if (action === "delete") { H.remove(familyId, e.auth, body.id); return e.json(200, { ok: true }); }
        return e.json(404, { error: "Unknown action.", code: "unknown" });
    } catch (err) {
        return e.json(400, { error: err.message, code: err.pinnCode || "error" });
    }
}, $apis.requireAuth("profiles"));
