# Library add-on – what it needs from the core

- Interface: `pinnAddon.register` (view, search, help), `pinnAddon.api("library")` (server, ui.confirm), `pinnAddon.has/call("wins.offer")`
- Globals: `currentView`, `escapeHtml`, `finShowToast`, `fzChecked`, `fzCloseModal`, `fzIn`, `fzOpenModal`, `fzSel`, `fzShowErr`, `fzVal`, `gsNorm`, `isCurrentUserGuest`, `setView`, `sysLocale`, `tk`
- Server: `pinn-addons.js` (`isOn`), `pinn-users.js` (`familyOf`, `isGuest`), `pinn-schema.js` (`ensureCurrent`), collections `families`, `profiles`
- Short video links are followed by the server with `pinn-safefetch.js`. The players load from tiktok.com, instagram.com and facebook.com.

Version 1.0.2 needs **2.3.0 or newer** (`minCore`): it is released together with that version, so an older server does not install it.
