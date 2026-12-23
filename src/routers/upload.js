import { Router } from 'express';
import * as upload from '../controllers/upload.js';
import { requireSession } from '../middleware/access.js';
import { singleFileUpload } from '../middleware/upload.js';

const router = Router();
router.post('/uploads', requireSession, singleFileUpload, upload.create);

export default router;
