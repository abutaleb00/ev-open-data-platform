const express = require('express');

const tariffController = require('../controllers/tariffController');
const { protect, restrictTo } = require('../middlewares/authMiddleware');

const router = express.Router();

// These routes were previously wrapped in a "safeMw" helper that replaced any
// middleware resolving to undefined with a pass-through. On an import typo or a
// circular require that would have silently removed the role check instead of
// crashing at boot - a failure mode that is worse than the crash it prevented.
// If a handler is undefined, Express should throw on mount, loudly.

// Every pricing and commercial structure is behind the JWT guard.
router.use(protect);

// Read: Super Admin, Company Admin, Staff.
router.get('/', restrictTo('SUPER_ADMIN', 'COMPANY_ADMIN', 'STAFF'), tariffController.getAllTariffs);
router.get('/:id', restrictTo('SUPER_ADMIN', 'COMPANY_ADMIN', 'STAFF'), tariffController.getTariffById);

// Mutate: Super Admin and Company Admin only.
router.post('/', restrictTo('SUPER_ADMIN', 'COMPANY_ADMIN'), tariffController.createTariff);
router.put('/:id', restrictTo('SUPER_ADMIN', 'COMPANY_ADMIN'), tariffController.updateTariff);
router.delete('/:id', restrictTo('SUPER_ADMIN', 'COMPANY_ADMIN'), tariffController.deleteTariff);

module.exports = router;
