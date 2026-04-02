const express = require('express');
const router = express.Router();
const {
  getRecords, getRecordById, createRecord, updateRecord, deleteRecord,
} = require('../controllers/recordController');
const { protect, authorize } = require('../middleware/auth');
const { recordValidators, validate } = require('../middleware/validators');

router.use(protect);

// All authenticated roles can read — data is scoped by ownership inside the controller
router.get('/', authorize('viewer', 'analyst', 'admin'), getRecords);
router.get('/:id', authorize('viewer', 'analyst', 'admin'), getRecordById);

// Only admin can create, update, or delete records
router.post('/', authorize('admin'), recordValidators.create, validate, createRecord);
router.put('/:id', authorize('admin'), recordValidators.update, validate, updateRecord);
router.delete('/:id', authorize('admin'), deleteRecord);

module.exports = router;
