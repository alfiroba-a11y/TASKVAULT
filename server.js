import { createServer } from 'node:http';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };
let mongoose = null, Payment = null, User = null, Video = null, Withdrawal = null, PlatformSetting = null, Notification = null, SupportMessage = null, databaseReady = false, databaseError = 'MongoDB is not configured.';
let cachedPlatformSettings = { launchDate: '2027-03-27', depositsOpen: true };
try {
  ({ default: mongoose } = await import('mongoose'));
  const paymentSchema = new mongoose.Schema({
    reference: { type: String, required: true, unique: true, index: true }, amount: { type: Number, required: true },
    phoneLast4: String, status: { type: String, required: true, index: true }, createdAt: { type: Date, default: Date.now },
    checkoutId: String, merchantRequestId: String, customerMessage: String, failure: String, receipt: String, paidAt: Date
  }, { collection: 'payments', versionKey: false });
  Payment = mongoose.model('PayQuarryPayment', paymentSchema);
  const userSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true }, username: { type: String, lowercase: true, trim: true, index: { unique: true, sparse: true } }, email: { type: String, required: true, unique: true, lowercase: true, trim: true }, profilePhoto: String, profilePhotoUpdatedAt: Date,
    passwordSalt: { type: String, required: true }, passwordHash: { type: String, required: true }, referralCode: { type: String, required: true, unique: true },
    referredBy: String, status: { type: String, default: 'Active' }, humanVerified: { type: Boolean, default: false }, humanVerifiedAt: Date, kycName: String, kycStatus: { type: String, default: 'Not submitted' }, kycSubmittedAt: Date, kycPassedAt: Date, kycRewardedAt: Date, kycFront: mongoose.Schema.Types.Mixed, kycBack: mongoose.Schema.Types.Mixed, kycFace: mongoose.Schema.Types.Mixed, kycFrontUploaded: { type: Boolean, default: false }, kycBackUploaded: { type: Boolean, default: false }, kycFaceUploaded: { type: Boolean, default: false }, balance: { type: Number, default: 0 }, earned: { type: Number, default: 0 }, walletMethod: String, walletAddress: String, walletOwnerName: String,
    points: { type: Number, default: 100 }, streak: { type: Number, default: 0 }, checkinDate: String, referrals: { type: Number, default: 0 },
    completedTasks: { type: [String], default: [] }, taskAttempts: { type: [{ taskId: String, attemptId: String, startedAt: Date, expiresAt: Date, expected: String }], default: [] }, completedVideos: { type: [String], default: [] }, completedQuizzes: { type: [String], default: [] }, shareDate: String,
    activity: { type: [mongoose.Schema.Types.Mixed], default: [{ icon: '🎉', title: 'Welcome to PayQuarry', meta: 'Just now', amount: '+ 100 points' }] },
    createdAt: { type: Date, default: Date.now }
  }, { collection: 'members', versionKey: false });
  User = mongoose.model('PayQuarryMember', userSchema);
  const videoSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true }, description: { type: String, default: '' }, videoUrl: { type: String, required: true }, category: { type: String, default: 'Entertainment' }, provider: { type: String, default: 'file' },
    watchReward: { type: Number, required: true, min: 0 }, quizReward: { type: Number, default: 0, min: 0 },
    questions: { type: [{ prompt: String, answer: String }], default: [] }, status: { type: String, default: 'Draft' }, createdAt: { type: Date, default: Date.now }
  }, { collection: 'videos', versionKey: false });
  Video = mongoose.model('PayQuarryVideo', videoSchema);
  const withdrawalSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true }, memberName: String, kycName: String, walletOwnerName: String, method: String, destination: String,
    amount: Number, grossAmount: Number, feeAmount: Number, status: { type: String, default: 'Pending', index: true }, createdAt: { type: Date, default: Date.now }, processedAt: Date
  }, { collection: 'withdrawals', versionKey: false });
  Withdrawal = mongoose.model('PayQuarryWithdrawal', withdrawalSchema);
  const platformSettingSchema = new mongoose.Schema({ key: { type: String, required: true, unique: true }, launchDate: { type: String, required: true }, depositsOpen: { type: Boolean, default: true } }, { collection: 'platform_settings', versionKey: false });
  PlatformSetting = mongoose.model('PayQuarryPlatformSetting', platformSettingSchema);
  const notificationSchema = new mongoose.Schema({ title: { type: String, required: true }, message: { type: String, required: true }, source: { type: String, default: 'PayQuarry' }, readBy: { type: [mongoose.Schema.Types.ObjectId], default: [] }, createdAt: { type: Date, default: Date.now, index: true } }, { collection: 'taskvault_notifications', versionKey: false });
  Notification = mongoose.model('PayQuarryNotification', notificationSchema);
  const supportAttachmentSchema = new mongoose.Schema({ name: String, type: String, size: Number, data: String }, { _id: false });
  const supportMessageSchema = new mongoose.Schema({ memberId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true }, memberName: String, sender: { type: String, enum: ['member', 'support'], required: true }, message: { type: String, default: '' }, attachments: { type: [supportAttachmentSchema], default: [] }, createdAt: { type: Date, default: Date.now, index: true } }, { collection: 'taskvault_support_messages', versionKey: false });
  SupportMessage = mongoose.model('PayQuarrySupportMessage', supportMessageSchema);
  mongoose.connection.on('connected', () => { databaseReady = true; databaseError = null; console.log(`MongoDB connected (${process.env.MONGO_DB_NAME || 'task_vault'})`); });
  mongoose.connection.on('disconnected', () => { databaseReady = false; databaseError = 'MongoDB disconnected.'; console.warn(databaseError); });
  mongoose.connection.on('error', error => { databaseReady = false; databaseError = error.message; console.error('MongoDB connection error:', error.message); });
  if (process.env.MONGO_URI) connectMongo();
  else console.warn('MONGO_URI is not set. Starting in degraded mode; payment persistence is disabled.');
} catch (error) {
  databaseError = `MongoDB driver unavailable: ${error.message}`;
  console.error(`${databaseError} App will start in degraded mode; payment persistence is disabled.`);
}
async function connectMongo() {
  if (!mongoose || !process.env.MONGO_URI || mongoose.connection.readyState !== 0) return;
  try {
    await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.MONGO_DB_NAME || 'task_vault', serverSelectionTimeoutMS: 8000 });
    databaseReady = true; databaseError = null;
  } catch (error) {
    databaseReady = false; databaseError = error.message;
    console.error('MongoDB unavailable; keeping the web app online in degraded mode:', error.message);
  }
}
const reconnectTimer = setInterval(() => { if (mongoose && !databaseReady && mongoose.connection.readyState === 0) connectMongo(); }, 30000);
reconnectTimer.unref();
function json(res, status, body) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); }
function requireDatabase(res) { if (databaseReady && Payment) return true; json(res, 503, { error: 'Payment data is temporarily unavailable. The app is online and will retry MongoDB.', detail: databaseError }); return false; }
function requireModels(res, model) { if (databaseReady && model) return true; json(res, 503, { error: 'Account and rewards data are temporarily unavailable. Please try again shortly.' }); return false; }
let sessionSecretPersistent = Boolean(process.env.SESSION_SECRET?.trim());
async function loadSessionSecret() {
  if (sessionSecretPersistent) return process.env.SESSION_SECRET.trim();
  const secretPath = join(process.env.DATA_DIR || join(root, 'data'), '.payquarry-session-secret');
  try {
    await mkdir(dirname(secretPath), { recursive: true });
    try {
      const stored = (await readFile(secretPath, 'utf8')).trim();
      if (stored.length >= 32) { sessionSecretPersistent = true; return stored; }
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const generated = randomBytes(48).toString('hex');
    try { await writeFile(secretPath, generated, { flag: 'wx', mode: 0o600 }); sessionSecretPersistent = true; return generated; }
    catch (error) {
      if (error.code === 'EEXIST') { const stored = (await readFile(secretPath, 'utf8')).trim(); if (stored.length >= 32) { sessionSecretPersistent = true; return stored; } }
      throw error;
    }
  } catch (error) {
    console.warn(`Could not persist the PayQuarry session key in DATA_DIR: ${error.message}`);
    return randomBytes(48).toString('hex');
  }
}
const sessionSecret = await loadSessionSecret();
// KYC images are encrypted before MongoDB storage using a key derived from the persistent session secret.
// Keep SESSION_SECRET stable across deployments to retain access to pending identity submissions.
const kycEncryptionKey = createHash('sha256').update('TaskVault KYC image encryption v1:').update(sessionSecret).digest();
function encryptKycImage(dataUrl) {
  const match = String(dataUrl || '').match(/^data:image\/jpeg;base64,([a-z\d+/=]+)$/i);
  if (!match) throw new Error('Upload the front and back as JPEG images.');
  const bytes = Buffer.from(match[1], 'base64');
  if (!bytes.length || bytes.length > 1024 * 1024) throw new Error('Each ID image must be 1 MB or smaller after compression.');
  const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', kycEncryptionKey, iv), ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return { iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), ciphertext: ciphertext.toString('base64'), mime: 'image/jpeg' };
}
function decryptKycImage(image) {
  if (!image?.iv || !image?.tag || !image?.ciphertext) throw new Error('This account has no stored ID image.');
  const decipher = createDecipheriv('aes-256-gcm', kycEncryptionKey, Buffer.from(image.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(image.tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(image.ciphertext, 'base64')), decipher.final()]);
}
function signedToken(data) { const payload = Buffer.from(JSON.stringify(data)).toString('base64url'); return `${payload}.${createHmac('sha256', sessionSecret).update(payload).digest('base64url')}`; }
function readToken(req, cookieName) {
  const raw = (req.headers.cookie || '').split(';').map(x => x.trim()).find(x => x.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!raw) return null;
  const [payload, signature] = decodeURIComponent(raw).split('.'); if (!payload || !signature) return null;
  const expected = createHmac('sha256', sessionSecret).update(payload).digest(); let got;
  try { got = Buffer.from(signature, 'base64url'); } catch { return null; }
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  try { const data = JSON.parse(Buffer.from(payload, 'base64url').toString()); return data.exp > Date.now() ? data : null; } catch { return null; }
}
function requestIsSecure(req) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return forwardedProto === 'https' || Boolean(req.socket.encrypted);
}
function setSession(res, req, name, data) {
  const secure = requestIsSecure(req);
  res.setHeader('Set-Cookie', `${name}=${encodeURIComponent(signedToken({ ...data, exp: Date.now() + 1000 * 60 * 60 * 24 * 14 }))}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1209600${secure ? '; Secure' : ''}`);
}
function clearSession(res, req, name) { const secure = requestIsSecure(req); res.setHeader('Set-Cookie', `${name}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? '; Secure' : ''}`); }
const categories = ['Survey', 'Discovery', 'Lifestyle', 'Shopping', 'Learning', 'Academic', 'AI Training', 'Entertainment', 'Community', 'Technology', 'Travel', 'Food'];
const taskTitles = [
  'Explore a new mobile wallet','Tell us your weekend plans','Discover a local coffee brand','Try a short product finder','Share your streaming picks','Explore a greener commute','Vote on a new app feature','Browse a home essentials collection','Complete a five question survey','Discover a new music playlist',
  'Compare two everyday products','Tell us how you shop online','Explore a digital learning app','Choose your favorite snack','Try a quick travel quiz','Review a new landing page','Share your favorite local spots','Discover a wellness routine','Explore a new budgeting tip','Choose the best package design',
  'Tell us about your morning routine','Browse a curated book list','Try a three minute knowledge quiz','Discover a new food delivery idea','Vote for a community event','Explore a mobile network offer','Choose your preferred checkout','Tell us your home style','Try a product matching quiz','Discover a local fashion label',
  'Explore a new fitness feature','Share your favorite podcasts','Browse a digital savings guide','Choose a travel destination','Tell us what matters in a phone','Discover an eco friendly product','Try a quick brand recall quiz','Explore a local business directory','Choose your ideal work setup','Share your cooking preferences',
  'Browse a curated gift guide','Explore a new calendar app','Tell us your preferred payment method','Choose a weekend activity','Discover a home care product','Try a short language challenge','Vote on a new delivery option','Explore a personal finance article','Share your favorite sports','Choose a new design concept',
  'Discover a simple skincare routine','Browse a local events page','Try a five minute market survey','Explore a useful productivity tip','Choose your preferred travel bag','Tell us about your shopping habits','Discover a new recipe collection','Vote on a mobile app layout','Explore a community learning group','Share what makes an ad memorable',
  'Find a product in a digital catalog','Explore a neighborhood service','Tell us what you value in a bank','Choose a home office upgrade','Try a quick entertainment poll','Discover a local restaurant menu','Share your reading preferences','Explore a digital safety checklist','Choose your favorite product color','Complete a short customer experience survey',
  'Explore a new fitness tracker','Choose a favorite learning topic','Review a travel essentials list','Discover a local savings offer','Try a quick digital skills quiz','Share your preferred music app','Browse a sustainable home guide','Compare two meal delivery ideas','Vote on a new community feature','Explore a small business spotlight'
];
const TASKS = []; // Only admin-published videos are available as earnable tasks.
const nairobiDate = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
function publicMember(user) { return { id: user._id, name: user.kycName || user.name, username: user.username || '', email: user.email, hasProfilePhoto: Boolean(user.profilePhoto), profilePhotoUpdatedAt: user.profilePhotoUpdatedAt || null, status: user.status, humanVerified: Boolean(user.humanVerified || user.kycStatus === 'Passed'), kycName: user.kycName || '', kycStatus: user.kycStatus || 'Not submitted', kycSubmittedAt: user.kycSubmittedAt || null, kycPassedAt: user.kycPassedAt || null, kycRewarded: Boolean(user.kycRewardedAt), hasKycFront: Boolean(user.kycFrontUploaded || user.kycFront?.ciphertext), hasKycBack: Boolean(user.kycBackUploaded || user.kycBack?.ciphertext), hasKycFace: Boolean(user.kycFaceUploaded || user.kycFace?.ciphertext), createdAt: user.createdAt, balance: user.balance, earned: user.earned, walletMethod: user.walletMethod || '', walletAddress: user.walletAddress || '', walletOwnerName: user.walletOwnerName || '', points: user.points, streak: user.streak, referrals: user.referrals, referralCode: user.referralCode, checkinDate: user.checkinDate || null, completedTasks: user.completedTasks, completedVideos: user.completedVideos, completedQuizzes: user.completedQuizzes, activity: user.activity.slice(-20).reverse() }; }
async function getPlatformSettings() {
  if (!databaseReady || !PlatformSetting) return { ...cachedPlatformSettings };
  const saved = await PlatformSetting.findOne({ key: 'global' }).lean();
  if (saved) {
    const today = nairobiDate(), launchDate = saved.launchDate === '2027-02-26' || saved.launchDate < today ? '2027-03-27' : saved.launchDate;
    if (launchDate !== saved.launchDate) await PlatformSetting.updateOne({ _id: saved._id }, { $set: { launchDate } });
    cachedPlatformSettings = { launchDate, depositsOpen: saved.depositsOpen !== false };
  }
  return { ...cachedPlatformSettings };
}
function requireHuman(user, res) {
  if (user.kycStatus === 'Passed') return true;
  json(res, 403, { error: 'Identity review is still pending. Earning features unlock after KYC approval.' }); return false;
}
const money = n => `$${Number(n).toFixed(2)}`;
const normalizeName = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();
function award(user, amount, points, icon, title) { user.balance = Number((user.balance + amount).toFixed(2)); user.earned = Number((user.earned + amount).toFixed(2)); user.points += points; user.activity.push({ icon, title, meta: 'Just now', createdAt: new Date().toISOString(), amount: `+ ${amount ? money(amount) : `${points} points`}` }); user.activity = user.activity.slice(-30); }
async function body(req, max = 10000) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > max) throw new Error('Request too large'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
function supportPayload(input) {
  const message = String(input.message || '').trim().slice(0, 3000), source = Array.isArray(input.attachments) ? input.attachments.slice(0, 4) : [];
  if (!message && !source.length) throw new Error('Write a message or attach a file.');
  const allowed = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/plain']); let total = 0;
  const attachments = source.map(file => {
    const name = String(file.name || 'attachment').replace(/[\\/\x00-\x1f]/g, '_').slice(0, 120), type = String(file.type || '').toLowerCase(), match = String(file.data || '').match(/^data:([\w.+-]+\/[\w.+-]+);base64,([a-z\d+/=]+)$/i);
    if (!allowed.has(type) || !match || match[1].toLowerCase() !== type) throw new Error('Attach a JPG, PNG, WEBP, PDF, or text file.');
    const bytes = Buffer.from(match[2], 'base64'); if (!bytes.length || bytes.length > 2 * 1024 * 1024) throw new Error('Each attachment must be 2 MB or smaller.');
    total += bytes.length; if (total > 5 * 1024 * 1024) throw new Error('Attachments must total 5 MB or less.');
    return { name, type, size: bytes.length, data: match[0] };
  });
  return { message, attachments };
}
function normalizePhone(input) {
  let p = String(input || '').replace(/[\s()+-]/g, '');
  if (p.startsWith('0')) p = `254${p.slice(1)}`;
  if (p.startsWith('7') || p.startsWith('1')) p = `254${p}`;
  return /^254[17]\d{8}$/.test(p) ? p : null;
}
const limits = new Map();
function limited(ip) {
  const now = Date.now(), old = limits.get(ip) || { at: now, count: 0 };
  if (now - old.at > 60000) { old.at = now; old.count = 0; }
  old.count++; limits.set(ip, old); return old.count > 5;
}
async function initiatePrompt({ amount, phone, reference }) {
  const callback = String(process.env.HASHPAY_WEBHOOK_URL || `${process.env.PUBLIC_BASE_URL || ''}/webhooks/hashpay`).replace(/\/$/, '');
  const response = await fetch('https://api.hashback.co.ke/initiatestk', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: process.env.HASHPAY_API_KEY, account_id: process.env.HASHPAY_ACCOUNT_ID, amount: String(amount), msisdn: phone, reference, ...(callback ? { callback_webhook: callback } : {}) }),
    signal: AbortSignal.timeout(20000)
  });
  const result = await response.json().catch(() => ({}));
  const accepted = result.success === true || result.success === 'true' || String(result.ResponseCode) === '0';
  if (!response.ok || !accepted) throw new Error(String(result.message || result.ResponseDescription || 'The payment request was not accepted.').replace(/hashpay/ig, 'PayQuarry'));
  return result;
}
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const publicBaseUrl = process.env.PUBLIC_BASE_URL || '';
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (publicBaseUrl.startsWith('https://') && forwardedProto === 'http' && !['localhost', '127.0.0.1'].includes(url.hostname) && url.pathname !== '/health' && (req.method === 'GET' || req.method === 'HEAD')) {
      const secureUrl = new URL(req.url, publicBaseUrl);
      res.writeHead(308, { Location: secureUrl.toString(), 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (req.method === 'GET' && url.pathname === '/api/platform-settings') return json(res, 200, await getPlatformSettings());
    if (req.method === 'GET' && url.pathname === '/api/tasks') {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to view member tasks.' });
      if (!requireHuman(user, res)) return;
      return json(res, 200, TASKS);
    }
    if (req.method === 'GET' && url.pathname === '/api/notifications') {
      if (!requireModels(res, Notification) || !User) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to view notifications.' });
      const items = await Notification.find({}).sort({ createdAt: -1 }).lean();
      const mapped = items.map(item => ({ id: String(item._id), title: item.title, message: item.message, from: 'PayQuarry', createdAt: item.createdAt, read: (item.readBy || []).some(id => String(id) === String(user._id)) }));
      return json(res, 200, { items: mapped, unreadCount: mapped.filter(item => !item.read).length });
    }
    const notificationRead = url.pathname.match(/^\/api\/notifications\/([\w-]+)\/read$/);
    if (req.method === 'PATCH' && notificationRead) {
      if (!requireModels(res, Notification) || !User) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to update notifications.' });
      await Notification.updateOne({ _id: notificationRead[1] }, { $addToSet: { readBy: user._id } });
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/support/messages') {
      if (!requireModels(res, SupportMessage) || !User) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to contact PayQuarry support.' });
      return json(res, 200, await SupportMessage.find({ memberId: user._id }).sort({ createdAt: 1 }).limit(100).lean());
    }
    if (req.method === 'POST' && url.pathname === '/api/support/messages') {
      if (!requireModels(res, SupportMessage) || !User) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to contact PayQuarry support.' });
      const input = JSON.parse((await body(req, 8 * 1024 * 1024)).toString('utf8')), content = supportPayload(input);
      const created = await SupportMessage.create({ memberId: user._id, memberName: user.name, sender: 'member', ...content });
      return json(res, 201, created);
    }
    if (req.method === 'GET' && url.pathname === '/api/auth/me') {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'); const user = token?.uid ? await User.findById(token.uid) : null;
      return json(res, 200, { user: user && user.status === 'Active' ? publicMember(user) : null });
    }
    if (req.method === 'POST' && url.pathname === '/api/profile/kyc') {
      if (!requireModels(res, User)) return;
      if (!sessionSecretPersistent) return json(res, 503, { error: 'Secure KYC storage is unavailable. Configure SESSION_SECRET or a writable persistent DATA_DIR.' });
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to submit KYC.' });
      if (user.kycStatus === 'Passed' || (user.kycStatus === 'Pending' && user.kycFront?.ciphertext && user.kycBack?.ciphertext && user.kycFace?.ciphertext)) return json(res, 409, { error: 'Your KYC submission is locked while it is under review or after it has passed.' });
      const input = JSON.parse((await body(req, 5 * 1024 * 1024)).toString('utf8')), kycName = String(input.kycName || '').trim().replace(/\s+/g, ' ').slice(0, 120);
      if (kycName.length < 2) return json(res, 400, { error: 'Enter your full legal name for KYC review.' });
      try { user.kycFront = encryptKycImage(input.kycFront); user.kycBack = encryptKycImage(input.kycBack); user.kycFace = encryptKycImage(input.kycFace); }
      catch (error) { return json(res, 400, { error: error.message }); }
      user.kycName = kycName; user.kycFrontUploaded = true; user.kycBackUploaded = true; user.kycFaceUploaded = true; user.kycStatus = 'Pending'; user.kycSubmittedAt = new Date(); await user.save();
      return json(res, 200, { user: publicMember(user) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/signup') {
      if (!requireModels(res, User)) return;
      const input = JSON.parse((await body(req, 32 * 1024)).toString('utf8'));
      const email = String(input.email || '').trim().toLowerCase(), password = String(input.password || '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) return json(res, 400, { error: 'Enter a valid email and a password of at least 8 characters.' });
      if (await User.findOne({ email })) return json(res, 409, { error: 'An account with that email already exists. Sign in instead.' });
      const salt = randomBytes(16).toString('hex'), passwordHash = scryptSync(password, salt, 64).toString('hex');
      let referralCode = randomBytes(4).toString('hex').toUpperCase();
      while (await User.exists({ referralCode })) referralCode = randomBytes(4).toString('hex').toUpperCase();
      const refCode = String(input.referralCode || '').trim().toUpperCase();
      const user = await User.create({ name: 'Member', email, passwordSalt: salt, passwordHash, referralCode, kycStatus: 'Not submitted', balance: 0, earned: 0, points: 0, streak: 0, referrals: 0, activity: [] });
      const inviter = refCode ? await User.findOne({ referralCode: refCode, status: 'Active' }) : null;
      if (inviter && String(inviter._id) !== String(user._id)) {
        inviter.referrals++; award(inviter, 0.78, 78, '🤝', 'A new member joined through your invite'); await inviter.save();
        user.referredBy = inviter.referralCode; award(user, 0, 100, '🎉', 'Referral signup bonus'); await user.save();
      }
      setSession(res, req, 'tv_session', { uid: String(user._id) });
      return json(res, 201, { user: publicMember(user) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/login') {
      if (!requireModels(res, User)) return;
      const input = JSON.parse((await body(req)).toString('utf8')), email = String(input.email || '').trim().toLowerCase(), user = await User.findOne({ email });
      const hash = user ? scryptSync(String(input.password || ''), user.passwordSalt, 64) : Buffer.alloc(64);
      const expected = user ? Buffer.from(user.passwordHash, 'hex') : Buffer.alloc(64);
      if (!user || hash.length !== expected.length || !timingSafeEqual(hash, expected) || user.status !== 'Active') return json(res, 401, { error: 'Email or password is incorrect.' });
      setSession(res, req, 'tv_session', { uid: String(user._id) }); return json(res, 200, { user: publicMember(user) });
    }
    if (req.method === 'POST' && url.pathname === '/api/auth/logout') { clearSession(res, req, 'tv_session'); return json(res, 200, { ok: true }); }
    if (req.method === 'GET' && url.pathname === '/api/profile/photo') {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid).select('+profilePhoto') : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to view this profile photo.' });
      const match = String(user.profilePhoto || '').match(/^data:image\/jpeg;base64,([a-z\d+/=]+)$/i);
      if (!match) return json(res, 404, { error: 'No profile photo is set.' });
      const bytes = Buffer.from(match[1], 'base64'); res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Length': bytes.length }); return res.end(bytes);
    }
    if (req.method === 'PATCH' && url.pathname === '/api/profile') {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to update your profile.' });
      const input = JSON.parse((await body(req)).toString('utf8'));
      if (input.username !== undefined) {
        const username = String(input.username || '').trim().replace(/^@+/, '').toLowerCase();
        if (username && !/^[a-z0-9_.]{3,24}$/.test(username)) return json(res, 400, { error: 'Username must be 3–24 characters using letters, numbers, dots, or underscores.' });
        if (username && await User.exists({ username, _id: { $ne: user._id } })) return json(res, 409, { error: 'That username is already in use.' });
        user.username = username || undefined;
      }
      if (input.profilePhoto !== undefined) {
        const photo = String(input.profilePhoto || '');
        if (!photo) { user.profilePhoto = undefined; user.profilePhotoUpdatedAt = undefined; }
        else if (!/^data:image\/jpeg;base64,[a-z\d+/=]+$/i.test(photo) || photo.length > 520_000) return json(res, 400, { error: 'Choose a JPEG profile photo smaller than 380 KB.' });
        else { user.profilePhoto = photo; user.profilePhotoUpdatedAt = new Date(); }
      }
      if (input.newPassword) {
        const current = scryptSync(String(input.currentPassword || ''), user.passwordSalt, 64), expected = Buffer.from(user.passwordHash, 'hex');
        if (current.length !== expected.length || !timingSafeEqual(current, expected)) return json(res, 400, { error: 'Current password is incorrect.' });
        if (String(input.newPassword).length < 8) return json(res, 400, { error: 'New password must contain at least 8 characters.' });
        user.passwordSalt = randomBytes(16).toString('hex'); user.passwordHash = scryptSync(String(input.newPassword), user.passwordSalt, 64).toString('hex');
      }
      await user.save(); return json(res, 200, { user: publicMember(user) });
    }
    if (req.method === 'PATCH' && url.pathname === '/api/profile/wallet') {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to update your wallet.' });
      const input = JSON.parse((await body(req)).toString('utf8')), method = String(input.method || '').trim(), rawAddress = String(input.address || '').trim(), ownerName = String(input.ownerName || '').trim().replace(/\s+/g, ' ').slice(0, 120);
      if (!method && !rawAddress) { user.walletMethod = ''; user.walletAddress = ''; user.walletOwnerName = ''; await user.save(); return json(res, 200, { user: publicMember(user) }); }
      if (ownerName.length < 2) return json(res, 400, { error: 'Enter the payment method owner’s full name.' });
      if (user.kycStatus === 'Passed' && normalizeName(ownerName) !== normalizeName(user.kycName)) return json(res, 403, { error: 'The payment method owner name must match your KYC-verified legal name.' });
      if (method === 'M-Pesa') {
        const phone = normalizePhone(rawAddress); if (!phone) return json(res, 400, { error: 'Enter a valid Kenyan M-Pesa number.' });
        user.walletMethod = method; user.walletAddress = phone; user.walletOwnerName = ownerName;
      } else if (method === 'TRC20') {
        if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(rawAddress)) return json(res, 400, { error: 'Enter a valid TRC20 address beginning with T.' });
        user.walletMethod = method; user.walletAddress = rawAddress; user.walletOwnerName = ownerName;
      } else return json(res, 400, { error: 'Choose M-Pesa or TRC20.' });
      await user.save(); return json(res, 200, { user: publicMember(user) });
    }
    if (req.method === 'POST' && url.pathname === '/api/rewards/checkin') {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to claim your daily check-in.' });
      if (!requireHuman(user, res)) return;
      const today = nairobiDate(); if (user.checkinDate === today) return json(res, 409, { error: 'You have already checked in today.' });
      const yesterday = nairobiDate(new Date(Date.now() - 86400000)); user.streak = user.checkinDate === yesterday ? user.streak + 1 : 1; user.checkinDate = today;
      award(user, 0.10, 10, '📅', 'Daily check-in bonus'); await user.save(); return json(res, 200, { user: publicMember(user) });
    }
    if (req.method === 'POST' && url.pathname === '/api/rewards/share') {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to share and earn.' });
      if (!requireHuman(user, res)) return;
      const input = JSON.parse((await body(req)).toString('utf8')), network = String(input.network || '');
      if (!['WhatsApp', 'Facebook', 'Instagram'].includes(network)) return json(res, 400, { error: 'Choose a supported social network.' });
      const today = nairobiDate(); if (user.shareDate === today) return json(res, 409, { error: 'Your share reward has already been claimed today.' });
      user.shareDate = today; award(user, 0.20, 20, '↗️', `Shared on ${network}`); await user.save(); return json(res, 200, { user: publicMember(user) });
    }
    const taskStart = url.pathname.match(/^\/api\/rewards\/tasks\/([\w-]+)\/start$/);
    if (req.method === 'POST' && taskStart) {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to start this task.' });
      if (!requireHuman(user, res)) return;
      const task = TASKS.find(item => item.id === taskStart[1]); if (!task) return json(res, 404, { error: 'Task not found.' });
      if (user.completedTasks.includes(task.id)) return json(res, 409, { error: 'You have already completed this task.' });
      const attemptId = randomBytes(18).toString('hex'), startedAt = new Date(), expiresAt = new Date(startedAt.getTime() + 15 * 60 * 1000);
      user.taskAttempts = (user.taskAttempts || []).filter(attempt => attempt.taskId !== task.id && attempt.expiresAt > startedAt);
      user.taskAttempts.push({ taskId: task.id, attemptId, startedAt, expiresAt, expected: task.category });
      user.taskAttempts = user.taskAttempts.slice(-10); await user.save();
      const choices = [...new Set([task.category, categories[(categories.indexOf(task.category) + 2) % categories.length], categories[(categories.indexOf(task.category) + 5) % categories.length], categories[(categories.indexOf(task.category) + 7) % categories.length]])].sort(() => Math.random() - 0.5);
      return json(res, 200, { task, attemptId, minWaitSeconds: 10, question: 'Which category is shown for this activity?', choices });
    }
    const taskComplete = url.pathname.match(/^\/api\/rewards\/tasks\/([\w-]+)\/complete$/);
    if (req.method === 'POST' && taskComplete) {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to complete tasks.' });
      if (!requireHuman(user, res)) return;
      const task = TASKS.find(item => item.id === taskComplete[1]); if (!task) return json(res, 404, { error: 'Task not found.' });
      if (user.completedTasks.includes(task.id)) return json(res, 409, { error: 'You have already completed this task.' });
      const input = JSON.parse((await body(req)).toString('utf8'));
      const attemptIndex = (user.taskAttempts || []).findIndex(attempt => attempt.taskId === task.id && attempt.attemptId === String(input.attemptId || ''));
      if (attemptIndex < 0) return json(res, 400, { error: 'Start the task before submitting your response.' });
      const attempt = user.taskAttempts[attemptIndex];
      if (attempt.expiresAt <= new Date()) { user.taskAttempts.splice(attemptIndex, 1); await user.save(); return json(res, 410, { error: 'This task session expired. Start it again.' }); }
      if (Date.now() - attempt.startedAt.getTime() < 10000) return json(res, 425, { error: 'Review the task for at least 10 seconds before answering.' });
      if (String(input.answer || '') !== attempt.expected) return json(res, 400, { error: 'That category does not match. Review the task and try again.' });
      user.taskAttempts.splice(attemptIndex, 1);
      user.completedTasks.push(task.id); award(user, task.amount, Math.round(task.amount * 100), task.icon, `Completed ${task.title}`); await user.save();
      return json(res, 200, { user: publicMember(user), task });
    }
    if (req.method === 'GET' && url.pathname === '/api/videos') {
      if (!requireModels(res, Video)) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to view member videos.' });
      if (!requireHuman(user, res)) return;
      const videos = await Video.find({ status: 'Live' }).sort({ createdAt: -1 }).lean();
      return json(res, 200, videos.map(({ questions, ...video }) => ({ ...video, questions: (questions || []).map(q => ({ prompt: q.prompt })) })));
    }
    if (req.method === 'POST' && /^\/api\/videos\/[\w-]+\/watched$/.test(url.pathname)) {
      if (!requireModels(res, User) || !Video) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to earn video rewards.' });
      if (!requireHuman(user, res)) return;
      const id = url.pathname.split('/')[3], video = await Video.findOne({ _id: id, status: 'Live' }); if (!video) return json(res, 404, { error: 'Video is no longer available.' });
      if (user.completedVideos.includes(id)) return json(res, 409, { error: 'This video was already completed.' });
      const input = JSON.parse((await body(req)).toString('utf8')), watched = Number(input.watchedSeconds), duration = Number(input.duration);
      if (!Number.isFinite(duration) || duration <= 0 || watched < duration * 0.98) return json(res, 400, { error: 'Watch the full video without skipping before claiming the reward.' });
      user.completedVideos.push(id); award(user, video.watchReward, Math.round(video.watchReward * 100), '🎬', `Watched ${video.title}`); await user.save(); return json(res, 200, { user: publicMember(user), quizAvailable: video.questions.length > 0 });
    }
    const quizRoute = url.pathname.match(/^\/api\/videos\/([\w-]+)\/quiz$/);
    if (req.method === 'POST' && quizRoute) {
      if (!requireModels(res, User) || !Video) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to answer video questions.' });
      if (!requireHuman(user, res)) return;
      const video = await Video.findOne({ _id: quizRoute[1], status: 'Live' }); if (!video) return json(res, 404, { error: 'Video not found.' });
      if (!user.completedVideos.includes(String(video._id))) return json(res, 403, { error: 'Watch the video first.' });
      if (user.completedQuizzes.includes(String(video._id))) return json(res, 409, { error: 'You have already completed this quiz.' });
      const input = JSON.parse((await body(req)).toString('utf8')), answers = Array.isArray(input.answers) ? input.answers : [];
      const norm = x => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (!video.questions.length || answers.length !== video.questions.length || !video.questions.every((q, i) => norm(answers[i]) === norm(q.answer))) return json(res, 400, { error: 'Some answers are not correct. Review the video and try again.' });
      user.completedQuizzes.push(String(video._id)); award(user, video.quizReward, Math.round(video.quizReward * 100), '🧠', `Passed the ${video.title} quiz`); await user.save(); return json(res, 200, { user: publicMember(user) });
    }
    if (req.method === 'POST' && url.pathname === '/api/withdrawals') {
      if (!requireModels(res, User) || !Withdrawal) return;
      const token = readToken(req, 'tv_session'), user = token?.uid ? await User.findById(token.uid) : null;
      if (!user || user.status !== 'Active') return json(res, 401, { error: 'Sign in to request a withdrawal.' });
      if (!requireHuman(user, res)) return;
      if (user.kycStatus !== 'Passed' || !user.kycName) return json(res, 403, { error: 'KYC must be reviewed and passed before a payment can be made.' });
      const settings = await getPlatformSettings();
      if (Date.now() < Date.parse(`${settings.launchDate}T00:00:00+03:00`)) return json(res, 403, { error: `Withdrawal requests open on ${settings.launchDate}.` });
      if (!user.walletMethod || !user.walletAddress) return json(res, 400, { error: 'Link a payout method in Wallets before requesting a withdrawal.' });
      if (!user.walletOwnerName || normalizeName(user.walletOwnerName) !== normalizeName(user.kycName)) return json(res, 403, { error: 'Payments are only sent to a payout method registered under the KYC-verified person’s name.' });
      const input = JSON.parse((await body(req)).toString('utf8')), grossAmount = Number(input.amount);
      if (!Number.isFinite(grossAmount) || grossAmount < 1 || grossAmount > user.balance) return json(res, 400, { error: 'Enter an amount between $1.00 and your available rewards.' });
      const feeAmount = Number((grossAmount * 0.30).toFixed(2)), amount = Number((grossAmount - feeAmount).toFixed(2));
      if (amount <= 0) return json(res, 400, { error: 'The payout after the disclosed fee must be greater than zero.' });
      user.balance = Number((user.balance - grossAmount).toFixed(2)); await user.save();
      const request = await Withdrawal.create({ userId: user._id, memberName: user.name, kycName: user.kycName, walletOwnerName: user.walletOwnerName, method: user.walletMethod, destination: user.walletAddress, grossAmount, feeAmount, amount, status: 'Pending' });
      return json(res, 201, { request, user: publicMember(user) });
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/session') return json(res, 200, { authenticated: Boolean(readToken(req, 'tv_admin')) });
    if (req.method === 'POST' && url.pathname === '/api/admin/login') {
      if (!process.env.ADMIN_PASSWORD) return json(res, 503, { error: 'Set ADMIN_PASSWORD in the deployment environment to enable the admin panel.' });
      const input = JSON.parse((await body(req)).toString('utf8')), got = Buffer.from(String(input.password || '')), expected = Buffer.from(process.env.ADMIN_PASSWORD);
      if (got.length !== expected.length || !timingSafeEqual(got, expected)) return json(res, 401, { error: 'Admin password is incorrect.' });
      setSession(res, req, 'tv_admin', { admin: true }); return json(res, 200, { authenticated: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/logout') { clearSession(res, req, 'tv_admin'); return json(res, 200, { ok: true }); }
    if (url.pathname.startsWith('/api/admin/') && !readToken(req, 'tv_admin')) return json(res, 401, { error: 'Admin sign-in required.' });
    const kycImageRoute = url.pathname.match(/^\/api\/admin\/users\/([\w-]+)\/kyc\/(front|back|face)$/);
    if (req.method === 'GET' && kycImageRoute) {
      if (!requireModels(res, User)) return;
      if (!sessionSecretPersistent) return json(res, 503, { error: 'Secure KYC storage is unavailable. Configure SESSION_SECRET or a writable persistent DATA_DIR.' });
      const field = `kyc${kycImageRoute[2][0].toUpperCase()}${kycImageRoute[2].slice(1)}`;
      const user = await User.findById(kycImageRoute[1]).select(`+${field}`);
      if (!user) return json(res, 404, { error: 'Member not found.' });
      try { const bytes = decryptKycImage(user[field]); res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff', 'Content-Length': bytes.length }); return res.end(bytes); }
      catch { return json(res, 404, { error: 'KYC image is missing or could not be decrypted. Check that SESSION_SECRET has not changed.' }); }
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/notifications') {
      if (!requireModels(res, Notification)) return;
      const items = await Notification.find({}).sort({ createdAt: -1 }).select('-readBy').lean();
      return json(res, 200, items.map(item => ({ id: String(item._id), title: item.title, message: item.message, source: 'PayQuarry', createdAt: item.createdAt })));
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/notifications') {
      if (!requireModels(res, Notification)) return;
      const input = JSON.parse((await body(req)).toString('utf8')), title = String(input.title || '').trim().slice(0, 100), message = String(input.message || '').trim().slice(0, 2000);
      if (title.length < 2 || message.length < 2) return json(res, 400, { error: 'Add a notification title and message.' });
      const created = await Notification.create({ title, message, source: 'PayQuarry' });
      return json(res, 201, { id: String(created._id), title: created.title, message: created.message, source: 'PayQuarry', createdAt: created.createdAt });
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/support') {
      if (!requireModels(res, SupportMessage)) return;
      const items = await SupportMessage.aggregate([{ $sort: { createdAt: -1 } }, { $group: { _id: '$memberId', memberName: { $first: '$memberName' }, message: { $first: '$message' }, sender: { $first: '$sender' }, createdAt: { $first: '$createdAt' }, messageCount: { $sum: 1 } } }, { $sort: { createdAt: -1 } }, { $limit: 100 }]);
      return json(res, 200, items);
    }
    const adminSupportThread = url.pathname.match(/^\/api\/admin\/support\/([\w-]+)$/);
    if ((req.method === 'GET' || req.method === 'POST') && adminSupportThread) {
      if (!requireModels(res, SupportMessage) || !User) return;
      if (!mongoose.isValidObjectId(adminSupportThread[1])) return json(res, 400, { error: 'Invalid member conversation.' });
      const user = await User.findById(adminSupportThread[1]); if (!user) return json(res, 404, { error: 'Member not found.' });
      if (req.method === 'GET') return json(res, 200, await SupportMessage.find({ memberId: user._id }).sort({ createdAt: 1 }).limit(100).lean());
      const input = JSON.parse((await body(req, 8 * 1024 * 1024)).toString('utf8')), content = supportPayload(input);
      const created = await SupportMessage.create({ memberId: user._id, memberName: user.name, sender: 'support', ...content });
      return json(res, 201, created);
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/settings') return json(res, 200, await getPlatformSettings());
    if (req.method === 'PATCH' && url.pathname === '/api/admin/settings') {
      if (!requireModels(res, PlatformSetting)) return;
      const input = JSON.parse((await body(req)).toString('utf8')), launchDate = String(input.launchDate || '');
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(launchDate) && launchDate >= nairobiDate() && !Number.isNaN(Date.parse(`${launchDate}T12:00:00Z`)) && new Date(`${launchDate}T12:00:00Z`).toISOString().slice(0, 10) === launchDate;
      if (!validDate || typeof input.depositsOpen !== 'boolean') return json(res, 400, { error: 'Choose a valid launch date and deposit button state.' });
      const settings = { launchDate, depositsOpen: input.depositsOpen };
      await PlatformSetting.findOneAndUpdate({ key: 'global' }, { $set: { key: 'global', ...settings } }, { upsert: true, new: true, setDefaultsOnInsert: true });
      cachedPlatformSettings = settings; return json(res, 200, settings);
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/videos') {
      if (!requireModels(res, Video)) return; return json(res, 200, await Video.find().sort({ createdAt: -1 }).lean());
    }
    if (req.method === 'POST' && url.pathname === '/api/admin/videos') {
      if (!requireModels(res, Video)) return;
      const input = JSON.parse((await body(req)).toString('utf8')), title = String(input.title || '').trim().slice(0, 120), description = String(input.description || '').trim().slice(0, 2000), rawVideoUrl = String(input.videoUrl || '').trim(), category = String(input.category || 'Entertainment');
      let parsed; try { parsed = new URL(rawVideoUrl); } catch {}
      const isTikTok = Boolean(parsed && parsed.protocol === 'https:' && /(^|\.)tiktok\.com$/i.test(parsed.hostname));
      let tiktokId = isTikTok && (parsed.pathname.match(/\/video\/(\d+)/)?.[1] || parsed.pathname.match(/\/player\/v1\/(\d+)/)?.[1]);
      if (isTikTok && !tiktokId) {
        try {
          const resolved = await fetch(rawVideoUrl, { redirect: 'follow', signal: AbortSignal.timeout(8000) });
          await resolved.body?.cancel();
          const finalUrl = new URL(resolved.url);
          if (finalUrl.protocol === 'https:' && /(^|\.)tiktok\.com$/i.test(finalUrl.hostname)) tiktokId = finalUrl.pathname.match(/\/video\/(\d+)/)?.[1] || finalUrl.pathname.match(/\/player\/v1\/(\d+)/)?.[1];
        } catch {}
      }
      const directFile = Boolean(parsed && parsed.protocol === 'https:' && /\.(mp4|webm)(?:$|\?)/i.test(parsed.href));
      const videoUrl = isTikTok && tiktokId ? `https://www.tiktok.com/player/v1/${tiktokId}?controls=1&progress_bar=1&play_button=1&timestamp=1` : rawVideoUrl;
      const validUrl = isTikTok ? Boolean(tiktokId) : directFile;
      const allowedCategories = ['Survey', 'Discovery', 'Lifestyle', 'Shopping', 'Learning', 'Academic', 'AI Training', 'Entertainment', 'Community', 'Technology', 'Travel', 'Food'];
      const watchReward = Number(input.watchReward), quizReward = Number(input.quizReward || 0), questions = Array.isArray(input.questions) ? input.questions.slice(0, 5).map(q => ({ prompt: String(q.prompt || '').trim().slice(0, 500), answer: String(q.answer || '').trim().slice(0, 200) })).filter(q => q.prompt && q.answer) : [];
      if (title.length < 2 || !validUrl || !allowedCategories.includes(category) || !Number.isFinite(watchReward) || watchReward < 0 || watchReward > 100 || !Number.isFinite(quizReward) || quizReward < 0 || quizReward > 100) return json(res, 400, { error: 'Add a title, an MP4/WebM or TikTok URL, a category, and valid reward rates from $0 to $100.' });
      const video = await Video.create({ title, description, videoUrl, category, provider: isTikTok ? 'tiktok' : 'file', watchReward, quizReward, questions, status: 'Live' }); return json(res, 201, video);
    }
    const videoAdminRoute = url.pathname.match(/^\/api\/admin\/videos\/([\w-]+)$/);
    if (req.method === 'PATCH' && videoAdminRoute) {
      if (!requireModels(res, Video)) return;
      const input = JSON.parse((await body(req)).toString('utf8')), video = await Video.findById(videoAdminRoute[1]); if (!video) return json(res, 404, { error: 'Video not found.' });
      if (input.status && ['Draft', 'Live', 'Paused'].includes(input.status)) video.status = input.status;
      if (input.title) video.title = String(input.title).trim().slice(0, 120);
      await video.save(); return json(res, 200, video);
    }
    if (req.method === 'DELETE' && videoAdminRoute) {
      if (!requireModels(res, Video)) return; await Video.deleteOne({ _id: videoAdminRoute[1] }); return json(res, 200, { ok: true });
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/users') {
      if (!requireModels(res, User)) return; const users = await User.find().sort({ createdAt: -1 }).select('-passwordHash -passwordSalt -kycFront -kycBack -kycFace -profilePhoto').lean(); return json(res, 200, users.map(user => ({ ...user, name: user.kycName || user.name, hasKycFront: Boolean(user.kycFrontUploaded), hasKycBack: Boolean(user.kycBackUploaded), hasKycFace: Boolean(user.kycFaceUploaded) })));
    }
    const userAdminRoute = url.pathname.match(/^\/api\/admin\/users\/([\w-]+)$/);
    if (req.method === 'PATCH' && userAdminRoute) {
      if (!requireModels(res, User)) return;
      const input = JSON.parse((await body(req)).toString('utf8')), user = await User.findById(userAdminRoute[1]); if (!user) return json(res, 404, { error: 'Member not found.' });
      if (input.kycStatus !== undefined) {
        if (!['Passed', 'Rejected'].includes(input.kycStatus) || user.kycStatus !== 'Pending') return json(res, 409, { error: 'Only pending KYC submissions can be reviewed.' });
        if (input.kycStatus === 'Passed' && (!user.kycName || !user.kycFront?.ciphertext || !user.kycBack?.ciphertext || !user.kycFace?.ciphertext)) return json(res, 400, { error: 'The legal name, both ID sides, and the face photo must be present before KYC can pass.' });
        const now = new Date(), update = { $set: { kycStatus: input.kycStatus } };
        if (input.kycStatus === 'Passed') {
          update.$set.kycPassedAt = now; update.$set.humanVerified = true; update.$set.humanVerifiedAt = now;
          if (!user.kycRewardedAt) { update.$set.kycRewardedAt = now; update.$inc = { balance: 1, earned: 1 }; update.$push = { activity: { $each: [{ icon: '✨', title: 'KYC verification reward', meta: 'Just now', createdAt: now, amount: '+ $1.00' }], $slice: -30 } }; }
        }
        const changed = await User.updateOne({ _id: user._id, kycStatus: 'Pending' }, update);
        if (changed.modifiedCount !== 1) return json(res, 409, { error: 'This KYC request was already reviewed.' });
        return json(res, 200, { id: String(user._id), kycStatus: input.kycStatus, kycName: user.kycName, kycRewarded: input.kycStatus === 'Passed' || Boolean(user.kycRewardedAt) });
      }
      if (['Active', 'Suspended'].includes(input.status)) user.status = input.status;
      if (input.balance !== undefined && Number.isFinite(Number(input.balance)) && Number(input.balance) >= 0) user.balance = Number(Number(input.balance).toFixed(2));
      await user.save(); return json(res, 200, { id: user._id, status: user.status, balance: user.balance });
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/payments') {
      if (!requireModels(res, Payment)) return; return json(res, 200, await Payment.find().sort({ createdAt: -1 }).limit(200).lean());
    }
    if (req.method === 'GET' && url.pathname === '/api/admin/withdrawals') {
      if (!requireModels(res, Withdrawal)) return; return json(res, 200, await Withdrawal.find().sort({ createdAt: -1 }).lean());
    }
    const withdrawalAdminRoute = url.pathname.match(/^\/api\/admin\/withdrawals\/([\w-]+)$/);
    if (req.method === 'PATCH' && withdrawalAdminRoute) {
      if (!requireModels(res, Withdrawal) || !User) return;
      const input = JSON.parse((await body(req)).toString('utf8')), request = await Withdrawal.findOne({ _id: withdrawalAdminRoute[1], status: 'Pending' });
      if (!request) return json(res, 404, { error: 'Pending withdrawal not found.' });
      if (!['Approved', 'Rejected'].includes(input.status)) return json(res, 400, { error: 'Choose Approved or Rejected.' });
      request.status = input.status; request.processedAt = new Date(); await request.save();
      if (input.status === 'Rejected') await User.updateOne({ _id: request.userId }, { $inc: { balance: request.grossAmount ?? request.amount } });
      return json(res, 200, request);
    }
    if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { status: databaseReady ? 'ok' : 'degraded', database: databaseReady, databaseName: process.env.MONGO_DB_NAME || 'task_vault', databaseMessage: databaseError, hashpayConfigured: Boolean(process.env.HASHPAY_API_KEY && process.env.HASHPAY_ACCOUNT_ID), webhookConfigured: Boolean(process.env.HASHPAY_WEBHOOK_SECRET) });
    if (req.method === 'POST' && url.pathname === '/api/payments/prompt') {
      if (!requireModels(res, User)) return;
      const token = readToken(req, 'tv_session'), member = token?.uid ? await User.findById(token.uid) : null;
      if (!member || member.status !== 'Active') return json(res, 401, { error: 'Sign in to request an M-Pesa prompt.' });
      if (!requireHuman(member, res)) return;
      if (!requireDatabase(res)) return;
      if (!(await getPlatformSettings()).depositsOpen) return json(res, 403, { error: 'M-Pesa deposits are currently paused.' });
      if (!process.env.HASHPAY_API_KEY || !process.env.HASHPAY_ACCOUNT_ID || !process.env.HASHPAY_WEBHOOK_SECRET || !(process.env.PUBLIC_BASE_URL || process.env.HASHPAY_WEBHOOK_URL)) return json(res, 503, { error: 'Payment service settings are incomplete.' });
      if (limited(req.socket.remoteAddress || 'unknown')) return json(res, 429, { error: 'Too many payment prompts. Try again in a minute.' });
      const input = JSON.parse((await body(req)).toString('utf8'));
      const amount = Math.round(Number(input.amount));
      const phone = normalizePhone(input.phone);
      if (!Number.isInteger(amount) || amount < 1 || amount > 150000) return json(res, 400, { error: 'Enter a valid amount from KES 1 to KES 150,000.' });
      if (!phone) return json(res, 400, { error: 'Enter a valid Kenyan M-Pesa number.' });
      const reference = `TV${Date.now().toString(36).toUpperCase()}${randomUUID().slice(0, 6).toUpperCase()}`;
      const record = await Payment.create({ reference, amount, phoneLast4: phone.slice(-4), status: 'starting' });
      try {
        const provider = await initiatePrompt({ amount, phone, reference });
        record.checkoutId = provider.checkout_id || provider.CheckoutRequestID || null;
        record.merchantRequestId = provider.MerchantRequestID || null;
        if (record.status !== 'paid') record.status = 'pending';
        record.customerMessage = provider.CustomerMessage || 'Check your phone and enter your M-Pesa PIN to complete.';
        await record.save();
        return json(res, 200, { reference, status: record.status, customerMessage: record.customerMessage });
      } catch (error) {
        if (record.status !== 'paid') { record.status = 'failed'; record.failure = error.message; await record.save(); }
        return json(res, 502, { error: error.message });
      }
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/payments/')) {
      if (!requireDatabase(res)) return;
      const reference = decodeURIComponent(url.pathname.slice('/api/payments/'.length));
      const record = await Payment.findOne({ reference }).lean();
      return record ? json(res, 200, { reference, status: record.status, amount: record.amount, receipt: record.receipt || null }) : json(res, 404, { error: 'Payment not found.' });
    }
    if (req.method === 'POST' && url.pathname === '/webhooks/hashpay') {
      if (!requireDatabase(res)) return;
      if (!process.env.HASHPAY_WEBHOOK_SECRET) return json(res, 503, { error: 'Webhook is not configured.' });
      const raw = await body(req, 100000);
      const signature = req.headers['x-hashpay-signature'] || '';
      const expected = `sha256=${createHmac('sha256', process.env.HASHPAY_WEBHOOK_SECRET).update(raw).digest('hex')}`;
      const a = Buffer.from(String(signature)), b = Buffer.from(expected);
      if (a.length !== b.length || !timingSafeEqual(a, b)) return json(res, 401, { error: 'Invalid webhook signature.' });
      const event = JSON.parse(raw.toString('utf8'));
      const reference = String(event.TransactionReference || event.reference || '');
      const record = await Payment.findOne({ reference });
      if (record && record.status !== 'paid' && (event.event === 'payment.success' || String(event.ResponseCode) === '0')) {
        const paid = Number(event.TransactionAmount ?? event.amount);
        const accountMatches = !process.env.HASHPAY_ACCOUNT_ID || String(event.AccountID || process.env.HASHPAY_ACCOUNT_ID) === String(process.env.HASHPAY_ACCOUNT_ID);
        if (paid === record.amount && accountMatches) {
          record.status = 'paid'; record.receipt = String(event.TransactionReceipt || event.TransactionID || event.receipt || '');
          record.paidAt = new Date(); await record.save();
        } else {
          console.warn('HashPay callback did not match the pending PayQuarry payment', { reference, amount: paid, accountMatches });
        }
      }
      return json(res, 200, { received: true });
    }
    const pathname = decodeURIComponent(url.pathname);
    const relative = pathname === '/' || pathname === '/admin' || pathname === '/admin/' ? 'index.html' : pathname.slice(1);
    const path = normalize(join(root, relative));
    if (!path.startsWith(root)) return res.writeHead(403).end('Forbidden');
    const file = await readFile(path);
    res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Permissions-Policy': 'camera=(self)' });
    res.end(file);
  } catch (error) {
    console.error('PayQuarry request failed:', error.message);
    json(res, error.message === 'Request too large' ? 413 : 400, { error: error.message || 'Request failed.' });
  }
});
const port = Number(process.env.PORT || 4173);
server.listen(port, '0.0.0.0', () => console.log(`PayQuarry listening on port ${port}`));
