# Alarm add-on – what it needs from the core

- Interface: `pinnAddon.register` (view, link, shortcuts, help), `pinnAddon.api("alarm")` (server, ui.confirm)
- Globals: `currentView`, `escapeHtml`, `finShowToast`, `fzCloseModal2`, `fzIn`, `fzOpenModal2`, `fzSel`, `fzShowErr`, `fzVal`, `isAndroidDevice`, `isCurrentUserGuest`, `isStandaloneApp`, `isViewAllowed`, `isoDate`, `pad2`, `setView`, `sysLocale`, `tk`
- Server: `pinn-addons.js` (`isOn`), `pinn-users.js` (`familyOf`, `isGuest`), `pinn-schema.js` (`ensureCurrent`), collections `families`, `profiles`
- Server: `pinn-push.js` (`notifyUser`, tag `alarm-…`, shown until answered by `sw.pb.js`), `pinn-time.js` (`clockOfUser`, `wallOf`). Windows: message `alarm` to `compartir/windows/Compartir.cs`.
Android: `intent://set…;scheme=compartir-alarm` to `SetAlarmActivity`.
