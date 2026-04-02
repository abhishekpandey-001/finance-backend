const { body, query, validationResult } = require('express-validator');
const { TYPES, CATEGORIES } = require('../models/Record');

/**
 * Runs express-validator results and returns 400 if any errors
 */
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      errors: errors.array().map((e) => ({ field: e.path, message: e.msg })),
    });
  }
  next();
};

const authValidators = {
  register: [
    body('name').trim().notEmpty().withMessage('Name is required'),
    body('email').isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('password').isLength({ min: 6 }).withMessage('Password must be at least 6 characters'),
    body('role').optional().isIn(['viewer', 'analyst', 'admin']).withMessage('Invalid role'),
  ],
  login: [
    body('email').isEmail().withMessage('Valid email is required').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required'),
  ],
};

const recordValidators = {
  create: [
    body('amount').isFloat({ min: 0.01 }).withMessage('Amount must be a positive number'),
    body('type').isIn(TYPES).withMessage(`Type must be one of: ${TYPES.join(', ')}`),
    body('category').isIn(CATEGORIES).withMessage(`Category must be one of: ${CATEGORIES.join(', ')}`),
    body('date').optional().isISO8601().withMessage('Date must be a valid ISO 8601 date'),
    body('notes').optional().isLength({ max: 500 }).withMessage('Notes cannot exceed 500 characters'),
  ],
  update: [
    body('amount').optional().isFloat({ min: 0.01 }).withMessage('Amount must be a positive number'),
    body('type').optional().isIn(TYPES).withMessage(`Type must be one of: ${TYPES.join(', ')}`),
    body('category').optional().isIn(CATEGORIES).withMessage(`Category must be one of: ${CATEGORIES.join(', ')}`),
    body('date').optional().isISO8601().withMessage('Date must be a valid ISO 8601 date'),
    body('notes').optional().isLength({ max: 500 }).withMessage('Notes cannot exceed 500 characters'),
  ],
};

const userValidators = {
  updateRole: [
    body('role').isIn(['viewer', 'analyst', 'admin']).withMessage('Invalid role'),
  ],
  updateStatus: [
    body('status').isIn(['active', 'inactive']).withMessage('Status must be active or inactive'),
  ],
};

module.exports = { validate, authValidators, recordValidators, userValidators };
