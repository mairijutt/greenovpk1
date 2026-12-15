import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { pool } from '../db/index.ts';
import { getRolePermissions, CanonicalRole, normalizeRole } from '../utils/permissions.ts';

declare global {
  var _greenovaAuthSecret: string | undefined;
  var _greenovaAuthSecretPromise: Promise<string> | undefined;
}

const ENV_AUTH_SECRET =
  process.env.AUTH_SECRET?.trim() || process.env.JWT_SECRET?.trim() || '';
const AUTH_SECRET_META_KEY = 'auth_hmac_secret_v1';
const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 365 * 10; // Persistent until explicit logout

export async function getAuthSecret(): Promise<string> {
  if (globalThis._greenovaAuthSecret) return globalThis._greenovaAuthSecret;
  if (!globalThis._greenovaAuthSecretPromise) {
    globalThis._greenovaAuthSecretPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS public."AppMeta" (
          key text PRIMARY KEY,
          value text NOT NULL,
          "updatedAt" timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      const candidate = crypto.randomBytes(32).toString('hex');
      await pool.query(
        `INSERT INTO public."AppMeta" (key, value, "updatedAt")
         VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO NOTHING`,
        [AUTH_SECRET_META_KEY, candidate]
      );
      const res = await pool.query(
        'SELECT value FROM public."AppMeta" WHERE key = $1 LIMIT 1',
        [AUTH_SECRET_META_KEY]
      );
      const secret = String(res.rows[0]?.value || candidate);
      globalThis._greenovaAuthSecret = secret;
      return secret;
    })().catch((err) => {
      globalThis._greenovaAuthSecretPromise = undefined;
      if (ENV_AUTH_SECRET) return ENV_AUTH_SECRET;
      throw err;
    });
  }
  return globalThis._greenovaAuthSecretPromise;
}

export interface AuthTokenPayload {
  sub: number;
  email: string;
  role: string;
  name: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: {
    id: number;
    name: string;
    email: string;
    role: string;
    status: string;
    farmAssigned?: string;
    isEmailVerified?: boolean;
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(
  password: string,
  stored: string
): { valid: boolean; needsRehash: boolean } {
  if (!stored) return { valid: false, needsRehash: false };

  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return { valid: false, needsRehash: false };
    const [, salt, hashHex] = parts;
    try {
      const derived = crypto.scryptSync(password, salt, 64);
      const expected = Buffer.from(hashHex, 'hex');
      if (derived.length !== expected.length) {
        return { valid: false, needsRehash: false };
      }
      return { valid: crypto.timingSafeEqual(derived, expected), needsRehash: false };
    } catch {
      return { valid: false, needsRehash: false };
    }
  }

  // Fallback for any legacy plaintext passwords stored in DB before hashing migration
  const a = Buffer.from(password, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  if (a.length !== b.length) return { valid: false, needsRehash: false };
  const valid = crypto.timingSafeEqual(a, b);
  return { valid, needsRehash: valid };
}

export async function signAuthToken(user: {
  id: number;
  email: string;
  role: string;
  name: string;
}): Promise<string> {
  const secret = await getAuthSecret();
  const now = Date.now();
  const payload: AuthTokenPayload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    name: user.name,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  return `gov1.${encodedPayload}.${signature}`;
}

function signatureMatches(encodedPayload: string, providedSig: string, secret: string): boolean {
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');
  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function verifyAuthToken(token: string): Promise<AuthTokenPayload | null> {
  if (!token || !token.startsWith('gov1.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encodedPayload, providedSig] = parts;

  const dbSecret = await getAuthSecret();
  const validWithDb = signatureMatches(encodedPayload, providedSig, dbSecret);
  const validWithEnv =
    !validWithDb && ENV_AUTH_SECRET
      ? signatureMatches(encodedPayload, providedSig, ENV_AUTH_SECRET)
      : false;

  if (!validWithDb && !validWithEnv) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as AuthTokenPayload;
    if (!payload.sub || !payload.exp || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        message: 'Authentication required. Please sign in again.',
        code: 'UNAUTHORIZED',
      });
    }

    const payload = await verifyAuthToken(token);
    if (!payload) {
      return res.status(401).json({
        message: 'Session expired or invalid. Please sign in again.',
        code: 'INVALID_TOKEN',
      });
    }

    const userRes = await pool.query(
      'SELECT id, name, email, role, status::text AS status, "farmAssigned", "isEmailVerified" FROM public."user" WHERE id = $1 LIMIT 1',
      [payload.sub]
    );
    const dbUser = userRes.rows[0];
    if (!dbUser) {
      return res.status(401).json({
        message: 'Account not found. Please sign in again.',
        code: 'USER_NOT_FOUND',
      });
    }
    if (dbUser.status !== 'allowed') {
      return res.status(403).json({
        message: 'Your account has been suspended or is pending approval.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }

    req.authUser = dbUser;
    return next();
  } catch (err) {
    console.error('Auth verification error:', err);
    return res.status(500).json({ message: 'Authentication check failed.' });
  }
}

export function requireSuperAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const user = req.authUser;
  if (!user || normalizeRole(user.role) !== 'super_admin') {
    return res.status(403).json({
      message: 'Forbidden: Only Super Administrators can perform this action.',
      code: 'FORBIDDEN',
    });
  }
  return next();
}

export function requireRoles(...allowed: CanonicalRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user || !allowed.includes(normalizeRole(user.role))) {
      return res.status(403).json({
        message: 'Forbidden: You do not have permission to access this resource.',
        code: 'FORBIDDEN',
      });
    }
    return next();
  };
}

export function requireFinancialAccess(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const perms = getRolePermissions(req.authUser?.role);
  if (!req.authUser || !perms.canViewFinancials) {
    return res.status(403).json({
      message: 'Forbidden: Supervisors do not have access to financial, salary, or report records.',
      code: 'FORBIDDEN',
    });
  }
  return next();
}

export function requireFarmsAccess(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  const perms = getRolePermissions(req.authUser?.role);
  if (!req.authUser || !perms.canViewFarms) {
    return res.status(403).json({
      message: 'Forbidden: Supervisors do not have access to farm management.',
      code: 'FORBIDDEN',
    });
  }
  return next();
}
