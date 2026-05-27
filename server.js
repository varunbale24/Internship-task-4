const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');
const { db, getNextId } = require('./db');

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'replace-this-secret-in-production';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }

  await db.read();
  db.data ||= { users: [], posts: [], comments: [] };
  const existingUser = db.data.users.find(user => user.email === email);
  if (existingUser) {
    return res.status(400).json({ error: 'Email already registered' });
  }

  const hashedPassword = await bcrypt.hash(password, 10);
  const createdAt = new Date().toISOString();
  const newUser = {
    id: getNextId('users'),
    name,
    email,
    password: hashedPassword,
    created_at: createdAt
  };

  db.data.users.push(newUser);
  await db.write();

  const token = jwt.sign({ id: newUser.id, name: newUser.name }, JWT_SECRET, { expiresIn: '12h' });
  res.json({ user: { id: newUser.id, name: newUser.name, email: newUser.email }, token });
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  await db.read();
  const user = db.data.users.find(item => item.email === email);
  if (!user) {
    return res.status(400).json({ error: 'Invalid email or password' });
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    return res.status(400).json({ error: 'Invalid email or password' });
  }

  const token = jwt.sign({ id: user.id, name: user.name }, JWT_SECRET, { expiresIn: '12h' });
  res.json({ user: { id: user.id, name: user.name, email: user.email }, token });
});

app.get('/api/posts', async (req, res) => {
  await db.read();
  const posts = db.data.posts
    .slice()
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .map(post => {
      const author = db.data.users.find(user => user.id === post.user_id);
      return {
        ...post,
        author: author ? author.name : 'Unknown',
        summary: post.body.length > 220 ? post.body.slice(0, 220) + '...' : post.body
      };
    });

  res.json(posts);
});

app.get('/api/posts/:id', async (req, res) => {
  await db.read();
  const post = db.data.posts.find(item => item.id === Number(req.params.id));
  if (!post) {
    return res.status(404).json({ error: 'Post not found' });
  }

  const author = db.data.users.find(user => user.id === post.user_id);
  const comments = db.data.comments
    .filter(comment => comment.post_id === post.id)
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    .map(comment => {
      const commentAuthor = db.data.users.find(user => user.id === comment.user_id);
      return {
        ...comment,
        author: commentAuthor ? commentAuthor.name : 'Unknown'
      };
    });

  res.json({
    ...post,
    author: author ? author.name : 'Unknown',
    comments
  });
});

app.post('/api/posts', authenticate, async (req, res) => {
  const { title, body } = req.body;
  if (!title || !body) {
    return res.status(400).json({ error: 'Title and body are required' });
  }

  await db.read();
  db.data ||= { users: [], posts: [], comments: [] };
  const now = new Date().toISOString();
  const newPost = {
    id: getNextId('posts'),
    user_id: req.user.id,
    title,
    body,
    created_at: now,
    updated_at: now
  };

  db.data.posts.push(newPost);
  await db.write();
  res.status(201).json(newPost);
});

app.put('/api/posts/:id', authenticate, async (req, res) => {
  const { title, body } = req.body;
  await db.read();
  const post = db.data.posts.find(item => item.id === Number(req.params.id));
  if (!post) {
    return res.status(404).json({ error: 'Post not found' });
  }
  if (post.user_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only edit your own post' });
  }
  if (!title || !body) {
    return res.status(400).json({ error: 'Title and body are required' });
  }

  post.title = title;
  post.body = body;
  post.updated_at = new Date().toISOString();
  await db.write();
  res.json(post);
});

app.delete('/api/posts/:id', authenticate, async (req, res) => {
  await db.read();
  const postIndex = db.data.posts.findIndex(item => item.id === Number(req.params.id));
  if (postIndex === -1) {
    return res.status(404).json({ error: 'Post not found' });
  }

  const post = db.data.posts[postIndex];
  if (post.user_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only delete your own post' });
  }

  db.data.posts.splice(postIndex, 1);
  db.data.comments = db.data.comments.filter(comment => comment.post_id !== post.id);
  await db.write();
  res.json({ success: true });
});

app.post('/api/posts/:id/comments', authenticate, async (req, res) => {
  const { body } = req.body;
  await db.read();
  const post = db.data.posts.find(item => item.id === Number(req.params.id));
  if (!post) {
    return res.status(404).json({ error: 'Post not found' });
  }
  if (!body) {
    return res.status(400).json({ error: 'Comment body is required' });
  }

  const createdAt = new Date().toISOString();
  const newComment = {
    id: getNextId('comments'),
    post_id: post.id,
    user_id: req.user.id,
    body,
    created_at: createdAt
  };

  db.data.comments.push(newComment);
  await db.write();

  const author = db.data.users.find(user => user.id === newComment.user_id);
  res.status(201).json({
    ...newComment,
    author: author ? author.name : 'Unknown'
  });
});

app.get('/api/me', authenticate, async (req, res) => {
  await db.read();
  const user = db.data.users.find(item => item.id === req.user.id);
  res.json({ user: user ? { id: user.id, name: user.name, email: user.email } : null });
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'API endpoint not found' });
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server started on http://localhost:${PORT}`);
});
