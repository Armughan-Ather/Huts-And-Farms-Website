import express from 'express';
import { 
  cancelBooking, 
  completeBooking, 
  confirmBooking, 
  createBooking, 
  viewPropertyBookings,
  updateBookingStatus,
  updateBookingStatusLocal,
  createUserBooking
} from '../controllers/booking.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { verifyPropertyToken } from '../middlewares/propertyAuth.middleware.js';
const router = express.Router();

// Property/Owner endpoints
router.post('/create', verifyPropertyToken, createBooking);
router.get('/', verifyPropertyToken, viewPropertyBookings);
router.post('/complete', verifyPropertyToken, completeBooking);
router.post('/cancel', verifyPropertyToken, cancelBooking);
router.post('/confirm', verifyPropertyToken, confirmBooking);
router.post('/update-status', verifyPropertyToken, updateBookingStatus);
router.post('/update-status-local', verifyPropertyToken, updateBookingStatusLocal);

// User endpoints
router.post('/user/create', authenticate, createUserBooking);

export default router;