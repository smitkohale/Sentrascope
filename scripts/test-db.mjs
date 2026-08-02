// Backwards-compatible alias. The real database check loads DATABASE_URL from
// the repo-root .env file and masks credentials in output.
await import("./test-supabase.mjs");
