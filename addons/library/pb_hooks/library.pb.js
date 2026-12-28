// pb_hooks/library.pb.js
// Add-on "library" (prompts, videos, trainings). The logic lives in pinn-library.js. Signed-in profiles of a family, no guests; everybody
// sees the shared entries and the own private ones, only the owner changes an entry:
//   GET  /api/pinn/library/list            { items: [{ id, kind, private, mine, by, title, … }] }, newest first
//   POST /api/pinn/library/save            { id (empty = new), kind, private, data } -> { item }
//   POST /api/pinn/library/delete          { id }
// The collection is set up while the add-on is switched off as well, so the data stays reachable.

onBootstrap((e) => {
    e.next();
    try { require(`${__hooks}/pinn-schema.js`).ensureCurrent(); } catch (err) { console.log("[Library] App schema check failed: " + err.message); }
    try { require(`${__hooks}/pinn-library.js`).ensureSchema(); } catch (err) { console.log("[Library] Set-up failed: " + err.message); }
});

routerAdd("GET", "/api/pinn/library/list", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    const users = require(`${__hooks}/pinn-users.js`);
    const familyId = users.familyOf(e);
    if (!familyId || users.isGuest(e) || !require(`${__hooks}/pinn-addons.js`).isOn("library")) return e.json(403, { error: "Not allowed.", code: "not_allowed" });
    return e.json(200, { items: require(`${__hooks}/pinn-library.js`).list(familyId, e.auth.id) });
}, $apis.requireAuth("profiles"));

routerAdd("POST", "/api/pinn/library/{action}", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    const users = require(`${__hooks}/pinn-users.js`);
    const familyId = users.familyOf(e);
    if (!familyId || users.isGuest(e) || !require(`${__hooks}/pinn-addons.js`).isOn("library")) return e.json(403, { error: "Not allowed.", code: "not_allowed" });
    const L = require(`${__hooks}/pinn-library.js`);
    const body = e.requestInfo().body || {};
    try {
        const action = String(e.request.pathValue("action") || "");
        if (action === "save") return e.json(200, { item: L.save(familyId, e.auth.id, body) });
        if (action === "delete") { L.remove(familyId, e.auth.id, body.id); return e.json(200, { ok: true }); }
        return e.json(404, { error: "Unknown action.", code: "unknown" });
    } catch (err) {
        return e.json(400, { error: err.message, code: err.pinnCode || "error" });
    }
}, $apis.requireAuth("profiles"));
