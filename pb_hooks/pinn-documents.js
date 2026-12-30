// pb_hooks/pinn-documents.js
// Not a *.pb.js file -> it is NOT loaded automatically as a hook, only pulled in via require().
//
// Collection "documents" of the former page Documents. The page, its reminders and its route were removed; what families
// stored there stays in the database. This file only keeps the collection and its access rules in place, so the records stay
// private (own family, no guests, field "visible" and fund) and go on being part of backup, export and deletion.

const DOCS = "documents";
const MAX_FILES = 20;
const MAX_BYTES = 25 * 1024 * 1024;
const MIME_TYPES = [
    "application/pdf",
    "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif",
    "text/plain",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.oasis.opendocument.text",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

// ---------------------------------------------------------------------------------------------
// Set-up: collection "dokumente"
// ---------------------------------------------------------------------------------------------
// Visibility (field "sichtbar"): empty = whole family, otherwise the profile IDs (separated by commas) that
// may see the document - e.g. only oneself. Whoever is not included does not get it from the server
// (not even the files) and no reminder about it. You can only enter yourself inclusively.
const BASE_RULE = "@request.auth.id != '' && @request.auth.family != '' && @request.auth.role != 'guest' && family = @request.auth.family";
const VIS_RULE = "(visible = '' || visible ~ @request.auth.id)";
const BODY_VIS_RULE = "(@request.body.visible:isset = false || @request.body.visible = '' || @request.body.visible ~ @request.auth.id)";
const READ_RULE = BASE_RULE + " && " + VIS_RULE;
const CREATE_RULE = "@request.auth.id != '' && @request.auth.family != '' && @request.auth.role != 'guest' && @request.body.family = @request.auth.family && " + BODY_VIS_RULE;
const UPDATE_RULE = READ_RULE + " && (@request.body.family:isset = false || @request.body.family = @request.auth.family) && " + BODY_VIS_RULE;
// Rules without visibility - in case the field cannot be created (yet)
// Fund: empty = whole family, otherwise only members of the fund (all = true: all profiles of the family)
const FUND_RULE = "(fund = '' || (@collection.funds:dk.id ?= fund && (@collection.funds:dk.all_members ?= true || @collection.funds:dk.members ?~ @request.auth.id)))";
const BODY_FUND_RULE = "(@request.body.fund:isset = false || @request.body.fund = '' || (@collection.funds:ck.id ?= @request.body.fund && (@collection.funds:ck.all_members ?= true || @collection.funds:ck.members ?~ @request.auth.id)))";
const K_READ_RULE = READ_RULE + " && " + FUND_RULE;
const K_CREATE_RULE = CREATE_RULE + " && " + BODY_FUND_RULE;
const K_UPDATE_RULE = K_READ_RULE + " && (@request.body.family:isset = false || @request.body.family = @request.auth.family) && " + BODY_VIS_RULE + " && " + BODY_FUND_RULE;
const OLD_READ_RULE = BASE_RULE;
const OLD_CREATE_RULE = "@request.auth.id != '' && @request.auth.family != '' && @request.auth.role != 'guest' && @request.body.family = @request.auth.family";
const OLD_UPDATE_RULE = BASE_RULE + " && (@request.body.family:isset = false || @request.body.family = @request.auth.family)";

// All fields except file and family (are added on older states)
const PLAIN_FIELDS = [
    { name: "title", type: "text", max: 200 },
    { name: "category", type: "text", max: 40 },
    { name: "member", type: "text", max: 100 },
    { name: "date", type: "text", max: 10 },
    { name: "issuer", type: "text", max: 200 },
    { name: "amount", type: "number" },
    { name: "purchase_date", type: "text", max: 10 },
    { name: "statutory_warranty_until", type: "text", max: 10 },
    { name: "warranty_until", type: "text", max: 10 },
    { name: "valid_until", type: "text", max: 10 },
    { name: "remind", type: "number" },
    { name: "note", type: "text", max: 4000 },
    { name: "size", type: "number" },
    { name: "created_by", type: "text", max: 30 },
    { name: "visible", type: "text", max: 600 },
    { name: "fund", type: "text", max: 30 },
];

function findCol(name) {
    try { return $app.findCollectionByNameOrId(name); } catch (e) { return null; }
}
function hasField(col, name) {
    try { return !!col.fields.getByName(name); } catch (e) { return false; }
}
function makeField(def) {
    const tmp = new Collection({ type: "base", name: "pinn_tmp_" + def.name, fields: [def] });
    return tmp.fields.getByName(def.name);
}

function ensureSchema() {
    const fam = findCol("families");
    let col = findCol(DOCS);
    if (!col) {
        if (!fam) {
            console.log("[Documents] Collection \"familien\" is still missing - documents are set up at the next start.");
            return;
        }
        try {
            $app.save(new Collection({
                type: "base",
                name: DOCS,
                fields: [
                    { name: "files", type: "file", maxSelect: MAX_FILES, maxSize: MAX_BYTES, mimeTypes: MIME_TYPES, thumbs: ["400x400"], protected: true },
                ].concat(PLAIN_FIELDS).concat([
                    { name: "family", type: "relation", collectionId: fam.id, cascadeDelete: true, maxSelect: 1, minSelect: 0, required: false },
                    { name: "created", type: "autodate", onCreate: true, onUpdate: false },
                    { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
                ]),
                indexes: [
                    "CREATE INDEX `idx_documents_family` ON `" + DOCS + "` (`family`)",
                ],
                listRule: READ_RULE,
                viewRule: READ_RULE,
                createRule: CREATE_RULE,
                updateRule: UPDATE_RULE,
                deleteRule: READ_RULE,
            }));
            console.log("[Documents] Collection \"" + DOCS + "\" created.");
        } catch (err) {
            console.log("[Documents] Could not create collection \"" + DOCS + "\": " + err.message);
        }
        return;
    }
    PLAIN_FIELDS.forEach(def => {
        if (hasField(col, def.name)) return;
        try {
            col = findCol(DOCS);
            col.fields.add(makeField(def));
            $app.save(col);
            console.log("[Documents] Field \"" + def.name + "\" in \"" + DOCS + "\" added.");
        } catch (err) {
            console.log("[Documents] Field \"" + def.name + "\" could not be created: " + err.message);
        }
    });
    // Keep the rules up to date (e.g. after a manual change) - with visibility and funds as soon as
    // the fields (and the collection "kassen") exist
    try {
        col = findCol(DOCS);
        const vis = hasField(col, "visible");
        const fund = vis && hasField(col, "fund") && !!findCol("funds");
        const setRules = (fundMode) => {
            const r = fundMode ? K_READ_RULE : (vis ? READ_RULE : OLD_READ_RULE);
            const want = {
                listRule: r, viewRule: r,
                createRule: fundMode ? K_CREATE_RULE : (vis ? CREATE_RULE : OLD_CREATE_RULE),
                updateRule: fundMode ? K_UPDATE_RULE : (vis ? UPDATE_RULE : OLD_UPDATE_RULE),
                deleteRule: r,
            };
            const c = findCol(DOCS);
            let changed = false;
            Object.keys(want).forEach(k => { if (c[k] !== want[k]) { c[k] = want[k]; changed = true; } });
            if (changed) { $app.save(c); console.log("[Documents] Rules for \"" + DOCS + "\" set" + (fundMode ? " (with funds)." : vis ? " (with visibility)." : ".")); }
        };
        if (fund) {
            try { setRules(true); }
            catch (err1) { console.log("[Documents] Fund rules could not be set (" + err1.message + ") - visibility only."); setRules(false); }
        } else setRules(false);
    } catch (err) {
        console.log("[Documents] Rules could not be set: " + err.message);
        try {
            col = findCol(DOCS);
            col.listRule = OLD_READ_RULE; col.viewRule = OLD_READ_RULE; col.createRule = OLD_CREATE_RULE; col.updateRule = OLD_UPDATE_RULE; col.deleteRule = OLD_READ_RULE;
            $app.save(col);
        } catch (e2) { /* ignore */ }
    }
}

module.exports = { ensureSchema };
