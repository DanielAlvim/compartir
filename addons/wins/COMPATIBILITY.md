# Little Wins add-on – what it needs from the core

- Interface: `pinnAddon.register` (view, tiles, shortcuts, search, help, provides), `pinnAddon.api("wins")` (server, ui.confirm, event `task.done`)
- Globals: `currentView`, `escapeHtml`, `finShowToast`, `fzCloseModal2`, `fzIn`, `fzOpenModal2`, `fzVal`, `gsNorm`, `isCurrentUserGuest`, `isoDate`, `pad2`, `setView`, `startOfWeek`, `sysLocale`, `tk`
- Server: `pinn-addons.js` (`isOn`), `pinn-users.js` (`familyOf`, `isGuest`), `pinn-schema.js` (`ensureCurrent`), collections `families`, `profiles`
- Offers the service `wins.offer({ text, category })`: shows the bar "Save as a little win" (used by the add-on `library`).

Version 1.0.2 needs **2.3.0 or newer** (`minCore`): it is released together with that version, so an older server does not install it.
