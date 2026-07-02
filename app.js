const accountArea = document.querySelector("#accountArea");
const blogForm = document.querySelector("#blogForm");
const blogTitle = document.querySelector("#blogTitle");
const blogBody = document.querySelector("#blogBody");
const bodyCount = document.querySelector("#bodyCount");
const publishButton = document.querySelector("#publishButton");
const feed = document.querySelector("#feed");
const memberList = document.querySelector("#memberList");
const authModal = document.querySelector("#authModal");
const authForm = document.querySelector("#authForm");
const authError = document.querySelector("#authError");
const toast = document.querySelector("#toast");

const state = {
  user: null,
  posts: [],
  users: [],
  authMode: "signup"
};

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("show"), 1800);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

function avatar(user) {
  return `<span class="avatar" style="--avatar: ${user.avatar}">${user.initials}</span>`;
}

function openAuth(mode = "signup") {
  state.authMode = mode;
  renderAuthMode();
  authModal.classList.add("show");
  window.setTimeout(() => {
    document.querySelector(mode === "signup" ? "#authName" : "#authHandle").focus();
  }, 60);
}

function closeAuth() {
  authModal.classList.remove("show");
  authError.textContent = "";
}

function renderAuthMode() {
  document.querySelectorAll(".auth-tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.authMode === state.authMode));
  document.querySelector("#authTitle").textContent = state.authMode === "signup" ? "Create account" : "Sign in";
  document.querySelector(".auth-submit").textContent = state.authMode === "signup" ? "Create account" : "Sign in";
  document.querySelectorAll(".signup-only").forEach((field) => {
    field.style.display = state.authMode === "signup" ? "grid" : "none";
  });
}

function renderAccount() {
  if (!state.user) {
    accountArea.innerHTML = `
      <button class="secondary-button" type="button" data-auth="login">Sign in</button>
      <button class="primary-button" type="button" data-auth="signup">Create account</button>`;
    blogTitle.disabled = true;
    blogBody.disabled = true;
    publishButton.disabled = true;
    blogTitle.placeholder = "Sign in to write a blog";
    blogBody.placeholder = "Create an account to publish and interact with other users.";
    return;
  }

  accountArea.innerHTML = `
    <div class="account-card">
      ${avatar(state.user)}
      <div>
        <div class="account-name">${state.user.displayName}</div>
        <div class="account-handle">@${state.user.handle}</div>
      </div>
    </div>
    <button class="secondary-button" type="button" id="logoutButton">Log out</button>`;
  blogTitle.disabled = false;
  blogBody.disabled = false;
  blogTitle.placeholder = "Give your blog a title";
  blogBody.placeholder = "Write something worth talking about...";
  refreshPublishState();
}

function renderMembers() {
  memberList.innerHTML = state.users.map((user) => `
    <div class="member">
      ${avatar(user)}
      <div>
        <strong>${user.displayName}</strong>
        <span>@${user.handle}</span>
      </div>
    </div>`).join("");
}

function renderPosts() {
  if (!state.posts.length) {
    feed.innerHTML = '<div class="empty-state">No blogs yet. Create an account and publish the first one.</div>';
    return;
  }

  feed.innerHTML = "";
  state.posts.forEach((post) => {
    const card = document.createElement("article");
    card.className = "blog-card";
    card.dataset.postId = post.id;
    card.innerHTML = `
      <div class="blog-meta">
        <div class="blog-author">
          ${avatar(post.author)}
          <div>
            <strong>${post.author.displayName}</strong>
            <span>@${post.author.handle} · ${post.time}</span>
          </div>
        </div>
      </div>
      <h3 class="blog-title"></h3>
      <p class="blog-body"></p>
      <div class="blog-actions">
        <button class="text-button like-button${post.liked ? " active" : ""}" type="button" data-action="like">${post.liked ? "Liked" : "Like"} · ${post.likeCount}</button>
        <span class="body-count">${post.comments.length} comment${post.comments.length === 1 ? "" : "s"}</span>
      </div>
      <div class="comments">
        ${post.comments.map(renderComment).join("")}
        <form class="comment-form">
          <input maxlength="600" placeholder="${state.user ? "Write a comment" : "Sign in to comment"}" ${state.user ? "" : "disabled"}>
          <button class="secondary-button" type="submit" ${state.user ? "" : "disabled"}>Comment</button>
        </form>
      </div>`;
    card.querySelector(".blog-title").textContent = post.title;
    card.querySelector(".blog-body").textContent = post.body;
    feed.appendChild(card);
  });
}

function renderComment(comment) {
  return `
    <div class="comment">
      ${avatar(comment.author)}
      <div>
        <div class="comment-head"><strong>${comment.author.displayName}</strong> @${comment.author.handle} · ${comment.time}</div>
        <p class="comment-body">${escapeHtml(comment.body)}</p>
      </div>
    </div>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}

function refreshPublishState() {
  const remaining = 5000 - blogBody.value.length;
  bodyCount.textContent = remaining;
  publishButton.disabled = !state.user || !blogTitle.value.trim() || !blogBody.value.trim();
}

async function loadSession() {
  const data = await api("/api/me");
  state.user = data.user;
  renderAccount();
}

async function loadPosts() {
  const data = await api("/api/posts");
  state.posts = data.posts;
  renderPosts();
}

async function loadUsers() {
  const data = await api("/api/users");
  state.users = data.users;
  renderMembers();
}

async function submitAuth(event) {
  event.preventDefault();
  authError.textContent = "";
  const body = {
    displayName: document.querySelector("#authName").value.trim(),
    handle: document.querySelector("#authHandle").value.trim(),
    password: document.querySelector("#authPassword").value
  };
  try {
    const endpoint = state.authMode === "signup" ? "/api/signup" : "/api/login";
    const data = await api(endpoint, { method: "POST", body: JSON.stringify(body) });
    state.user = data.user;
    closeAuth();
    authForm.reset();
    await Promise.all([loadPosts(), loadUsers()]);
    renderAccount();
    showToast(state.authMode === "signup" ? "Account created" : "Signed in");
  } catch (error) {
    authError.textContent = error.message;
  }
}

async function publishBlog(event) {
  event.preventDefault();
  if (!state.user) {
    openAuth("signup");
    return;
  }
  try {
    const data = await api("/api/posts", {
      method: "POST",
      body: JSON.stringify({ title: blogTitle.value.trim(), body: blogBody.value.trim() })
    });
    state.posts.unshift(data.post);
    blogForm.reset();
    refreshPublishState();
    renderPosts();
    showToast("Blog published");
  } catch (error) {
    showToast(error.message);
  }
}

async function toggleLike(postId) {
  if (!state.user) {
    openAuth("login");
    return;
  }
  try {
    const data = await api(`/api/posts/${postId}/like`, { method: "POST" });
    state.posts = state.posts.map((post) => post.id === postId ? data.post : post);
    renderPosts();
  } catch (error) {
    showToast(error.message);
  }
}

async function submitComment(postId, form) {
  if (!state.user) {
    openAuth("login");
    return;
  }
  const input = form.querySelector("input");
  const body = input.value.trim();
  if (!body) return;
  try {
    const data = await api(`/api/posts/${postId}/comments`, { method: "POST", body: JSON.stringify({ body }) });
    state.posts = state.posts.map((post) => post.id === postId ? data.post : post);
    renderPosts();
    showToast("Comment added");
  } catch (error) {
    showToast(error.message);
  }
}

async function logout() {
  await api("/api/logout", { method: "POST" });
  state.user = null;
  renderAccount();
  renderPosts();
  showToast("Logged out");
}

function warnIfOpenedAsFile() {
  if (location.protocol !== "file:") return;
  const warning = document.createElement("div");
  warning.className = "server-warning";
  warning.innerHTML = '<strong>Accounts need the server.</strong><span>Run <code>npm start</code>, then open the local server URL.</span>';
  document.body.prepend(warning);
}

function bindEvents() {
  blogTitle.addEventListener("input", refreshPublishState);
  blogBody.addEventListener("input", refreshPublishState);
  blogForm.addEventListener("submit", publishBlog);
  authForm.addEventListener("submit", submitAuth);
  document.querySelector("#refreshButton").addEventListener("click", () => loadPosts().then(() => showToast("Blogs refreshed")));
  document.querySelector("#closeAuth").addEventListener("click", closeAuth);
  authModal.addEventListener("click", (event) => {
    if (event.target === authModal) closeAuth();
  });

  document.addEventListener("click", (event) => {
    const authButton = event.target.closest("[data-auth]");
    if (authButton) openAuth(authButton.dataset.auth);

    const authTab = event.target.closest("[data-auth-mode]");
    if (authTab) {
      state.authMode = authTab.dataset.authMode;
      renderAuthMode();
    }

    if (event.target.closest("#logoutButton")) logout();

    const likeButton = event.target.closest("[data-action='like']");
    if (likeButton) toggleLike(likeButton.closest(".blog-card").dataset.postId);
  });

  document.addEventListener("submit", (event) => {
    const form = event.target.closest(".comment-form");
    if (!form) return;
    event.preventDefault();
    submitComment(form.closest(".blog-card").dataset.postId, form);
  });
}

async function boot() {
  bindEvents();
  warnIfOpenedAsFile();
  if (location.protocol === "file:") {
    renderAccount();
    feed.innerHTML = '<div class="empty-state">Open the server URL to load blogs and accounts.</div>';
    return;
  }
  await Promise.all([loadSession(), loadPosts(), loadUsers()]);
  refreshPublishState();
}

boot().catch((error) => {
  showToast(error.message);
  feed.innerHTML = '<div class="empty-state">The h.com server is not running yet.</div>';
});
