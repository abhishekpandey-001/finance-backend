process.env.JWT_SECRET = 'test_secret_key_32chars_minimum!!';
process.env.JWT_EXPIRE = '1d';
process.env.NODE_ENV = 'test';

const request = require('supertest');

jest.mock('mongoose', () => {
  const m = jest.requireActual('mongoose');
  return { ...m, connect: jest.fn().mockResolvedValue(true) };
});

// ── In-memory stores ─────────────────────────────────────────────────────────
const bcrypt = require('bcryptjs');
const users = [];
const records = [];

jest.mock('../src/models/User', () => {
  const bcrypt = require('bcryptjs');
  class MockUser {
    constructor(data) {
      Object.assign(this, data);
      this._id = 'u_' + Math.random().toString(36).slice(2);
      this.status = data.status || 'active';
    }
    async save() {
      if (users.find(u => u.email === this.email)) {
        const e = new Error('dup'); e.code = 11000; e.keyValue = { email: this.email }; throw e;
      }
      this.password = await bcrypt.hash(this.password, 1);
      users.push(this);
      return this;
    }
    async comparePassword(plain) { return bcrypt.compare(plain, this.password); }
  }
  MockUser.create = async (data) => { const u = new MockUser(data); await u.save(); return u; };
  MockUser.findOne = ({ email } = {}) => ({ select: () => Promise.resolve(users.find(u => u.email === email) || null) });
  MockUser.findById = (id) => Promise.resolve(users.find(u => u._id === id) || null);
  return { User: MockUser, ROLES: ['viewer', 'analyst', 'admin'] };
});

jest.mock('../src/models/Record', () => {
  const makeId = () => 'r_' + Math.random().toString(36).slice(2);

  class MockRecord {
    constructor(data) {
      Object.assign(this, data);
      this._id = makeId();
      this.isDeleted = false;
      this.createdAt = new Date();
      // Normalize createdBy to string for comparison
      if (data.createdBy) this.createdBy = String(data.createdBy);
    }
  }

  const applyFilter = (filter) => records.filter(r => {
    if (r.isDeleted) return false;
    // Ownership scoping
    if (filter.createdBy && String(r.createdBy) !== String(filter.createdBy)) return false;
    if (filter.type && r.type !== filter.type) return false;
    if (filter.category && r.category !== filter.category) return false;
    return true;
  });

  const queryBuilder = (filter) => {
    let _skip = 0, _limit = Infinity;
    const q = {
      populate() { return this; },
      skip(n) { _skip = n; return this; },
      limit(n) { _limit = n; return this; },
      sort() { return this; },
      select() { return this; },
      then(res, rej) {
        let arr = applyFilter(filter).slice(_skip, _skip + _limit);
        return Promise.resolve(arr).then(res, rej);
      },
      [Symbol.toStringTag]: 'Promise',
    };
    return q;
  };

  MockRecord.create = async (data) => { const r = new MockRecord(data); records.push(r); return r; };
  MockRecord.find = (filter = {}) => queryBuilder(filter);
  MockRecord.findOne = (filter = {}) => {
    const q = {
      populate() { return this; },
      then(res, rej) {
        const r = records.find(r => {
          if (r.isDeleted) return false;
          if (filter._id && r._id !== String(filter._id)) return false;
          if (filter.createdBy && String(r.createdBy) !== String(filter.createdBy)) return false;
          return true;
        }) || null;
        return Promise.resolve(r).then(res, rej);
      },
      [Symbol.toStringTag]: 'Promise',
    };
    return q;
  };
  MockRecord.findByIdAndUpdate = (id, update) => {
    const r = records.find(r => r._id === id);
    if (r) Object.assign(r, update);
    return { then: (res, rej) => Promise.resolve(r || null).then(res, rej), [Symbol.toStringTag]: 'Promise' };
  };
  MockRecord.countDocuments = (filter = {}) => Promise.resolve(applyFilter(filter).length);

  return {
    Record: MockRecord,
    TYPES: ['income', 'expense'],
    CATEGORIES: ['salary','freelance','investment','rent','utilities','groceries','transport','healthcare','entertainment','other'],
  };
});

const app = require('../src/app');

const register = (role, suffix = '') =>
  request(app).post('/api/auth/register').send({
    name: role + suffix, email: `${role}${suffix}@t.com`, password: 'password123', role,
  }).then(r => ({ token: r.body.token, userId: r.body.user?.id }));

beforeEach(() => { users.length = 0; records.length = 0; });

const sample = { amount: 1500, type: 'income', category: 'salary', date: '2024-03-15', notes: 'salary' };

describe('Records Endpoints', () => {

  // ── CREATE ────────────────────────────────────────────────────────────────
  describe('POST /api/records (admin only)', () => {
    it('admin can create a record', async () => {
      const { token } = await register('admin');
      const res = await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send(sample);
      expect(res.statusCode).toBe(201);
      expect(res.body.data.amount).toBe(1500);
    });

    it('analyst cannot create a record (403)', async () => {
      const { token } = await register('analyst');
      const res = await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send(sample);
      expect(res.statusCode).toBe(403);
    });

    it('viewer cannot create a record (403)', async () => {
      const { token } = await register('viewer');
      const res = await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send(sample);
      expect(res.statusCode).toBe(403);
    });

    it('returns 400 for invalid data', async () => {
      const { token } = await register('admin');
      const res = await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send({ amount: -5, type: 'bad' });
      expect(res.statusCode).toBe(400);
    });

    it('returns 401 with no token', async () => {
      const res = await request(app).post('/api/records').send(sample);
      expect(res.statusCode).toBe(401);
    });
  });

  // ── READ (ownership scoping) ──────────────────────────────────────────────
  describe('GET /api/records (ownership scoped)', () => {
    it('admin sees all records regardless of creator', async () => {
      const admin = await register('admin');
      const analyst = await register('analyst', '2');
      // Create one record as admin
      await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send(sample);
      // Admin list should see 1
      const res = await request(app).get('/api/records').set('Authorization', `Bearer ${admin.token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(1);
    });

    it('viewer sees only their own records', async () => {
      const admin = await register('admin');
      // Admin creates a record (owned by admin)
      await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send(sample);
      // Viewer should see 0 (not their record)
      const viewer = await register('viewer', '2');
      const res = await request(app).get('/api/records').set('Authorization', `Bearer ${viewer.token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('analyst sees only their own records', async () => {
      const admin = await register('admin');
      await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send(sample);
      const analyst = await register('analyst', '2');
      const res = await request(app).get('/api/records').set('Authorization', `Bearer ${analyst.token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.length).toBe(0);
    });

    it('supports filtering by type', async () => {
      const { token } = await register('admin');
      await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send(sample);
      const res = await request(app).get('/api/records?type=income').set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.every(r => r.type === 'income')).toBe(true);
    });

    it('supports filtering by category', async () => {
      const { token } = await register('admin');
      await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send(sample);
      const res = await request(app).get('/api/records?category=salary').set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.every(r => r.category === 'salary')).toBe(true);
    });

    it('returns pagination metadata', async () => {
      const { token } = await register('admin');
      const res = await request(app).get('/api/records?page=1&limit=5').set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.pagination).toBeDefined();
      expect(res.body.pagination.limit).toBe(5);
    });
  });

  // ── GET BY ID (ownership scoping) ─────────────────────────────────────────
  describe('GET /api/records/:id (ownership scoped)', () => {
    it("viewer cannot access another user's record by ID", async () => {
      const admin = await register('admin');
      const created = await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send(sample);
      const id = created.body.data._id;
      const viewer = await register('viewer', '2');
      const res = await request(app).get(`/api/records/${id}`).set('Authorization', `Bearer ${viewer.token}`);
      expect(res.statusCode).toBe(404);
    });

    it('admin can access any record by ID', async () => {
      const admin = await register('admin');
      const created = await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send(sample);
      const id = created.body.data._id;
      const res = await request(app).get(`/api/records/${id}`).set('Authorization', `Bearer ${admin.token}`);
      expect(res.statusCode).toBe(200);
    });
  });

  // ── UPDATE ────────────────────────────────────────────────────────────────
  describe('PUT /api/records/:id (admin only)', () => {
    it('admin can update a record', async () => {
      const { token } = await register('admin');
      const created = await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send(sample);
      const res = await request(app).put(`/api/records/${created.body.data._id}`).set('Authorization', `Bearer ${token}`).send({ amount: 9999 });
      expect(res.statusCode).toBe(200);
      expect(res.body.data.amount).toBe(9999);
    });

    it('analyst cannot update a record (403)', async () => {
      const admin = await register('admin');
      const created = await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send(sample);
      const { token } = await register('analyst', '2');
      const res = await request(app).put(`/api/records/${created.body.data._id}`).set('Authorization', `Bearer ${token}`).send({ amount: 1 });
      expect(res.statusCode).toBe(403);
    });
  });

  // ── DELETE ────────────────────────────────────────────────────────────────
  describe('DELETE /api/records/:id (admin only, soft delete)', () => {
    it('admin can soft delete a record', async () => {
      const { token } = await register('admin');
      const created = await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send(sample);
      const id = created.body.data._id;
      const del = await request(app).delete(`/api/records/${id}`).set('Authorization', `Bearer ${token}`);
      expect(del.statusCode).toBe(200);
      // Should not appear in subsequent list
      const list = await request(app).get('/api/records').set('Authorization', `Bearer ${token}`);
      expect(list.body.data.find(r => r._id === id)).toBeUndefined();
    });

    it('analyst cannot delete a record (403)', async () => {
      const admin = await register('admin');
      const created = await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send(sample);
      const { token } = await register('analyst', '2');
      const res = await request(app).delete(`/api/records/${created.body.data._id}`).set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(403);
    });

    it('viewer cannot delete a record (403)', async () => {
      const admin = await register('admin');
      const created = await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send(sample);
      const { token } = await register('viewer', '2');
      const res = await request(app).delete(`/api/records/${created.body.data._id}`).set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(403);
    });
  });
});
