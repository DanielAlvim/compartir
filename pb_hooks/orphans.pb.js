// pb_hooks/orphans.pb.js
// Compartir: removes uploaded files of deleted records that came back after a crash (pinn-orphans.js).
// Once a day and soon after every start - a free server sleeps most of the time, a fixed hour at night would never come.

cronAdd("pinnOrphans", "*/10 * * * *", () => {
    const day = new Date().toISOString().slice(0, 10);
    if (String($app.store().get("pinnOrphansDay") || "") === day) return;
    $app.store().set("pinnOrphansDay", day);
    try {
        require(`${__hooks}/pinn-orphans.js`).run($app.dataDir() + "/storage", Math.floor(Date.now() / 1000));
    } catch (err) { console.log("[Files] Clean-up failed: " + err.message); }
});
