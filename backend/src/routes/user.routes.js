import express from 'express';
import { 
  sendSignupVerification, 
  verifySignupCode, 
  login, 
  sendForgotPasswordCode, 
  verifyForgotPasswordCode, 
  resetPassword,
  getUserBookings,
  getAvailableProperties,
  getPropertyDetails,
  uploadPaymentScreenshot,
  getBookingDetails,
  cancelUserBooking
} from '../controllers/user.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';

const router = express.Router();

// Signup flow
router.post('/signup/send-code', sendSignupVerification);
router.post('/signup/verify-code', verifySignupCode);

// Login
router.post('/login', login);

// Forgot password flow
router.post('/forgot-password/send-code', sendForgotPasswordCode);
router.post('/forgot-password/verify-code', verifyForgotPasswordCode);
router.post('/forgot-password/reset', resetPassword);

// Booking endpoints (require authentication)
router.get('/bookings', authenticate, getUserBookings);
router.get('/bookings/:booking_id', authenticate, getBookingDetails);
router.post('/bookings/cancel', authenticate, cancelUserBooking);
router.post('/bookings/upload-payment', authenticate, uploadPaymentScreenshot);

// Property endpoints
router.get('/properties/available', getAvailableProperties);
router.get('/properties/:property_id', getPropertyDetails);

export default router;