const { Record } = require('../models/Record');

/**
 * Build an ownership filter based on role.
 * Admin → sees all records.
 * Analyst / Viewer → sees only records they created.
 */
const ownershipFilter = (user) =>
  user.role === 'admin' ? {} : { createdBy: user._id };

// GET /api/records
exports.getRecords = async (req, res, next) => {
  try {
    const { page = 1, limit = 10, type, category, startDate, endDate, search } = req.query;

    // Base filter scoped by ownership
    const filter = { ...ownershipFilter(req.user) };

    if (type) filter.type = type;
    if (category) filter.category = category;
    if (startDate || endDate) {
      filter.date = {};
      if (startDate) filter.date.$gte = new Date(startDate);
      if (endDate) filter.date.$lte = new Date(endDate);
    }
    if (search) {
      filter.notes = { $regex: search, $options: 'i' };
    }

    const skip = (Number(page) - 1) * Number(limit);
    const [records, total] = await Promise.all([
      Record.find(filter)
        .populate('createdBy', 'name email')
        .skip(skip)
        .limit(Number(limit))
        .sort({ date: -1 }),
      Record.countDocuments(filter),
    ]);

    res.status(200).json({
      success: true,
      pagination: { total, page: Number(page), limit: Number(limit), pages: Math.ceil(total / limit) },
      data: records,
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/records/:id
exports.getRecordById = async (req, res, next) => {
  try {
    // Scope lookup by ownership so non-admins cannot fetch other users' records by ID
    const filter = { _id: req.params.id, ...ownershipFilter(req.user) };
    const record = await Record.findOne(filter).populate('createdBy', 'name email');
    if (!record) return res.status(404).json({ success: false, message: 'Record not found.' });
    res.status(200).json({ success: true, data: record });
  } catch (err) {
    next(err);
  }
};

// POST /api/records  (admin only)
exports.createRecord = async (req, res, next) => {
  try {
    const record = await Record.create({ ...req.body, createdBy: req.user._id });
    res.status(201).json({ success: true, message: 'Record created.', data: record });
  } catch (err) {
    next(err);
  }
};

// PUT /api/records/:id  (admin only)
exports.updateRecord = async (req, res, next) => {
  try {
    const allowedFields = ['amount', 'type', 'category', 'date', 'notes'];
    const updates = {};
    allowedFields.forEach((f) => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });

    const record = await Record.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });

    if (!record) return res.status(404).json({ success: false, message: 'Record not found.' });
    res.status(200).json({ success: true, message: 'Record updated.', data: record });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/records/:id  (admin only) — soft delete
exports.deleteRecord = async (req, res, next) => {
  try {
    const record = await Record.findByIdAndUpdate(
      req.params.id,
      { isDeleted: true },
      { new: true }
    );
    if (!record) return res.status(404).json({ success: false, message: 'Record not found.' });
    res.status(200).json({ success: true, message: 'Record deleted (soft).' });
  } catch (err) {
    next(err);
  }
};
