// pb_hooks/wins.pb.js
// Add-on "wins" (Little Wins). The logic lives in pinn-wins.js. Signed-in profiles of a family, no guests; everybody only reaches
// the own wins:
//   GET  /api/pinn/wins/list            { wins: [{ id, text, date, category }] }, newest first
//   POST /api/pinn/wins/save            { id (empty = new), text, date, category } -> { win }
//   POST /api/pinn/wins/delete          { id }
// The collection is set up while the add-on is switched off as well, so the data stays reachable.

onBootstrap((e) => {
    e.next();
    try { require(`${__hooks}/pinn-schema.js`).ensureCurrent(); } catch (err) { console.log("[Wins] App schema check failed: " + err.message); }
    try { require(`${__hooks}/pinn-wins.js`).ensureSchema(); } catch (err) { console.log("[Wins] Set-up failed: " + err.message); }
});

routerAdd("GET", "/api/pinn/wins/list", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    const users = require(`${__hooks}/pinn-users.js`);
    const familyId = users.familyOf(e);
    if (!familyId || users.isGuest(e) || !require(`${__hooks}/pinn-addons.js`).isOn("wins")) return e.json(403, { error: "Not allowed.", code: "not_allowed" });
    return e.json(200, { wins: require(`${__hooks}/pinn-wins.js`).list(familyId, e.auth.id) });
}, $apis.requireAuth("profiles"));

routerAdd("POST", "/api/pinn/wins/{action}", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    const users = require(`${__hooks}/pinn-users.js`);
    const familyId = users.familyOf(e);
    if (!familyId || users.isGuest(e) || !require(`${__hooks}/pinn-addons.js`).isOn("wins")) return e.json(403, { error: "Not allowed.", code: "not_allowed" });
    const W = require(`${__hooks}/pinn-wins.js`);
    const body = e.requestInfo().body || {};
    try {
        const action = String(e.request.pathValue("action") || "");
        if (action === "save") return e.json(200, { win: W.save(familyId, e.auth.id, body) });
        if (action === "delete") { W.remove(familyId, e.auth.id, body.id); return e.json(200, { ok: true }); }
        return e.json(404, { error: "Unknown action.", code: "unknown" });
    } catch (err) {
        return e.json(400, { error: err.message, code: err.pinnCode || "error" });
    }
}, $apis.requireAuth("profiles"));
