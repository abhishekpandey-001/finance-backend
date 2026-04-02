const { Record } = require('../models/Record');
const mongoose = require('mongoose');

/**
 * Build a match stage fragment scoped by role.
 * Admin → no ownership restriction (sees all records).
 * Analyst / Viewer → restricted to their own records only.
 */
const ownershipMatch = (user) =>
  user.role === 'admin' ? {} : { createdBy: new mongoose.Types.ObjectId(String(user._id)) };

// GET /api/dashboard/summary
exports.getSummary = async (req, res, next) => {
  try {
    const { startDate, endDate } = req.query;

    const dateFilter = {};
    if (startDate) dateFilter.$gte = new Date(startDate);
    if (endDate) dateFilter.$lte = new Date(endDate);

    // Base match: exclude soft-deleted + apply ownership scoping
    const matchStage = {
      isDeleted: false,
      ...ownershipMatch(req.user),
    };
    if (Object.keys(dateFilter).length) matchStage.date = dateFilter;

    const [totals, categoryBreakdown, recentActivity] = await Promise.all([
      // Total income, expense, net balance
      Record.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: '$type',
            total: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
      ]),

      // Category-wise totals
      Record.aggregate([
        { $match: matchStage },
        {
          $group: {
            _id: { type: '$type', category: '$category' },
            total: { $sum: '$amount' },
            count: { $sum: 1 },
          },
        },
        { $sort: { total: -1 } },
      ]),

      // 5 most recent records — use find() so the soft-delete pre-hook applies
      Record.find(matchStage)
        .populate('createdBy', 'name')
        .sort({ date: -1 })
        .limit(5)
        .select('amount type category date notes'),
    ]);

    // Format totals
    const summaryMap = { income: 0, expense: 0 };
    totals.forEach((t) => { summaryMap[t._id] = t.total; });
    const netBalance = summaryMap.income - summaryMap.expense;

    // Format category breakdown
    const categories = {};
    categoryBreakdown.forEach(({ _id, total, count }) => {
      if (!categories[_id.type]) categories[_id.type] = [];
      categories[_id.type].push({ category: _id.category, total, count });
    });

    res.status(200).json({
      success: true,
      data: {
        totalIncome: summaryMap.income,
        totalExpense: summaryMap.expense,
        netBalance,
        categoryBreakdown: categories,
        recentActivity,
      },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/dashboard/trends
exports.getTrends = async (req, res, next) => {
  try {
    const { period = 'monthly', year } = req.query;
    const targetYear = year ? Number(year) : new Date().getFullYear();
    const groupByMonth = period === 'monthly';

    // Base match: date range + soft-delete + ownership scoping
    const matchStage = {
      isDeleted: false,
      date: {
        $gte: new Date(`${targetYear}-01-01`),
        $lte: new Date(`${targetYear}-12-31`),
      },
      ...ownershipMatch(req.user),
    };

    const trends = await Record.aggregate([
      { $match: matchStage },
      {
        $group: {
          _id: {
            type: '$type',
            period: groupByMonth
              ? { $month: '$date' }
              : { $week: '$date' },
          },
          total: { $sum: '$amount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.period': 1 } },
    ]);

    const result = { income: [], expense: [] };
    trends.forEach(({ _id, total, count }) => {
      result[_id.type].push({ period: _id.period, total, count });
    });

    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
};
