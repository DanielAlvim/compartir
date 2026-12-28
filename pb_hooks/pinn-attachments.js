// pb_hooks/pinn-attachments.js
// Compartir: where PocketBase keeps uploads (see attachments.pb.js). Not a *.pb.js -> only included via require().

function apply() {
    const mode = $os.getenv("COMPARTIR_ANEXOS");
    if (mode !== "0" && mode !== "1") return;
    const s3 = $app.settings().s3;
    s3.enabled = mode === "1";
    if (!s3.enabled) return;
    s3.bucket = $os.getenv("COMPARTIR_ANEXOS_BUCKET");
    s3.endpoint = $os.getenv("SUPABASE_S3_ENDPOINT");
    s3.region = $os.getenv("SUPABASE_S3_REGION");
    s3.accessKey = $os.getenv("SUPABASE_S3_KEY_ID");
    s3.secret = $os.getenv("SUPABASE_S3_SECRET");
    s3.forcePathStyle = true;
}

module.exports = { apply };
