import "server-only";

const read = (k: string) => process.env[k]?.trim() ?? "";

/** Read at request time, so one Docker image works in every environment. */
export const env = {
  get siteUrl() {
    return (read("SITE_URL") || read("RENDER_EXTERNAL_URL") || "http://localhost:3000").replace(/\/+$/, "");
  },
  get databaseUrl() { return read("DATABASE_URL"); },
  get supabaseUrl() { return read("SUPABASE_URL").replace(/\/+$/, ""); },
  get supabaseAnonKey() { return read("SUPABASE_ANON_KEY"); },
  get supabaseServiceKey() { return read("SUPABASE_SERVICE_ROLE_KEY"); },
  get paymongoSecret() { return read("PAYMONGO_SECRET_KEY"); },
  get paymongoWebhookSecret() { return read("PAYMONGO_WEBHOOK_SECRET"); },
  get paymongoBase() { return (read("PAYMONGO_API_BASE") || "https://api.paymongo.com/v2").replace(/\/+$/, ""); },
  get generatorUrl() {
    const v = read("GENERATOR_URL").replace(/\/+$/, "");
    return v && !/^https?:/.test(v) ? `http://${v}` : v; // Render gives host:port
  },
  get generatorKey() { return read("GENERATOR_API_KEY"); },
  get brevoKey() { return read("BREVO_API_KEY"); },
  get brevoBase() { return (read("BREVO_API_BASE") || "https://api.brevo.com/v3").replace(/\/+$/, ""); },
  /** "Y Technologies <shop@example.com>" or just the address. It has to be a verified sender in Brevo. */
  get emailFrom() {
    const v = read("EMAIL_FROM"), m = /^(.*?)<([^<>\s]+@[^<>\s]+)>$/.exec(v);
    return m ? { name: m[1].trim().replace(/^"|"$/g, "") || "Y Technologies", email: m[2] } : { name: "Y Technologies", email: v };
  },
};

export const ready = {
  get database() { return !!env.databaseUrl; },
  get auth() { return !!(env.databaseUrl && env.supabaseUrl && env.supabaseAnonKey); },
  get storage() { return !!(env.supabaseUrl && env.supabaseServiceKey); },
  /** A placeholder typed into the Render form must not count as connected. */
  get payments() { return /^sk_(test|live)_\w+/.test(env.paymongoSecret) && env.paymongoWebhookSecret.length >= 8; },
  get livePayments() { return env.paymongoSecret.startsWith("sk_live_"); },
  get generator() { return !!(env.generatorUrl && env.generatorKey); },
  get email() { return env.brevoKey.length > 10 && env.emailFrom.email.includes("@"); },
};
