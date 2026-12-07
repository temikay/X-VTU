const fs = require("fs");

const env = fs.readFileSync(".env", "utf8");
const line = env.split(/\r?\n/).find(x => /^DATABASE_URL=/.test(x));

if (!line) {
  console.log("DATABASE_URL is missing from root .env");
  process.exit(1);
}

const value = line.slice("DATABASE_URL=".length).replace(/^["']|["']$/g, "");

try {
  const url = new URL(value);
  console.log({
    host: url.hostname,
    port: url.port,
    username: decodeURIComponent(url.username),
    database: url.pathname,
    passwordConfigured: Boolean(url.password),
    passwordLength: decodeURIComponent(url.password).length
  });
} catch {
  console.log("DATABASE_URL is not a valid URL. Check its formatting.");
}
