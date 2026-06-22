/**
 * create-admin.js
 * ─────────────────────────────────────────────────────────────
 * Creates the first super_admin on your LMS deployment.
 *
 * USAGE:
 *   1. Fill in the CONFIG block below.
 *   2. Run:  node create-admin.js
 * ─────────────────────────────────────────────────────────────
 */

// ── CONFIG — fill these in ────────────────────────────────────
const CONFIG = {
  // Your deployed API base URL (no trailing slash)
  // e.g. "https://asia-south1-YOUR-PROJECT-ID.cloudfunctions.net/api"
  // or   "http://localhost:5000/api"  for local dev
  apiUrl: "https://asia-south1-lushai-tutorial.cloudfunctions.net/api",

  admin: {
    name:     "Admin Name",
    email:    "admin@example.com",
    password: "password123",
    phone:    "",              // optional
  },
};
// ─────────────────────────────────────────────────────────────

async function createAdmin() {
  const url = `${CONFIG.apiUrl}/auth/register`;

  console.log(`\n📡 Sending request to: ${url}`);
  console.log(`👤 Creating super_admin: ${CONFIG.admin.email}\n`);

  const res = await fetch(url, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name:     CONFIG.admin.name,
      email:    CONFIG.admin.email,
      password: CONFIG.admin.password,
      phone:    CONFIG.admin.phone,
      role:     "super_admin",
    }),
  });

  const data = await res.json();

  if (res.ok) {
    console.log("✅ Admin created successfully!");
    console.log("   UID:  ", data.uid);
    console.log("   Email:", CONFIG.admin.email);
    console.log("\n👉 You can now log in at your client URL.");
  } else {
    console.error("❌ Failed to create admin:");
    console.error("   Status:", res.status);
    console.error("   Error: ", JSON.stringify(data, null, 2));
  }
}

createAdmin().catch(err => {
  console.error("❌ Unexpected error:", err.message);
  process.exit(1);
});
