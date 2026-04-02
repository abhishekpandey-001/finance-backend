process.env.JWT_SECRET = 'test_secret_key_32chars_minimum!!';
process.env.JWT_EXPIRE = '1d';
process.env.NODE_ENV = 'test';

const request = require('supertest');

jest.mock('mongoose', () => {
  const actual = jest.requireActual('mongoose');
  // Return a fake ObjectId constructor so ownershipMatch in controller works
  return {
    ...actual,
    connect: jest.fn().mockResolvedValue(true),
    Types: {
      ...actual.Types,
      ObjectId: function(id) { return String(id); },
    },
  };
});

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
  MockUser.create = async (d) => { const u = new MockUser(d); await u.save(); return u; };
  MockUser.findOne = ({ email } = {}) => ({ select: () => Promise.resolve(users.find(u => u.email === email) || null) });
  MockUser.findById = (id) => Promise.resolve(users.find(u => u._id === id) || null);
  return { User: MockUser, ROLES: ['viewer', 'analyst', 'admin'] };
});

jest.mock('../src/models/Record', () => {
  class MockRecord {
    constructor(data) {
      Object.assign(this, data);
      this._id = 'r_' + Math.random().toString(36).slice(2);
      this.isDeleted = false;
      this.date = new Date(data.date || Date.now());
      if (data.createdBy) this.createdBy = String(data.createdBy);
    }
  }

  const applyMatch = (match) => records.filter(r => {
    if (r.isDeleted) return false;
    if (match.createdBy && String(r.createdBy) !== String(match.createdBy)) return false;
    return true;
  });

  MockRecord.create = async (d) => { const r = new MockRecord(d); records.push(r); return r; };

  MockRecord.find = (match = {}) => {
    let _limit = Infinity;
    const q = {
      populate() { return this; },
      sort() { return this; },
      limit(n) { _limit = n; return this; },
      select() { return this; },
      then(res, rej) {
        return Promise.resolve(applyMatch(match).slice(0, _limit)).then(res, rej);
      },
      [Symbol.toStringTag]: 'Promise',
    };
    return q;
  };

  MockRecord.countDocuments = (match = {}) => Promise.resolve(applyMatch(match).length);

  MockRecord.aggregate = (pipeline) => {
    const matchStage = (pipeline.find(s => s.$match) || {}).$match || {};
    const groupStage = (pipeline.find(s => s.$group) || {}).$group;
    if (!groupStage) return Promise.resolve([]);

    const filtered = applyMatch(matchStage);
    const idDef = groupStage._id;

    // totals by type
    if (typeof idDef === 'string' && idDef === '$type') {
      const map = {};
      filtered.forEach(r => { map[r.type] = (map[r.type] || 0) + r.amount; });
      return Promise.resolve(Object.entries(map).map(([_id, total]) => ({ _id, total, count: 1 })));
    }
    // category breakdown
    if (idDef && idDef.type && idDef.category) {
      const map = {};
      filtered.forEach(r => {
        const k = `${r.type}__${r.category}`;
        if (!map[k]) map[k] = { _id: { type: r.type, category: r.category }, total: 0, count: 0 };
        map[k].total += r.amount;
        map[k].count++;
      });
      return Promise.resolve(Object.values(map));
    }
    // trends
    if (idDef && idDef.type && idDef.period !== undefined) {
      return Promise.resolve([]);
    }
    return Promise.resolve([]);
  };

  return { Record: MockRecord, TYPES: ['income', 'expense'], CATEGORIES: ['salary', 'rent', 'other'] };
});

const app = require('../src/app');

const register = (role, suffix = '') =>
  request(app).post('/api/auth/register').send({
    name: role + suffix, email: `${role}${suffix}@d.com`, password: 'password123', role,
  }).then(r => ({ token: r.body.token, userId: r.body.user?.id }));

beforeEach(() => { users.length = 0; records.length = 0; });

describe('Dashboard Endpoints', () => {
  describe('GET /api/dashboard/summary — ownership scoping', () => {
    it('admin sees totals across ALL records', async () => {
      const admin = await register('admin');
      // Seed records owned by admin
      await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send({ amount: 5000, type: 'income', category: 'salary', date: '2024-06-01' });
      await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send({ amount: 1200, type: 'expense', category: 'rent', date: '2024-06-05' });

      const res = await request(app).get('/api/dashboard/summary').set('Authorization', `Bearer ${admin.token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.totalIncome).toBe(5000);
      expect(res.body.data.totalExpense).toBe(1200);
      expect(res.body.data.netBalance).toBe(3800);
    });

    it("viewer sees only their own data (zero when they have none)", async () => {
      const admin = await register('admin');
      // Admin creates records — viewer should NOT see these
      await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send({ amount: 5000, type: 'income', category: 'salary', date: '2024-06-01' });

      const viewer = await register('viewer', '2');
      const res = await request(app).get('/api/dashboard/summary').set('Authorization', `Bearer ${viewer.token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.totalIncome).toBe(0);
      expect(res.body.data.totalExpense).toBe(0);
      expect(res.body.data.netBalance).toBe(0);
    });

    it('analyst sees only their own data', async () => {
      const admin = await register('admin');
      await request(app).post('/api/records').set('Authorization', `Bearer ${admin.token}`).send({ amount: 5000, type: 'income', category: 'salary', date: '2024-06-01' });

      const analyst = await register('analyst', '2');
      const res = await request(app).get('/api/dashboard/summary').set('Authorization', `Bearer ${analyst.token}`);
      expect(res.statusCode).toBe(200);
      // Analyst owns no records, should see zero
      expect(res.body.data.totalIncome).toBe(0);
    });

    it('includes category breakdown', async () => {
      const { token } = await register('admin');
      await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send({ amount: 5000, type: 'income', category: 'salary', date: '2024-06-01' });
      const res = await request(app).get('/api/dashboard/summary').set('Authorization', `Bearer ${token}`);
      expect(res.body.data.categoryBreakdown).toBeDefined();
    });

    it('includes recent activity', async () => {
      const { token } = await register('admin');
      await request(app).post('/api/records').set('Authorization', `Bearer ${token}`).send({ amount: 5000, type: 'income', category: 'salary', date: '2024-06-01' });
      const res = await request(app).get('/api/dashboard/summary').set('Authorization', `Bearer ${token}`);
      expect(res.body.data.recentActivity.length).toBeGreaterThan(0);
    });

    it('returns 401 when unauthenticated', async () => {
      const res = await request(app).get('/api/dashboard/summary');
      expect(res.statusCode).toBe(401);
    });
  });

  describe('GET /api/dashboard/trends', () => {
    it('returns trend structure for given year', async () => {
      const { token } = await register('admin');
      const res = await request(app).get('/api/dashboard/trends?period=monthly&year=2024').set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
      expect(res.body.data.income).toBeDefined();
      expect(res.body.data.expense).toBeDefined();
    });

    it('viewer can access trends (scoped to own data)', async () => {
      const { token } = await register('viewer');
      const res = await request(app).get('/api/dashboard/trends').set('Authorization', `Bearer ${token}`);
      expect(res.statusCode).toBe(200);
    });
  });
});
