const express = require('express');
const router = express.Router();
const { register, login, getMe } = require('../controllers/authController');
const { protect } = require('../middleware/auth');
const { authValidators, validate } = require('../middleware/validators');

router.post('/register', authValidators.register, validate, register);
router.post('/login', authValidators.login, validate, login);
router.get('/me', protect, getMe);

module.exports = router;
