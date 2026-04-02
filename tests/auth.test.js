process.env.JWT_SECRET = 'test_secret_key_32chars_minimum!!';
process.env.JWT_EXPIRE = '1d';
process.env.NODE_ENV = 'test';

const request = require('supertest');

// ── Mock mongoose before importing app ──────────────────────────────────────
jest.mock('mongoose', () => {
  const m = jest.requireActual('mongoose');
  return { ...m, connect: jest.fn().mockResolvedValue(true) };
});

// ── In-memory user store ────────────────────────────────────────────────────
const bcrypt = require('bcryptjs');
const users = [];

jest.mock('../src/models/User', () => {
  const bcrypt = require('bcryptjs');
  const jwt = require('jsonwebtoken');

  class MockUser {
    constructor(data) { Object.assign(this, data); this._id = Math.random().toString(36).slice(2); }
    async save() {
      if (users.find(u => u.email === this.email)) {
        const err = new Error('duplicate'); err.code = 11000; err.keyValue = { email: this.email }; throw err;
      }
      this.password = await bcrypt.hash(this.password, 1);
      users.push(this); return this;
    }
    async comparePassword(plain) { return bcrypt.compare(plain, this.password); }
  }
  MockUser.create = async (data) => {
    const u = new MockUser(data);
    await u.save();
    return u;
  };
  MockUser.findOne = ({ email } = {}) => ({
    select: () => Promise.resolve(users.find(u => u.email === email) || null),
  });
  MockUser.findById = (id) => Promise.resolve(users.find(u => u._id === id) || null);

  return { User: MockUser, ROLES: ['viewer', 'analyst', 'admin'] };
});

const app = require('../src/app');

beforeEach(() => { users.length = 0; });

const testUser = { name: 'Abhishek', email: 'a@example.com', password: 'password123' };

describe('Auth Endpoints', () => {
  describe('POST /api/auth/register', () => {
    it('registers a new user and returns a token', async () => {
      const res = await request(app).post('/api/auth/register').send(testUser);
      expect(res.statusCode).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.token).toBeDefined();
      expect(res.body.user.email).toBe(testUser.email);
      expect(res.body.user.role).toBe('viewer');
    });

    it('returns 400 for missing required fields', async () => {
      const res = await request(app).post('/api/auth/register').send({ email: 'x@x.com' });
      expect(res.statusCode).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toBeDefined();
    });

    it('returns 409 for duplicate email', async () => {
      await request(app).post('/api/auth/register').send(testUser);
      const res = await request(app).post('/api/auth/register').send(testUser);
      expect(res.statusCode).toBe(409);
    });

    it('returns 400 for short password', async () => {
      const res = await request(app).post('/api/auth/register').send({ ...testUser, password: '123' });
      expect(res.statusCode).toBe(400);
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request(app).post('/api/auth/register').send(testUser);
    });

    it('logs in with valid credentials', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: testUser.email, password: testUser.password });
      expect(res.statusCode).toBe(200);
      expect(res.body.token).toBeDefined();
    });

    it('returns 401 for wrong password', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: testUser.email, password: 'wrongpass' });
      expect(res.statusCode).toBe(401);
    });

    it('returns 401 for unknown email', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'nobody@x.com', password: 'pass' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('GET /api/auth/me', () => {
    it('returns current user when authenticated', async () => {
      const reg = await request(app).post('/api/auth/register').send(testUser);
      const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${reg.body.token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.user.email).toBe(testUser.email);
    });

    it('returns 401 with no token', async () => {
      const res = await request(app).get('/api/auth/me');
      expect(res.statusCode).toBe(401);
    });

    it('returns 401 with invalid token', async () => {
      const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer invalidtoken');
      expect(res.statusCode).toBe(401);
    });
  });
});
