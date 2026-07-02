const http = require("http");
const fs = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const rootDir = __dirname;
const dataDir = path.join(rootDir, "data");
const dbPath = path.join(dataDir, "db.json");
const port = Number(process.env.PORT || 3000);
const sessionCookie = "h_session";

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".ico": "image/x-icon"
};

const seedUsers = [
  { id: "seed-mira", displayName: "Mira Vale", handle: "miravale", initials: "M", avatar: "linear-gradient(135deg, #00ba7c, #1d9bf0)" },
  { id: "seed-ari", displayName: "Ari North", handle: "arinorth", initials: "A", avatar: "linear-gradient(135deg, #8b5cf6, #f91880)" },
  { id: "seed-jules", displayName: "Jules Park", handle: "jules", initials: "J", avatar: "linear-gradient(135deg, #1d9bf0, #ffd400)" }
];

const seedPosts = [
  {
    id: "seed-blog-1",
    authorId: "seed-mira",
    title: "Welcome to h.com",
    body: "This is a simple place to publish blogs, read other users, and keep the conversation going in the comments.",
    createdAt: Date.now() - 1000 * 60 * 30,
    likes: [],
    comments: [
      { id: "seed-comment-1", authorId: "seed-ari", body: "This is much cleaner. I like the focus on writing.", createdAt: Date.now() - 1000 * 60 * 18 }
    ]
  },
  {
    id: "seed-blog-2",
    authorId: "seed-ari",
    title: "What should people post here?",
    body: "Short essays, project updates, questions, notes, and anything that starts a useful conversation. Keep it human, readable, and easy to reply to.",
    createdAt: Date.now() - 1000 * 60 * 90,
    likes: [],
    comments: []
  }
];

let writeQueue = Promise.resolve();

async function readDb() {
  let db;
  try {
    db = JSON.parse(await fs.readFile(dbPath, "utf8"));
  } catch {
    db = { users: seedUsers, posts: seedPosts, sessions: {} };
    await saveDb(db);
    return db;
  }
  return migrateDb(db);
}

function migrateDb(db) {
  db.users = Array.isArray(db.users) ? db.users : seedUsers;
  db.posts = Array.isArray(db.posts) ? db.posts : seedPosts;
  db.sessions = db.sessions && typeof db.sessions === "object" ? db.sessions : {};
  db.posts = db.posts.map((post) => {
    const body = String(post.body || post.text || "").trim();
    const title = String(post.title || body.split(/[.!?\n]/)[0] || "Blog post").trim().slice(0, 120);
    return {
      ...post,
      authorId: post.authorId || post.userId,
      title,
      body,
      likes: Array.isArray(post.likes) ? post.likes : [],
      comments: Array.isArray(post.comments) ? post.comments : []
    };
  });
  return db;
}

async function saveDb(db) {
  await fs.mkdir(dataDir, { recursive: true });
  writeQueue = writeQueue.then(() => fs.writeFile(dbPath, JSON.stringify(db, null, 2), "utf8"));
  return writeQueue;
}

function securityHeaders() {
  return {
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
    "x-frame-options": "DENY"
  };
}

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { ...securityHeaders(), "content-type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(body));
}

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || "").split(";").filter(Boolean).map((item) => {
    const index = item.indexOf("=");
    return [item.slice(0, index).trim(), decodeURIComponent(item.slice(index + 1))];
  }));
}

async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 200_000) throw new Error("Body too large");
  }
  return body ? JSON.parse(body) : {};
}

function normalizeHandle(handle) {
  return String(handle || "").toLowerCase().replace(/^@/, "").replace(/[^a-z0-9_]/g, "").slice(0, 20);
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    displayName: user.displayName,
    handle: user.handle,
    initials: user.initials || String(user.displayName || "?").slice(0, 1).toUpperCase(),
    avatar: user.avatar || "linear-gradient(135deg, #1d9bf0, #8b5cf6)"
  };
}

function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(password, salt, 120000, 64, "sha512").toString("hex");
  return { salt, hash };
}

function verifyPassword(password, user) {
  if (!user.passwordHash || !user.passwordSalt) return false;
  const candidate = hashPassword(password, user.passwordSalt).hash;
  return crypto.timingSafeEqual(Buffer.from(candidate, "hex"), Buffer.from(user.passwordHash, "hex"));
}

function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString("hex");
  db.sessions[token] = { userId, createdAt: Date.now() };
  return token;
}

function cookieHeader(req, token, maxAge) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const secure = forwardedProto === "https" || req.socket.encrypted ? "; Secure" : "";
  const expires = typeof maxAge === "number" ? `; Max-Age=${maxAge}` : "";
  return `${sessionCookie}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/${expires}${secure}`;
}

function currentUser(db, req) {
  const token = parseCookies(req)[sessionCookie];
  const session = token && db.sessions[token];
  return session ? db.users.find((user) => user.id === session.userId) : null;
}

function timeAgo(timestamp) {
  const minutes = Math.max(0, Math.floor((Date.now() - Number(timestamp || Date.now())) / 60000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function fallbackAuthor(post) {
  return {
    id: post.authorId || post.userId || "unknown",
    displayName: post.name || "Unknown user",
    handle: post.handle || "unknown",
    initials: post.initials || "U",
    avatar: post.avatar || "linear-gradient(135deg, #536471, #0f1419)"
  };
}

function publicComment(comment, db) {
  const author = publicUser(db.users.find((user) => user.id === comment.authorId)) || fallbackAuthor(comment);
  return {
    id: comment.id,
    body: comment.body,
    time: timeAgo(comment.createdAt),
    createdAt: comment.createdAt,
    author
  };
}

function publicPost(post, db, viewerId) {
  const author = publicUser(db.users.find((user) => user.id === post.authorId)) || fallbackAuthor(post);
  const comments = (post.comments || []).slice().sort((a, b) => a.createdAt - b.createdAt).map((comment) => publicComment(comment, db));
  return {
    id: post.id,
    title: post.title,
    body: post.body,
    time: timeAgo(post.createdAt),
    createdAt: post.createdAt,
    author,
    liked: Boolean(viewerId && post.likes.includes(viewerId)),
    likeCount: post.likes.length,
    comments
  };
}

async function handleApi(req, res) {
  const db = await readDb();
  const url = new URL(req.url, `http://${req.headers.host}`);
  const user = currentUser(db, req);

  try {
    if (req.method === "GET" && url.pathname === "/api/me") {
      return sendJson(res, 200, { user: publicUser(user) });
    }

    if (req.method === "GET" && url.pathname === "/api/users") {
      return sendJson(res, 200, { users: db.users.map(publicUser) });
    }

    if (req.method === "POST" && url.pathname === "/api/signup") {
      const body = await readBody(req);
      const displayName = String(body.displayName || "").trim().slice(0, 40);
      const handle = normalizeHandle(body.handle);
      const password = String(body.password || "");
      if (displayName.length < 2) return sendJson(res, 400, { error: "Use a display name with at least 2 characters." });
      if (handle.length < 3) return sendJson(res, 400, { error: "Use a handle with at least 3 letters or numbers." });
      if (password.length < 6) return sendJson(res, 400, { error: "Use a password with at least 6 characters." });
      if (db.users.some((item) => item.handle === handle)) return sendJson(res, 409, { error: "That handle is already taken." });
      const passwordData = hashPassword(password);
      const newUser = {
        id: crypto.randomUUID(),
        displayName,
        handle,
        initials: displayName.slice(0, 1).toUpperCase(),
        avatar: "linear-gradient(135deg, #1d9bf0, #8b5cf6)",
        passwordHash: passwordData.hash,
        passwordSalt: passwordData.salt,
        createdAt: Date.now()
      };
      db.users.push(newUser);
      const token = createSession(db, newUser.id);
      await saveDb(db);
      return sendJson(res, 201, { user: publicUser(newUser) }, { "set-cookie": cookieHeader(req, token) });
    }

    if (req.method === "POST" && url.pathname === "/api/login") {
      const body = await readBody(req);
      const handle = normalizeHandle(body.handle);
      const found = db.users.find((item) => item.handle === handle);
      if (!found || !verifyPassword(String(body.password || ""), found)) {
        return sendJson(res, 401, { error: "Handle or password is wrong." });
      }
      const token = createSession(db, found.id);
      await saveDb(db);
      return sendJson(res, 200, { user: publicUser(found) }, { "set-cookie": cookieHeader(req, token) });
    }

    if (req.method === "POST" && url.pathname === "/api/logout") {
      const token = parseCookies(req)[sessionCookie];
      if (token) delete db.sessions[token];
      await saveDb(db);
      return sendJson(res, 200, { ok: true }, { "set-cookie": cookieHeader(req, "", 0) });
    }

    if (req.method === "GET" && url.pathname === "/api/posts") {
      const posts = db.posts
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((post) => publicPost(post, db, user && user.id));
      return sendJson(res, 200, { posts });
    }

    if (req.method === "POST" && url.pathname === "/api/posts") {
      if (!user) return sendJson(res, 401, { error: "Create an account or sign in first." });
      const body = await readBody(req);
      const title = String(body.title || "").trim().slice(0, 120);
      const postBody = String(body.body || "").trim();
      if (title.length < 3) return sendJson(res, 400, { error: "Use a title with at least 3 characters." });
      if (postBody.length < 10) return sendJson(res, 400, { error: "Write at least 10 characters." });
      if (postBody.length > 5000) return sendJson(res, 400, { error: "Blogs can be 5000 characters max." });
      const post = {
        id: crypto.randomUUID(),
        authorId: user.id,
        title,
        body: postBody,
        createdAt: Date.now(),
        likes: [],
        comments: []
      };
      db.posts.push(post);
      await saveDb(db);
      return sendJson(res, 201, { post: publicPost(post, db, user.id) });
    }

    const likeMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/like$/);
    if (req.method === "POST" && likeMatch) {
      if (!user) return sendJson(res, 401, { error: "Sign in to like blogs." });
      const post = db.posts.find((item) => item.id === likeMatch[1]);
      if (!post) return sendJson(res, 404, { error: "Blog not found." });
      const index = post.likes.indexOf(user.id);
      if (index >= 0) post.likes.splice(index, 1);
      else post.likes.push(user.id);
      await saveDb(db);
      return sendJson(res, 200, { post: publicPost(post, db, user.id) });
    }

    const commentMatch = url.pathname.match(/^\/api\/posts\/([^/]+)\/comments$/);
    if (req.method === "POST" && commentMatch) {
      if (!user) return sendJson(res, 401, { error: "Sign in to comment." });
      const post = db.posts.find((item) => item.id === commentMatch[1]);
      if (!post) return sendJson(res, 404, { error: "Blog not found." });
      const body = String((await readBody(req)).body || "").trim();
      if (body.length < 1) return sendJson(res, 400, { error: "Comment cannot be empty." });
      if (body.length > 600) return sendJson(res, 400, { error: "Comments can be 600 characters max." });
      post.comments.push({ id: crypto.randomUUID(), authorId: user.id, body, createdAt: Date.now() });
      await saveDb(db);
      return sendJson(res, 201, { post: publicPost(post, db, user.id) });
    }

    return sendJson(res, 404, { error: "Not found." });
  } catch {
    return sendJson(res, 500, { error: "Something went wrong." });
  }
}

async function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const decoded = decodeURIComponent(url.pathname);
  const requested = decoded === "/" ? "index.html" : decoded.slice(1);
  const target = path.resolve(rootDir, requested);
  if (!(target === rootDir || target.startsWith(rootDir + path.sep))) {
    res.writeHead(403, securityHeaders());
    res.end("Forbidden");
    return;
  }
  try {
    const data = await fs.readFile(target);
    res.writeHead(200, { ...securityHeaders(), "content-type": mimeTypes[path.extname(target).toLowerCase()] || "application/octet-stream" });
    res.end(data);
  } catch {
    const fallback = await fs.readFile(path.join(rootDir, "index.html"));
    res.writeHead(200, { ...securityHeaders(), "content-type": "text/html; charset=utf-8" });
    res.end(fallback);
  }
}

http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    handleApi(req, res);
    return;
  }
  serveStatic(req, res);
}).listen(port, () => {
  console.log(`h.com running at http://127.0.0.1:${port}`);
});
