import { SignJWT, jwtVerify } from "jose";
import type { AuthTokenPayload } from "@/types";
import { AUTH_TOKEN_EXPIRY } from "@/lib/config/constants";

function getJwtSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "JWT_SECRET environment variable must be configured and at least 32 characters long."
    );
  }
  return new TextEncoder().encode(secret);
}

/**
 * Sign an HS256 JWT token for an authenticated HMS user.
 */
export async function signAuthToken(
  payload: Omit<AuthTokenPayload, "iat" | "exp">
): Promise<string> {
  const secretKey = getJwtSecretKey();

  return new SignJWT({
    email: payload.email,
    name: payload.name,
    role: payload.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(AUTH_TOKEN_EXPIRY)
    .sign(secretKey);
}

/**
 * Verify an HS256 JWT token and return its decoded payload, or null if invalid/expired.
 */
export async function verifyAuthToken(
  token: string
): Promise<AuthTokenPayload | null> {
  try {
    const secretKey = getJwtSecretKey();
    const { payload } = await jwtVerify(token, secretKey, {
      algorithms: ["HS256"],
    });

    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string" ||
      typeof payload.role !== "string"
    ) {
      return null;
    }

    return {
      sub: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role as AuthTokenPayload["role"],
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}
