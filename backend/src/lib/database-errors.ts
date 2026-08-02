type ErrorWithCause = Error & {
  code?: string;
  cause?: unknown;
};

function walkErrorChain(err: unknown): ErrorWithCause[] {
  const chain: ErrorWithCause[] = [];
  let current = err;

  while (current && typeof current === "object") {
    const error = current as ErrorWithCause;
    chain.push(error);
    current = error.cause;
  }

  return chain;
}

export function getDatabaseErrorMessage(err: unknown): string | null {
  const chain = walkErrorChain(err);
  const code = chain.find((error) => error.code)?.code;
  const message = chain.map((error) => error.message).filter(Boolean).join(" ");

  if (code === "ENOTFOUND" || /getaddrinfo ENOTFOUND/i.test(message)) {
    return "Database host could not be resolved. Check DATABASE_URL in .env; for Supabase local development, use a Pooler connection string if the direct IPv6 host fails.";
  }

  if (code === "ETIMEDOUT" || code === "EHOSTUNREACH" || /timeout|network is unreachable/i.test(message)) {
    return "Database is unreachable from this network. Check DATABASE_URL, or use a Supabase Pooler connection string.";
  }

  if (/password authentication failed/i.test(message)) {
    return "Database rejected the password. Re-copy DATABASE_URL from the Supabase dashboard.";
  }

  if (/relation .* does not exist/i.test(message)) {
    return "Database tables are missing. Run database/supabase-init.sql in the Supabase SQL editor.";
  }

  return null;
}
