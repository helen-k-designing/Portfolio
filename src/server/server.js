import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_PATH = path.join(__dirname, 'db.json');
const PORT = process.env.PORT || 3000;

const ALLOWED_ROLES = ['user', 'admin', 'developer'];
const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OTP_TTL_MS = 15 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 60 * 1000;

const app = express();
app.use(cors());
app.use(express.json());

const sessions = new Map();
let writeQueue = Promise.resolve();
let cachedTransporter = null;

async function readDb() {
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
  const { password, ...safeUser } = user;
  return {
    ...safeUser,
    emailVerified: safeUser.emailVerified !== false,
  };
}

function generateOtpCode() {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

function hashOtp(email, code, salt) {
  return crypto
    .createHash('sha256')
    .update(`${email.toLowerCase()}:${code}:${salt}`)
    .digest('hex');
}

async function getMailTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  try {
    const nodemailerModule = await import('nodemailer');
    const nodemailer = nodemailerModule.default ?? nodemailerModule;
    cachedTransporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    return cachedTransporter;
  } catch {
    console.warn('[MAIL] nodemailer не встановлено — використовується консольний fallback.');
    return null;
  }
}

async function sendVerificationOtpEmail(email, name, otpCode) {
  console.log(`[OTP] Verification code for ${email}: ${otpCode}`);

  const transporter = await getMailTransporter();
  if (!transporter) {
    return { delivered: false, channel: 'console' };
  }

  const from = process.env.MAIL_FROM || process.env.SMTP_USER;

  await transporter.sendMail({
    from,
    to: email,
    subject: 'Код підтвердження email — Helen K Designing',
    text: `Вітаємо, ${name}! Ваш код підтвердження: ${otpCode}. Він дійсний 15 хвилин.`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #23133d;">
        <h2 style="margin: 0 0 12px;">Підтвердження email</h2>
        <p>Вітаємо, <strong>${name}</strong>!</p>
        <p>Ваш 6-значний код підтвердження:</p>
        <div style="font-size: 28px; font-weight: 700; letter-spacing: 6px; margin: 16px 0;">
          ${otpCode}
        </div>
        <p style="font-size: 13px; color: #555;">Код дійсний 15 хвилин.</p>
      </div>
    `,
  });

  return { delivered: true, channel: 'smtp' };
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

app.get('/api/posts', async (_req, res) => {
  const db = await readDb();
  res.json(db.posts || []);
});

app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (!name || !email || password.length < 4) {
    return res.status(400).json({ message: 'Некоректні дані реєстрації.' });
  }

  const db = await readDb();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    return res.status(409).json({ message: 'Email уже зайнятий.' });
  }

  const parts = name.split(/\s+/);
  const newUser = {
    id: `u_${Date.now()}`,
    name,
    firstName: parts[0] || name,
    lastName: parts.slice(1).join(' ') || undefined,
    email,
    password,
    role: 'user',
    emailVerified: false,
    bio: '',
  };

  const otpCode = generateOtpCode();
  const salt = crypto.randomBytes(16).toString('hex');
  const now = Date.now();

  await updateDb((draft) => {
    draft.users.push(newUser);
    draft.emailVerifications = draft.emailVerifications.filter(
      (item) => item.email !== email
    );
    draft.emailVerifications.push({
      email,
      salt,
      codeHash: hashOtp(email, otpCode, salt),
      expiresAt: now + OTP_TTL_MS,
      attempts: 0,
      resendAvailableAt: now + OTP_RESEND_COOLDOWN_MS,
    });
  });

  let mailStatus = { delivered: false, channel: 'console' };
  try {
    mailStatus = await sendVerificationOtpEmail(email, name, otpCode);
  } catch (err) {
    console.error('[MAIL] Помилка надсилання OTP:', err);
  }

  res.status(202).json({
    requiresEmailVerification: true,
    email,
    message: mailStatus.delivered
      ? 'Код підтвердження надіслано на вашу пошту.'
      : 'SMTP не налаштовано — код виведено в консоль сервера.',
    ...(process.env.NODE_ENV !== 'production' ? { debugOtp: otpCode } : {}),
  });
});

app.post('/api/auth/verify-email', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const code = String(req.body?.code || '').trim();

  if (!email || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ message: 'Введіть коректний 6-значний код.' });
  }

  const now = Date.now();
  const db = await readDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user) {
    return res.status(404).json({ message: 'Користувача не знайдено.' });
  }

  const record = db.emailVerifications.find((item) => item.email === email);
  if (!record) {
    return res.status(400).json({ message: 'Код не знайдено. Запитайте новий код.' });
  }

  if (record.expiresAt <= now) {
    await updateDb((draft) => {
      draft.emailVerifications = draft.emailVerifications.filter(
        (item) => item.email !== email
      );
    });
    return res.status(400).json({ message: 'Термін дії коду минув. Запитайте новий.' });
  }

  if (record.attempts >= OTP_MAX_ATTEMPTS) {
    return res
      .status(429)
      .json({ message: 'Перевищено ліміт спроб. Запитайте новий код.' });
  }

  const incomingHash = hashOtp(email, code, record.salt);
  const incomingBuf = Buffer.from(incomingHash, 'hex');
  const expectedBuf = Buffer.from(record.codeHash, 'hex');
  const isMatch =
    incomingBuf.length === expectedBuf.length &&
    crypto.timingSafeEqual(incomingBuf, expectedBuf);

  if (!isMatch) {
    await updateDb((draft) => {
      const target = draft.emailVerifications.find((item) => item.email === email);
      if (target) target.attempts += 1;
    });
    return res.status(400).json({ message: 'Невірний код підтвердження.' });
  }

  const tokens = issueTokens(user);
  let verifiedPublicUser = null;

  await updateDb((draft) => {
    const targetUser = draft.users.find((u) => u.id === user.id);
    if (targetUser) {
      targetUser.emailVerified = true;
      verifiedPublicUser = toPublicUser(targetUser);
    }
    draft.emailVerifications = draft.emailVerifications.filter(
      (item) => item.email !== email
    );
    draft.refreshTokens = draft.refreshTokens.filter((item) => item.expiresAt > now);
    draft.refreshTokens.push({
      token: tokens.refreshToken,
      userId: user.id,
      expiresAt: tokens.refreshExpiresAt,
    });
  });

  res.json({
    user: verifiedPublicUser ?? toPublicUser({ ...user, emailVerified: true }),
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
  });
});

app.post('/api/auth/resend-verification', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!email) {
    return res.status(400).json({ message: 'Вкажіть email.' });
  }

  const now = Date.now();
  const db = await readDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user) {
    return res.status(404).json({ message: 'Користувача не знайдено.' });
  }

  if (user.emailVerified !== false) {
    return res.status(400).json({ message: 'Email уже підтверджено.' });
  }

  const existing = db.emailVerifications.find((item) => item.email === email);
  if (existing && existing.resendAvailableAt > now) {
    const waitSeconds = Math.ceil((existing.resendAvailableAt - now) / 1000);
    return res
      .status(429)
      .json({ message: `Зачекайте ${waitSeconds}с перед повторною надсилкою.` });
  }

  const otpCode = generateOtpCode();
  const salt = crypto.randomBytes(16).toString('hex');

  await updateDb((draft) => {
    draft.emailVerifications = draft.emailVerifications.filter(
      (item) => item.email !== email
    );
    draft.emailVerifications.push({
      email,
      salt,
      codeHash: hashOtp(email, otpCode, salt),
      expiresAt: now + OTP_TTL_MS,
      attempts: 0,
      resendAvailableAt: now + OTP_RESEND_COOLDOWN_MS,
    });
  });

  let mailStatus = { delivered: false, channel: 'console' };
  try {
    mailStatus = await sendVerificationOtpEmail(email, user.name || email, otpCode);
  } catch (err) {
    console.error('[MAIL] Помилка повторного надсилання OTP:', err);
  }

  res.json({
    ok: true,
    message: mailStatus.delivered
      ? 'Новий код надіслано.'
      : 'SMTP не налаштовано — новий код виведено в консоль сервера.',
    ...(process.env.NODE_ENV !== 'production' ? { debugOtp: otpCode } : {}),
  });
});

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  const db = await readDb();
  const user = db.users.find(
    (u) => u.email.toLowerCase() === email && u.password === password
  );

  if (!user) {
    return res.status(401).json({ message: 'Невірний email або пароль.' });
  }

  if (user.emailVerified === false) {
    return res.status(403).json({
      code: 'EMAIL_NOT_VERIFIED',
      email: user.email,
      message: 'Підтвердіть email перед входом.',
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

  if (req.user.password !== currentPassword) {
    return res.status(400).json({ message: 'Невірний поточний пароль.' });
  }
  if (newPassword.length < 4) {
    return res.status(400).json({ message: 'Новий пароль має бути від 4 символів.' });
  }

  await updateDb((draft) => {
    const target = draft.users.find((u) => u.id === req.user.id);
    if (target) target.password = newPassword;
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
  console.log(`API server running on http://localhost:${PORT}`);
});
