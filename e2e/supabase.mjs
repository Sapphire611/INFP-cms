import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

import bcrypt from "bcryptjs";

const account = JSON.parse(readFileSync(new URL("./account.json", import.meta.url), "utf8"));

const password = bcrypt.hashSync(
  createHash("sha256")
    .update(account.password + "ghp_local")
    .digest("hex"),
  4,
);
const user = {
  id: "ghp_admin",
  username: "ghp_admin",
  profile_name: "ghp_admin",
  email: account.email,
  user_type: "admin",
  is_active: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

// Only model the Supabase reads used by these tests. No writes or upstream fallback.
createServer((req, res) => {
  const { pathname, searchParams } = new URL(req.url, "http://127.0.0.1");
  const reply = (status, data) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (pathname === "/ready") return reply(200, {});
  // The CMS uses its own login. This fixture has no separate Supabase Auth account.
  if (pathname === "/auth/v1/token") return reply(400, { error: "invalid_grant" });
  if (!["GET", "HEAD"].includes(req.method)) return reply(405, {});
  if (pathname === "/rest/v1/users" && searchParams.has("email")) {
    if (searchParams.get("email") !== "eq." + user.email) return reply(406, {});
    return reply(200, { ...user, password });
  }
  const tables = {
    "/rest/v1/users": searchParams.get("user_type") === "eq.user" ? [] : [user],
    "/rest/v1/wechat_users": [],
    "/rest/v1/roles": [],
    "/rest/v1/user_roles": [],
    "/rest/v1/conversations": [],
    "/rest/v1/ai_providers": [],
  };
  const rows = tables[pathname];
  if (!rows) return reply(404, {});
  res.setHeader("Content-Range", rows.length ? "0-0/1" : "*/0");
  return reply(200, rows);
}).listen(3101, "127.0.0.1");
