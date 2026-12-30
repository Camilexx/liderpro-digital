import crypto from "node:crypto";

function safeTokenEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isAuthorizedMostradorToken(tokenCandidate: string | null | undefined): boolean {
  const candidate = String(tokenCandidate || "").trim();
  if (!candidate) return false;
  const primary = (process.env.MOSTRADOR_VIEW_TOKEN || "").trim();
  const adminFallback = (process.env.HERMES_ADMIN_KEY || "").trim();
  if (primary && safeTokenEqual(candidate, primary)) return true;
  if (adminFallback && safeTokenEqual(candidate, adminFallback)) return true;
  return false;
}
