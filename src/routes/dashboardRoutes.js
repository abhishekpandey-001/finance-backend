const express = require('express');
const router = express.Router();
const { getSummary, getTrends } = require('../controllers/dashboardController');
const { protect, authorize } = require('../middleware/auth');

router.use(protect);

// Viewer, analyst, admin can all view dashboard
router.get('/summary', authorize('viewer', 'analyst', 'admin'), getSummary);
router.get('/trends', authorize('viewer', 'analyst', 'admin'), getTrends);

module.exports = router;
