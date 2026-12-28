// pb_hooks/attachments.pb.js
// Compartir: on a host without a disk the uploads can stay in Supabase Storage and are fetched only when somebody opens them
// (compartir/render/anexos.sh decides and sets the values). Without COMPARTIR_ANEXOS nothing changes – e.g. on an own server.
// The access key is only kept in memory, never written to the database.

onBootstrap((e) => { e.next(); require(`${__hooks}/pinn-attachments.js`).apply(); });
onSettingsReload((e) => { e.next(); require(`${__hooks}/pinn-attachments.js`).apply(); });
