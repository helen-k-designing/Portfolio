import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, 'db.json');
const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_ROLES = ['user', 'admin', 'developer'];
const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

// 'stub' (за замовчуванням для демо/портфоліо без домену) | 'disabled' | 'live'
const EMAIL_VERIFICATION_MODE = ['stub', 'disabled', 'live'].includes(
  String(process.env.EMAIL_VERIFICATION_MODE || '').toLowerCase()
)
  ? String(process.env.EMAIL_VERIFICATION_MODE).toLowerCase()
  : 'stub';

const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const MAIL_FROM = process.env.MAIL_FROM || 'Onboarding <onboarding@resend.dev>';

const ALLOWED_ORIGINS = String(process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const app = express();
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (ALLOWED_ORIGINS.length > 0) {
        return callback(null, ALLOWED_ORIGINS.includes(origin));
      }
      const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
      return callback(null, isLocal);
    },
  })
);
app.use(express.json({ limit: '100kb' }));

const sessions = new Map();
let writeQueue = Promise.resolve();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string') {
    return { valid: false, needsMigration: false };
  }

  const parts = storedHash.split('$');
  if (parts.length === 3 && parts[0] === 'scrypt') {
    const [, salt, expectedHex] = parts;
    const expected = Buffer.from(expectedHex, 'hex');
    const actual = crypto.scryptSync(password, salt, expected.length);
    if (expected.length !== actual.length) {
      return { valid: false, needsMigration: false };
    }
    return {
      valid: crypto.timingSafeEqual(expected, actual),
      needsMigration: false,
    };
  }

  // Сумісність зі старими незахешованими записами в локальному db.json
  const plainBuf = Buffer.from(storedHash, 'utf8');
  const inputBuf = Buffer.from(password, 'utf8');
  if (plainBuf.length !== inputBuf.length) {
    return { valid: false, needsMigration: false };
  }
  return {
    valid: crypto.timingSafeEqual(plainBuf, inputBuf),
    needsMigration: true,
  };
}

async function readDb() {
  try {
    const raw = await fs.readFile(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      posts: Array.isArray(parsed.posts) ? parsed.posts : [],
      refreshTokens: Array.isArray(parsed.refreshTokens) ? parsed.refreshTokens : [],
      emailVerifications: Array.isArray(parsed.emailVerifications)
        ? parsed.emailVerifications
        : [],
    };
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return { users: [], posts: [], refreshTokens: [], emailVerifications: [] };
    }
    throw err;
  }
}

function updateDb(mutator) {
  writeQueue = writeQueue.then(async () => {
    const db = await readDb();
    const result = await mutator(db);
    await fs.writeFile(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
    return result;
  });
  return writeQueue;
}

function toPublicUser(user) {
  const { password, passwordHash, ...safeUser } = user;
  const emailVerified =
    EMAIL_VERIFICATION_MODE === 'disabled' ? true : Boolean(user.emailVerified);
  return {
    ...safeUser,
    emailVerified,
    verificationMode: EMAIL_VERIFICATION_MODE,
  };
}

function issueTokens(user) {
  const accessToken = crypto.randomBytes(24).toString('hex');
  const refreshToken = crypto.randomBytes(32).toString('hex');
  const now = Date.now();

  sessions.set(accessToken, {
    userId: user.id,
    expiresAt: now + ACCESS_TTL_MS,
  });

  return {
    accessToken,
    refreshToken,
    refreshExpiresAt: now + REFRESH_TTL_MS,
  };
}

function extractBearerToken(req) {
  const authHeader = req.headers.authorization || '';
  const [scheme, token] = authHeader.split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

async function verifyAccessToken(req, res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return res.status(401).json({ message: 'Потрібен Bearer токен.' });
  }

  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    sessions.delete(token);
    return res.status(401).json({ message: 'Токен недійсний або прострочений.' });
  }

  const db = await readDb();
  const user = db.users.find((u) => u.id === session.userId);
  if (!user) {
    sessions.delete(token);
    return res.status(401).json({ message: 'Користувача не знайдено.' });
  }

  req.user = user;
  req.accessToken = token;
  next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Не авторизовано.' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Недостатньо прав.' });
    }
    next();
  };
}

async function dispatchVerificationNotice(email) {
  if (EMAIL_VERIFICATION_MODE === 'disabled') {
    return { sent: false, mode: 'disabled' };
  }

  if (EMAIL_VERIFICATION_MODE === 'stub') {
    return {
      sent: false,
      mode: 'stub',
      reason: 'domain_pending',
    };
  }

  if (!RESEND_API_KEY) {
    return {
      sent: false,
      mode: 'stub',
      reason: 'missing_api_key',
    };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: MAIL_FROM,
      to: [email],
      subject: 'Код підтвердження email',
      text: `Ваш код підтвердження: ${code}`,
    }),
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    console.warn(`[MAIL] Resend error (${response.status}): ${details}`);
    return {
      sent: false,
      mode: 'stub',
      reason: 'provider_rejected',
    };
  }

  return { sent: true, mode: 'live' };
}

app.get('/api/posts', async (_req, res) => {
  const db = await readDb();
  res.json(db.posts || []);
});

app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!name || !email || password.length < 6) {
    return res.status(400).json({ message: 'Некоректні дані реєстрації.' });
  }

  const db = await readDb();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    return res.status(409).json({ message: 'Email уже зайнятий.' });
  }

  const parts = name.split(/\s+/);
  const autoVerified = EMAIL_VERIFICATION_MODE === 'disabled';

  const newUser = {
    id: `u_${Date.now()}`,
    name,
    firstName: parts[0] || name,
    lastName: parts.slice(1).join(' ') || undefined,
    email,
    passwordHash: hashPassword(password),
    role: 'user',
    emailVerified: autoVerified,
    bio: '',
  };

  const tokens = issueTokens(newUser);
  const now = Date.now();

  await updateDb((draft) => {
    draft.users.push(newUser);
    draft.refreshTokens = draft.refreshTokens.filter((item) => item.expiresAt > now);
    draft.refreshTokens.push({
      token: tokens.refreshToken,
      userId: newUser.id,
      expiresAt: tokens.refreshExpiresAt,
    });
  });

  const delivery = await dispatchVerificationNotice(email);

  res.status(201).json({
    user: toPublicUser(newUser),
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    requiresEmailVerification: EMAIL_VERIFICATION_MODE !== 'disabled',
    verificationMode: delivery.mode,
    verificationReason: delivery.reason || null,
  });
});

app.post('/api/auth/resend-verification', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) {
    return res.status(400).json({ message: 'Вкажіть email.' });
  }

  const delivery = await dispatchVerificationNotice(email);
  res.json({
    ok: true,
    sent: delivery.sent,
    verificationMode: delivery.mode,
    verificationReason: delivery.reason || null,
    message:
      delivery.mode === 'stub'
        ? 'Надсилання листів тимчасово на паузі (очікується підключення домену). Можна продовжити в демо-режимі.'
        : 'Запит на повторну відправку оброблено.',
  });
});

app.post('/api/auth/verify-email', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) {
    return res.status(400).json({ message: 'Вкажіть email.' });
  }

  let updatedUser = null;
  await updateDb((draft) => {
    const target = draft.users.find((u) => u.email.toLowerCase() === email);
    if (!target) return;
    target.emailVerified = true;
    updatedUser = target;
  });

  if (!updatedUser) {
    return res.status(404).json({ message: 'Користувача не знайдено.' });
  }

  res.json({
    ok: true,
    user: toPublicUser(updatedUser),
    verificationMode: EMAIL_VERIFICATION_MODE,
  });
});

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  const db = await readDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  const storedSecret = user?.passwordHash ?? user?.password ?? '';
  const check = verifyPassword(password, storedSecret);

  if (!user || !check.valid) {
    return res.status(401).json({ message: 'Невірний email або пароль.' });
  }

  if (check.needsMigration) {
    await updateDb((draft) => {
      const target = draft.users.find((u) => u.id === user.id);
      if (!target) return;
      target.passwordHash = hashPassword(password);
      delete target.password;
    });
  }

  const tokens = issueTokens(user);
  const now = Date.now();
  await updateDb((draft) => {
    draft.refreshTokens = draft.refreshTokens.filter((item) => item.expiresAt > now);
    draft.refreshTokens.push({
      token: tokens.refreshToken,
      userId: user.id,
      expiresAt: tokens.refreshExpiresAt,
    });
  });

  res.json({
    user: toPublicUser(user),
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    verificationMode: EMAIL_VERIFICATION_MODE,
  });
});

app.post('/api/auth/refresh', async (req, res) => {
  const refreshToken = String(req.body?.refreshToken || '');
  if (!refreshToken) {
    return res.status(400).json({ message: 'Відсутній refreshToken.' });
  }

  const now = Date.now();
  const db = await readDb();
  const record = db.refreshTokens.find((item) => item.token === refreshToken);

  if (!record || record.expiresAt <= now) {
    if (record) {
      await updateDb((draft) => {
        draft.refreshTokens = draft.refreshTokens.filter((item) => item.token !== refreshToken);
      });
    }
    return res.status(401).json({ message: 'Refresh токен недійсний.' });
  }

  const user = db.users.find((u) => u.id === record.userId);
  if (!user) {
    return res.status(401).json({ message: 'Користувача не знайдено.' });
  }

  const previousAccessToken = extractBearerToken(req);
  if (previousAccessToken) {
    sessions.delete(previousAccessToken);
  }

  const tokens = issueTokens(user);
  await updateDb((draft) => {
    draft.refreshTokens = draft.refreshTokens.filter(
      (item) => item.token !== refreshToken && item.expiresAt > now
    );
    draft.refreshTokens.push({
      token: tokens.refreshToken,
      userId: user.id,
      expiresAt: tokens.refreshExpiresAt,
    });
  });

  res.json({
    user: toPublicUser(user),
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
  });
});

app.post('/api/auth/logout', async (req, res) => {
  const accessToken = extractBearerToken(req);
  if (accessToken) {
    sessions.delete(accessToken);
  }

  const refreshToken = String(req.body?.refreshToken || '');
  if (refreshToken) {
    await updateDb((draft) => {
      draft.refreshTokens = draft.refreshTokens.filter((item) => item.token !== refreshToken);
    });
  }

  res.json({ ok: true });
});

app.get('/api/profile', verifyAccessToken, (req, res) => {
  res.json({ user: toPublicUser(req.user) });
});

app.patch('/api/profile', verifyAccessToken, async (req, res) => {
  const firstName = String(req.body?.firstName || '').trim();
  const lastName = String(req.body?.lastName || '').trim();
  const birthDate = req.body?.birthDate ? String(req.body.birthDate).trim() : undefined;
  const bio = req.body?.bio !== undefined ? String(req.body.bio).trim() : undefined;

  if (!firstName) {
    return res.status(400).json({ message: 'Ім’я обов’язкове.' });
  }

  let updatedPublicUser = null;
  await updateDb((draft) => {
    const target = draft.users.find((u) => u.id === req.user.id);
    if (!target) return;
    target.firstName = firstName;
    target.lastName = lastName || undefined;
    target.name = [firstName, lastName].filter(Boolean).join(' ');
    if (birthDate !== undefined) target.birthDate = birthDate || undefined;
    if (bio !== undefined) target.bio = bio;
    updatedPublicUser = toPublicUser(target);
  });

  res.json({ user: updatedPublicUser });
});

app.patch('/api/profile/password', verifyAccessToken, async (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');

  const storedSecret = req.user.passwordHash ?? req.user.password ?? '';
  if (!verifyPassword(currentPassword, storedSecret).valid) {
    return res.status(400).json({ message: 'Невірний поточний пароль.' });
  }
  if (newPassword.length < 6) {
    return res.status(400).json({ message: 'Новий пароль має бути від 6 символів.' });
  }

  await updateDb((draft) => {
    const target = draft.users.find((u) => u.id === req.user.id);
    if (target) {
      target.passwordHash = hashPassword(newPassword);
      delete target.password;
    }
  });

  res.json({ ok: true });
});

app.get(
  '/api/admin/users',
  verifyAccessToken,
  requireRole('admin', 'developer'),
  async (_req, res) => {
    const db = await readDb();
    res.json({
      users: db.users.map(toPublicUser),
    });
  }
);

app.patch(
  '/api/admin/users/:id/role',
  verifyAccessToken,
  requireRole('admin', 'developer'),
  async (req, res) => {
    const role = String(req.body?.role || '');
    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ message: 'Недопустима роль.' });
    }

    if (role === 'developer' && req.user.role !== 'developer') {
      return res.status(403).json({ message: 'Лише розробник може призначати роль developer.' });
    }

    let updatedUser = null;
    await updateDb((draft) => {
      const target = draft.users.find((u) => u.id === req.params.id);
      if (target) {
        target.role = role;
        updatedUser = toPublicUser(target);
      }
    });

    if (!updatedUser) {
      return res.status(404).json({ message: 'Користувача не знайдено.' });
    }

    res.json({ user: updatedUser });
  }
);

app.listen(PORT, () => {
  console.log(
    `API server running on http://localhost:${PORT} (email verification: ${EMAIL_VERIFICATION_MODE})`
  );
});
