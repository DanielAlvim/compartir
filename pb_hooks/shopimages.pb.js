// pb_hooks/shopimages.pb.js
// Pictures of the shopping lists (since 2.6.0), see pinn-shopimages.js. Signed-in profiles of a family, no guests:
//   GET  /api/pinn/shopping/images           { images: [{ id, list, at, canDelete }] }, newest first
//   POST /api/pinn/shopping/images           multipart: list, client, image -> { image }
//   POST /api/pinn/shopping/images/delete    { id }   the person who added it or an admin
//   GET  /api/pinn/shopping/images/file?id   the picture, only for its family

onBootstrap((e) => {
    e.next();
    try { require(`${__hooks}/pinn-schema.js`).ensureCurrent(); } catch (err) { console.log("[Shopping pictures] App schema check failed: " + err.message); }
    try { require(`${__hooks}/pinn-shopimages.js`).ensureSchema(); } catch (err) { console.log("[Shopping pictures] Set-up failed: " + err.message); }
});

routerAdd("GET", "/api/pinn/shopping/images", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    try { return e.json(200, require(`${__hooks}/pinn-shopimages.js`).list(e)); } catch (err) { return e.json(err.pinnStatus || 400, { error: err.pinnCode ? err.message : "Error.", code: err.pinnCode || "error" }); }
}, $apis.requireAuth("profiles"));

routerAdd("POST", "/api/pinn/shopping/images", (e) => {
    try { return e.json(200, require(`${__hooks}/pinn-shopimages.js`).add(e)); } catch (err) { return e.json(err.pinnStatus || 400, { error: err.pinnCode ? err.message : "Error.", code: err.pinnCode || "error" }); }
}, $apis.bodyLimit(9 * 1024 * 1024), $apis.requireAuth("profiles"));

routerAdd("POST", "/api/pinn/shopping/images/delete", (e) => {
    try { return e.json(200, require(`${__hooks}/pinn-shopimages.js`).remove(e)); } catch (err) { return e.json(err.pinnStatus || 400, { error: err.pinnCode ? err.message : "Error.", code: err.pinnCode || "error" }); }
}, $apis.requireAuth("profiles"));

routerAdd("GET", "/api/pinn/shopping/images/file", (e) => {
    e.response.header().set("Cache-Control", "private, no-store");
    try { return require(`${__hooks}/pinn-shopimages.js`).file(e); } catch (err) { return e.json(err.pinnStatus || 404, { error: "Not found.", code: "gone" }); }
}, $apis.requireAuth("profiles"));
