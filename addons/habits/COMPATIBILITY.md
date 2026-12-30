# Habits add-on – what it needs from the core

- Interface: `pinnAddon.register` (view, help, exportLabels), `pinnAddon.api("habits")` (server, ui.confirm, event `data.synced`)
- Globals: `currentView`, `escapeHtml`, `finShowToast`, `fzCloseModal2`, `fzIn`, `fzOpenModal2`, `fzShowErr`, `fzVal`, `isoDate`, `memberById`, `memberLabel`, `setView`, `startOfWeek`, `sysLocale`, `tk`; look of the button: `.task-fab` (css/mobile.css)
- Server: `pinn-addons.js` (`isOn`, `serverModule`), `pinn-users.js` (`familyOf`, `isGuest`, `loadFamilyDataFor`), `pinn-schema.js` (`ensureCurrent`), collection `families`
- The core asks the add-on: `js/speech.js` (`hbVoice`), `pinn-export.js` (`visibleHabits`), `pinn-erase.js` (collection `habits`)

Version 1.0.0 needs **2.3.0 or newer** (`minCore`).
