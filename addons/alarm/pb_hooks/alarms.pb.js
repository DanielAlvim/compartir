// pb_hooks/alarms.pb.js
// Add-on "alarm" (alarm clock). The logic lives in pinn-alarms.js. Signed-in profiles of a family, no guests; everybody only reaches the
// own alarms:
//   GET  /api/pinn/alarm/list            { alarms: [{ id, time, days, date, label, sound, on, snooze }] }
//   POST /api/pinn/alarm/save            { id (empty = new), time, days, date, label, sound, on } -> { alarm }
//   POST /api/pinn/alarm/answer          { id, minutes } (0 = stopped, otherwise ring again in so many minutes) -> { alarm }
//   POST /api/pinn/alarm/delete          { id }
// Schedule: every minute, quiet while the add-on is switched off.

onBootstrap((e) => {
    e.next();
    try { require(`${__hooks}/pinn-schema.js`).ensureCurrent(); } catch (err) { console.log("[Alarm] App schema check failed: " + err.message); }
    try { require(`${__hooks}/pinn-alarms.js`).ensureSchema(); } catch (err) { console.log("[Alarm] Set-up failed: " + err.message); }
});

cronAdd("pinnAlarms", "* * * * *", () => {
    try {
        if (!require(`${__hooks}/pinn-addons.js`).isOn("alarm")) return;
        require(`${__hooks}/pinn-alarms.js`).runCron();
    } catch (err) { console.log("[Alarm] Schedule error: " + err.message); }
});

routerAdd("GET", "/api/pinn/alarm/list", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    const users = require(`${__hooks}/pinn-users.js`);
    const familyId = users.familyOf(e);
    if (!familyId || users.isGuest(e) || !require(`${__hooks}/pinn-addons.js`).isOn("alarm")) return e.json(403, { error: "Not allowed.", code: "not_allowed" });
    return e.json(200, { alarms: require(`${__hooks}/pinn-alarms.js`).list(familyId, e.auth.id) });
}, $apis.requireAuth("profiles"));

routerAdd("POST", "/api/pinn/alarm/{action}", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    const users = require(`${__hooks}/pinn-users.js`);
    const familyId = users.familyOf(e);
    if (!familyId || users.isGuest(e) || !require(`${__hooks}/pinn-addons.js`).isOn("alarm")) return e.json(403, { error: "Not allowed.", code: "not_allowed" });
    const A = require(`${__hooks}/pinn-alarms.js`);
    const body = e.requestInfo().body || {};
    try {
        const action = String(e.request.pathValue("action") || "");
        if (action === "save") return e.json(200, { alarm: A.save(familyId, e.auth.id, body) });
        if (action === "answer") return e.json(200, { alarm: A.answer(familyId, e.auth.id, body.id, body.minutes) });
        if (action === "delete") { A.remove(familyId, e.auth.id, body.id); return e.json(200, { ok: true }); }
        return e.json(404, { error: "Unknown action.", code: "unknown" });
    } catch (err) {
        return e.json(400, { error: err.message, code: err.pinnCode || "error" });
    }
}, $apis.requireAuth("profiles"));
