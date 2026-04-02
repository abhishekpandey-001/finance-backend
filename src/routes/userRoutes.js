const express = require('express');
const router = express.Router();
const {
  getAllUsers, getUserById, updateUserRole, updateUserStatus, deleteUser,
} = require('../controllers/userController');
const { protect, authorize } = require('../middleware/auth');
const { userValidators, validate } = require('../middleware/validators');

// All user management routes require admin role
router.use(protect, authorize('admin'));

router.get('/', getAllUsers);
router.get('/:id', getUserById);
router.patch('/:id/role', userValidators.updateRole, validate, updateUserRole);
router.patch('/:id/status', userValidators.updateStatus, validate, updateUserStatus);
router.delete('/:id', deleteUser);

module.exports = router;
