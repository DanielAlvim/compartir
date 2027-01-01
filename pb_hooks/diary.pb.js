// pb_hooks/diary.pb.js
// Emotional diary of a family (since 2.6.0), see pinn-diary.js. Signed-in profiles of a family, no guests:
//   GET  /api/pinn/diary/list            { space, entries: [{ id, author, name, member, mine, day, at, emotion, mood, text, photos: [name] }] }
//   POST /api/pinn/diary/save            multipart: id | client, family, day, emotion, mood, text, keep, photos -> { entry }
//   POST /api/pinn/diary/delete          { id }   only the author
//   GET  /api/pinn/diary/photo?id&name   the picture, only for the family of the entry

onBootstrap((e) => {
    e.next();
    try { require(`${__hooks}/pinn-schema.js`).ensureCurrent(); } catch (err) { console.log("[Diary] App schema check failed: " + err.message); }
    try { require(`${__hooks}/pinn-diary.js`).ensureSchema(); } catch (err) { console.log("[Diary] Set-up failed: " + err.message); }
});

routerAdd("GET", "/api/pinn/diary/list", (e) => {
    e.response.header().set("Cache-Control", "no-store");
    try { return e.json(200, require(`${__hooks}/pinn-diary.js`).list(e)); } catch (err) { return e.json(err.pinnStatus || 400, { error: err.pinnCode ? err.message : "Error.", code: err.pinnCode || "error" }); }
}, $apis.requireAuth("profiles"));

routerAdd("POST", "/api/pinn/diary/save", (e) => {
    try { return e.json(200, require(`${__hooks}/pinn-diary.js`).save(e)); } catch (err) { return e.json(err.pinnStatus || 400, { error: err.pinnCode ? err.message : "Error.", code: err.pinnCode || "error" }); }
}, $apis.bodyLimit(50 * 1024 * 1024), $apis.requireAuth("profiles"));

routerAdd("POST", "/api/pinn/diary/delete", (e) => {
    try { return e.json(200, require(`${__hooks}/pinn-diary.js`).remove(e)); } catch (err) { return e.json(err.pinnStatus || 400, { error: err.pinnCode ? err.message : "Error.", code: err.pinnCode || "error" }); }
}, $apis.requireAuth("profiles"));

routerAdd("GET", "/api/pinn/diary/photo", (e) => {
    e.response.header().set("Cache-Control", "private, no-store");
    try { return require(`${__hooks}/pinn-diary.js`).photo(e); } catch (err) { return e.json(err.pinnStatus || 404, { error: "Not found.", code: "gone" }); }
}, $apis.requireAuth("profiles"));
