const api = {
  register: '/api/register',
  login: '/api/login',
  posts: '/api/posts',
  me: '/api/me'
};

const state = {
  token: null,
  user: null,
  selectedPostId: null
};

const elements = {
  authSection: document.getElementById('auth-section'),
  createPostSection: document.getElementById('create-post-section'),
  postsList: document.getElementById('posts-list'),
  postDetailSection: document.getElementById('post-detail-section'),
  detailTitle: document.getElementById('detail-title'),
  detailMeta: document.getElementById('detail-meta'),
  detailBody: document.getElementById('detail-body'),
  detailActions: document.getElementById('detail-actions'),
  commentsList: document.getElementById('comments-list'),
  commentForm: document.getElementById('comment-form'),
  messageSection: document.getElementById('message-section'),
  userPanel: document.getElementById('user-panel')
};

function setMessage(text, type = 'info') {
  elements.messageSection.innerHTML = `<div class="message ${type}">${text}</div>`;
  setTimeout(() => { elements.messageSection.innerHTML = ''; }, 4000);
}

function getHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }
  return headers;
}

function saveSession(user, token) {
  state.user = user;
  state.token = token;
  localStorage.setItem('blogSession', JSON.stringify({ user, token }));
}

function clearSession() {
  state.user = null;
  state.token = null;
  state.selectedPostId = null;
  localStorage.removeItem('blogSession');
}

function loadSession() {
  const saved = localStorage.getItem('blogSession');
  if (!saved) return;
  try {
    const parsed = JSON.parse(saved);
    state.user = parsed.user;
    state.token = parsed.token;
  } catch {
    clearSession();
  }
}

async function fetchPosts() {
  const response = await fetch(api.posts);
  if (!response.ok) {
    setMessage('Unable to load posts.', 'error');
    return [];
  }
  return response.json();
}

async function fetchPostDetail(postId) {
  const response = await fetch(`${api.posts}/${postId}`);
  if (!response.ok) {
    setMessage('Unable to load post details.', 'error');
    return null;
  }
  return response.json();
}

function renderUserPanel() {
  if (state.user) {
    elements.userPanel.innerHTML = `
      <div class="user-info">Logged in as <strong>${state.user.name}</strong></div>
      <button id="logout-button">Logout</button>
    `;
    document.getElementById('logout-button').onclick = handleLogout;
    elements.createPostSection.classList.remove('hidden');
    elements.commentForm.classList.remove('hidden');
    elements.authSection.classList.add('hidden');
  } else {
    elements.userPanel.innerHTML = '';
    elements.createPostSection.classList.add('hidden');
    elements.commentForm.classList.add('hidden');
    elements.authSection.classList.remove('hidden');
  }
}

function renderPostList(posts) {
  if (!posts || posts.length === 0) {
    elements.postsList.innerHTML = '<p>No posts yet. Create the first one!</p>';
    return;
  }

  elements.postsList.innerHTML = posts.map(post => `
    <div class="post-card">
      <h3>${post.title}</h3>
      <div class="meta">by ${post.author} • ${new Date(post.created_at).toLocaleString()}</div>
      <p>${post.summary}</p>
      <button data-post-id="${post.id}" class="view-post-button">View Post</button>
    </div>
  `).join('');

  document.querySelectorAll('.view-post-button').forEach(button => {
    button.onclick = () => showPostDetail(button.dataset.postId);
  });
}

async function showPostDetail(postId) {
  const post = await fetchPostDetail(postId);
  if (!post) return;

  state.selectedPostId = post.id;
  elements.postDetailSection.classList.remove('hidden');
  elements.detailTitle.textContent = post.title;
  elements.detailMeta.textContent = `By ${post.author} • ${new Date(post.created_at).toLocaleString()}`;
  elements.detailBody.textContent = post.body;

  const canEdit = state.user && state.user.id === post.user_id;
  elements.detailActions.innerHTML = canEdit ? `
    <button id="edit-post-button">Edit</button>
    <button id="delete-post-button">Delete</button>
  ` : '';

  if (canEdit) {
    document.getElementById('edit-post-button').onclick = () => fillEditForm(post);
    document.getElementById('delete-post-button').onclick = () => handleDeletePost(post.id);
  }

  renderComments(post.comments);
}

function renderComments(comments) {
  if (!comments || comments.length === 0) {
    elements.commentsList.innerHTML = '<p>No comments yet. Be the first to comment.</p>';
    return;
  }

  elements.commentsList.innerHTML = comments.map(comment => `
    <div class="comment-card">
      <div class="comment-meta"><strong>${comment.author}</strong> • ${new Date(comment.created_at).toLocaleString()}</div>
      <p>${comment.body}</p>
    </div>
  `).join('');
}

function fillEditForm(post) {
  document.getElementById('post-title').value = post.title;
  document.getElementById('post-body').value = post.body;
  document.getElementById('create-post-form').dataset.editing = post.id;
  document.getElementById('create-post-form').querySelector('button').textContent = 'Save Changes';
  elements.createPostSection.scrollIntoView({ behavior: 'smooth' });
}

async function handleLogout() {
  clearSession();
  renderUserPanel();
  await loadAndRenderPosts();
  setMessage('Logged out successfully.');
}

async function handleRegister(event) {
  event.preventDefault();
  const name = document.getElementById('register-name').value.trim();
  const email = document.getElementById('register-email').value.trim();
  const password = document.getElementById('register-password').value;

  const response = await fetch(api.register, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ name, email, password })
  });

  const result = await response.json();
  if (!response.ok) {
    return setMessage(result.error || 'Registration failed.', 'error');
  }

  saveSession(result.user, result.token);
  renderUserPanel();
  await loadAndRenderPosts();
  setMessage('Registration successful!');
  document.getElementById('register-form').reset();
}

async function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;

  const response = await fetch(api.login, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ email, password })
  });

  const result = await response.json();
  if (!response.ok) {
    return setMessage(result.error || 'Login failed.', 'error');
  }

  saveSession(result.user, result.token);
  renderUserPanel();
  await loadAndRenderPosts();
  setMessage('Login successful!');
  document.getElementById('login-form').reset();
}

async function handlePostSubmit(event) {
  event.preventDefault();
  const title = document.getElementById('post-title').value.trim();
  const body = document.getElementById('post-body').value.trim();
  const editingId = event.target.dataset.editing;

  if (!title || !body) {
    return setMessage('Title and body are required.', 'error');
  }

  const payload = { title, body };
  const url = editingId ? `${api.posts}/${editingId}` : api.posts;
  const method = editingId ? 'PUT' : 'POST';

  const response = await fetch(url, {
    method,
    headers: getHeaders(),
    body: JSON.stringify(payload)
  });

  const result = await response.json();
  if (!response.ok) {
    return setMessage(result.error || 'Unable to save post.', 'error');
  }

  document.getElementById('create-post-form').reset();
  delete event.target.dataset.editing;
  event.target.querySelector('button').textContent = 'Create Post';
  await loadAndRenderPosts();
  setMessage(editingId ? 'Post updated.' : 'Post created.');
}

async function handleDeletePost(postId) {
  const confirmed = confirm('Delete this post?');
  if (!confirmed) return;

  const response = await fetch(`${api.posts}/${postId}`, {
    method: 'DELETE',
    headers: getHeaders()
  });

  const result = await response.json();
  if (!response.ok) {
    return setMessage(result.error || 'Unable to delete post.', 'error');
  }

  elements.postDetailSection.classList.add('hidden');
  state.selectedPostId = null;
  await loadAndRenderPosts();
  setMessage('Post deleted.');
}

async function handleCommentSubmit(event) {
  event.preventDefault();
  const body = document.getElementById('comment-body').value.trim();
  if (!body || !state.selectedPostId) {
    return setMessage('Comment cannot be empty.', 'error');
  }

  const response = await fetch(`${api.posts}/${state.selectedPostId}/comments`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ body })
  });

  const result = await response.json();
  if (!response.ok) {
    return setMessage(result.error || 'Unable to post comment.', 'error');
  }

  document.getElementById('comment-body').value = '';
  await showPostDetail(state.selectedPostId);
  setMessage('Comment added.');
}

async function loadAndRenderPosts() {
  const posts = await fetchPosts();
  renderPostList(posts);
}

function setupEventListeners() {
  document.getElementById('login-form').addEventListener('submit', handleLogin);
  document.getElementById('register-form').addEventListener('submit', handleRegister);
  document.getElementById('create-post-form').addEventListener('submit', handlePostSubmit);
  document.getElementById('comment-form').addEventListener('submit', handleCommentSubmit);
}

async function initialize() {
  loadSession();
  renderUserPanel();
  setupEventListeners();
  await loadAndRenderPosts();
}

initialize().catch(error => {
  console.error(error);
  setMessage('Initialization failed.', 'error');
});
