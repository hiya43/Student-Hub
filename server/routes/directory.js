const express = require('express');
const directoryController = require('../controllers/directoryController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/students', directoryController.discoverStudents);
router.get('/students/:id', directoryController.getStudentProfile);
router.post('/students/:id/report', directoryController.reportUser);

module.exports = router;
