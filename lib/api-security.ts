import { createHash, timingSafeEqual } from "node:crypto";

export function safeSecretEqual(candidate: string | null | undefined, secret: string | null | undefined) {
  if (typeof candidate !== "string" || typeof secret !== "string") return false;

  const candidateHash = createHash("sha256").update(candidate).digest();
  const secretHash = createHash("sha256").update(secret).digest();
  return timingSafeEqual(candidateHash, secretHash);
}

export function getClientIp(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) return forwardedFor.split(",")[0]?.trim() ?? "unknown";
  return request.headers.get("x-real-ip") ?? "unknown";
}

export function isCronAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  const url = new URL(request.url);
  const querySecret = url.searchParams.get("secret");

  if (secret) {
    const bearerToken = authorization?.startsWith("Bearer ")
      ? authorization.slice("Bearer ".length)
      : null;
    return safeSecretEqual(bearerToken, secret) || safeSecretEqual(querySecret, secret);
  }

  return process.env.NODE_ENV !== "production";
}
