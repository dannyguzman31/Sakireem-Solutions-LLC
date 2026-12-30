// Daily guards on AI spending. Monthly plan allowances are enforced separately in the database.
// Each client has its own allowance, so a busy client cannot use up everyone else's replies.
export const DEFAULT_CLIENT_DAILY_REPLIES = 500;
export const DEFAULT_TOTAL_DAILY_REPLIES = 2000;

const limitFrom = (value, fallback) => /^\d{1,7}$/.test(value?.trim() ?? "") ? Number(value) : fallback;

export function dailyLimits(env = process.env) {
  return {
    client: limitFrom(env.CHAT_CLIENT_DAILY_REPLIES, DEFAULT_CLIENT_DAILY_REPLIES),
    total: limitFrom(env.CHAT_TOTAL_DAILY_REPLIES, DEFAULT_TOTAL_DAILY_REPLIES)
  };
}

const pause = attempt => new Promise(resolve => setTimeout(resolve, Math.random() * 25 * (attempt + 1)));

async function reserve(store, key, limit) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await store.getWithMetadata(key, { type: "json", consistency: "strong" });
    const used = current?.data ?? 0;
    if (!Number.isInteger(used) || used < 0) throw new Error("Invalid chat counter");
    if (used >= limit) return false;
    const condition = current ? { onlyIfMatch: current.etag } : { onlyIfNew: true };
    if (current && !current.etag) throw new Error("Missing chat counter version");
    const result = await store.setJSON(key, used + 1, condition);
    if (result.modified) return true;
    await pause(attempt);
  }
  throw new Error("Could not reserve chat capacity");
}

// Returns null when the reply may proceed, or the name of the limit that was reached.
export async function reservePublicReply(store, bot, { now = new Date(), limits = dailyLimits() } = {}) {
  const day = now.toISOString().slice(0, 10);
  if (!await reserve(store, `clients/${bot}/${day}`, limits.client)) return "client";
  if (!await reserve(store, day, limits.total)) return "total";
  return null;
}
