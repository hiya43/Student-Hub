const express = require('express');
const imageController = require('../controllers/imageController');
const { optionalAuth } = require('../middleware/auth');

const router = express.Router();

router.get('/:fileId', optionalAuth, imageController.getImage);

module.exports = router;
