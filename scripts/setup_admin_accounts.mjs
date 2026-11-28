import https from "https";
import fs from "fs";
import path from "path";
import crypto from "crypto";

function getEnvVar(name) {
  if (process.env[name]) return process.env[name];
  try {
    const envContent = fs.readFileSync(path.resolve(process.cwd(), ".env.local"), "utf8");
    const match = envContent.match(new RegExp(`${name}=(.+)`));
    if (match) return match[1].trim();
  } catch {}
  return "";
}

const PAT = getEnvVar("SUPABASE_ACCESS_TOKEN");
const PROJECT_REF = "tqciwohxbdsfbajwnnhh";

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function runQuery(sql) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ query: sql });
    const req = https.request(
      `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + PAT,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
        },
      },
      (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(d));
          } catch {
            resolve(d);
          }
        });
      }
    );
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

async function main() {
  const ddl = `
  CREATE TABLE IF NOT EXISTS public.admin_accounts (
      user_id       TEXT PRIMARY KEY,
      profile_id    UUID UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
      full_name     TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role_label    TEXT NOT NULL DEFAULT 'System Admin',
      is_active     BOOLEAN NOT NULL DEFAULT TRUE,
      last_login_at TIMESTAMPTZ,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
  );

  ALTER TABLE public.admin_accounts ENABLE ROW LEVEL SECURITY;

  DO $$
  BEGIN
      IF NOT EXISTS (
          SELECT 1 FROM pg_policies
          WHERE tablename = 'admin_accounts' AND policyname = 'service_role_all_admin_accounts'
      ) THEN
          CREATE POLICY service_role_all_admin_accounts ON public.admin_accounts
          FOR ALL TO service_role USING (true) WITH CHECK (true);
      END IF;
  END $$;
  `;

  console.log("Creating admin_accounts table...");
  const ddlRes = await runQuery(ddl);
  console.log("DDL result:", ddlRes);

  const admins = [
    { userId: "1/23/SET/BCS/540", fullName: "Admin 540" },
    { userId: "1/23/SET/BCS/553", fullName: "Admin 553" },
    { userId: "1/23/SET/BCS/526", fullName: "Admin 526" },
    { userId: "1/23/SET/BCS/559", fullName: "Admin 559" },
  ];

  for (const admin of admins) {
    const emailSlug = admin.userId.toLowerCase().replace(/[^a-z0-9]/g, ".");
    const email = `${emailSlug}@admin.unimedi.local`;
    const passwordHash = hashPassword("password123");
    const profileId = crypto.randomUUID();

    const seedSql = `
    DO $$
    DECLARE
        v_profile_id UUID;
    BEGIN
        SELECT id INTO v_profile_id FROM public.profiles WHERE email = '${email}';
        IF v_profile_id IS NULL THEN
            v_profile_id := '${profileId}'::UUID;
            INSERT INTO public.profiles (id, email, full_name, is_active)
            VALUES (v_profile_id, '${email}', '${admin.fullName}', TRUE);
        END IF;

        INSERT INTO public.user_roles (user_id, role)
        VALUES (v_profile_id, 'admin')
        ON CONFLICT (user_id, role) DO NOTHING;

        INSERT INTO public.admin_accounts (user_id, profile_id, full_name, password_hash, role_label, is_active)
        VALUES ('${admin.userId}', v_profile_id, '${admin.fullName}', '${passwordHash}', 'System Admin', TRUE)
        ON CONFLICT (user_id) DO UPDATE SET
            profile_id = EXCLUDED.profile_id,
            password_hash = EXCLUDED.password_hash,
            is_active = TRUE,
            updated_at = clock_timestamp();
    END $$;
    `;

    const res = await runQuery(seedSql);
    console.log(`Seeded ${admin.userId}:`, res);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
