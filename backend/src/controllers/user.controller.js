import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import db from '../models/index.js';
import { sendVerificationEmail, generateVerificationCode } from '../utils/emailService.js';
import cloudinary from '../utils/cloudinary.js';

const { User, sequelize } = db;

// Send verification code for signup
export const sendSignupVerification = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { name, email, phone_number, password, cnic } = req.body;

    // Validate required fields
    if (!email || !phone_number || !password) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Missing required fields: email, phone_number, password' });
    }

    // Validate CNIC format (if provided)
    if (cnic && !/^\d{13}$/.test(cnic)) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Invalid CNIC: must be exactly 13 digits' });
    }

    // Check if email already exists and is verified
    const existingUser = await User.findOne({ where: { email }, transaction });
    if (existingUser && existingUser.is_email_verified) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Email already registered and verified' });
    }

    // Generate verification code
    const verificationCode = generateVerificationCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    if (existingUser) {
      // Update existing unverified user
      await existingUser.update({
        name,
        phone_number,
        password: hashedPassword,
        cnic,
        verification_code: verificationCode,
        verification_code_expires: expiresAt,
      }, { transaction });
    } else {
      // Create new user
      await User.create({
        name,
        email,
        phone_number,
        password: hashedPassword,
        cnic,
        verification_code: verificationCode,
        verification_code_expires: expiresAt,
        is_email_verified: false,
        created_at: new Date(),
      }, { transaction });
    }

    // Send verification email
    const emailResult = await sendVerificationEmail(email, verificationCode, 'signup');
    if (!emailResult.success) {
      await transaction.rollback();
      return res.status(500).json({ error: 'Failed to send verification email' });
    }

    await transaction.commit();

    res.status(200).json({
      message: 'Verification code sent to your email',
      email: email,
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error sending signup verification:', error);
    res.status(500).json({ error: 'Failed to send verification code', details: error.message });
  }
};

// Verify signup code and complete registration
export const verifySignupCode = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { email, code } = req.body;

    if (!email || !code) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Email and verification code are required' });
    }

    // Find user with verification code
    const user = await User.findOne({ 
      where: { 
        email,
        verification_code: code,
      }, 
      transaction 
    });

    if (!user) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Invalid verification code' });
    }

    // Check if code is expired
    if (new Date() > user.verification_code_expires) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Verification code has expired' });
    }

    // Verify user and clear verification code
    await user.update({
      is_email_verified: true,
      verification_code: null,
      verification_code_expires: null,
    }, { transaction });

    await transaction.commit();

    // Generate JWT token
    const token = jwt.sign(
      { user_id: user.user_id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: '1d' }
    );

    res.status(201).json({
      message: 'User registered successfully',
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        phone_number: user.phone_number,
        cnic: user.cnic,
        is_email_verified: user.is_email_verified,
        created_at: user.created_at,
      },
      token,
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error verifying signup code:', error);
    res.status(500).json({ error: 'Failed to verify code', details: error.message });
  }
};

// Login a user
export const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validate required fields
    if (!email || !password) {
      return res.status(400).json({ error: 'Missing required fields: email, password' });
    }

    // Find user by email
    const user = await User.findOne({ where: { email } });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Check if email is verified
    if (!user.is_email_verified) {
      return res.status(401).json({ error: 'Please verify your email before logging in' });
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Generate JWT token
    const token = jwt.sign(
      { user_id: user.user_id, email: user.email },
      process.env.JWT_SECRET,
      { expiresIn: '1d' }
    );

    // Return response
    res.status(200).json({
      message: 'Login successful',
      user: {
        user_id: user.user_id,
        name: user.name,
        email: user.email,
        phone_number: user.phone_number,
        cnic: user.cnic,
        is_email_verified: user.is_email_verified,
        created_at: user.created_at,
      },
      token,
    });
  } catch (error) {
    console.error('Error logging in user:', error);
    res.status(500).json({ error: 'Failed to login', details: error.message });
  }
};



// Send forgot password code
export const sendForgotPasswordCode = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { email } = req.body;

    if (!email) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Email is required' });
    }

    // Find user by email
    const user = await User.findOne({ where: { email }, transaction });
    if (!user) {
      await transaction.rollback();
      return res.status(404).json({ error: 'User with this email does not exist' });
    }

    if (!user.is_email_verified) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Email is not verified. Please complete registration first.' });
    }

    // Generate reset code
    const resetCode = generateVerificationCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Update user with reset code
    await user.update({
      reset_password_code: resetCode,
      reset_password_expires: expiresAt,
    }, { transaction });

    // Send reset email
    const emailResult = await sendVerificationEmail(email, resetCode, 'forgot_password');
    if (!emailResult.success) {
      await transaction.rollback();
      return res.status(500).json({ error: 'Failed to send reset code email' });
    }

    await transaction.commit();

    res.status(200).json({
      message: 'Password reset code sent to your email',
      email: email,
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error sending forgot password code:', error);
    res.status(500).json({ error: 'Failed to send reset code', details: error.message });
  }
};

// Verify forgot password code
export const verifyForgotPasswordCode = async (req, res) => {
  try {
    const { email, code } = req.body;

    if (!email || !code) {
      return res.status(400).json({ error: 'Email and reset code are required' });
    }

    // Find user with reset code
    const user = await User.findOne({ 
      where: { 
        email,
        reset_password_code: code,
      } 
    });

    if (!user) {
      return res.status(400).json({ error: 'Invalid reset code' });
    }

    // Check if code is expired
    if (new Date() > user.reset_password_expires) {
      return res.status(400).json({ error: 'Reset code has expired' });
    }

    res.status(200).json({
      message: 'Reset code verified successfully',
      email: email,
      canResetPassword: true,
    });
  } catch (error) {
    console.error('Error verifying forgot password code:', error);
    res.status(500).json({ error: 'Failed to verify reset code', details: error.message });
  }
};

// Reset password
export const resetPassword = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { email, code, password, confirmPassword } = req.body;

    if (!email || !code || !password || !confirmPassword) {
      await transaction.rollback();
      return res.status(400).json({ error: 'All fields are required' });
    }

    if (password !== confirmPassword) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Passwords do not match' });
    }

    if (password.length < 6) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    // Find user with reset code
    const user = await User.findOne({ 
      where: { 
        email,
        reset_password_code: code,
      },
      transaction 
    });

    if (!user) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Invalid reset code' });
    }

    // Check if code is expired
    if (new Date() > user.reset_password_expires) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Reset code has expired' });
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Update user password and clear reset code
    await user.update({
      password: hashedPassword,
      reset_password_code: null,
      reset_password_expires: null,
    }, { transaction });

    await transaction.commit();

    res.status(200).json({
      message: 'Password reset successfully',
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error resetting password:', error);
    res.status(500).json({ error: 'Failed to reset password', details: error.message });
  }
};


// Get user's bookings
export const getUserBookings = async (req, res) => {
  try {
    const { user_id } = req.user;
    const { status, page = 1, limit = 10 } = req.query;

    if (!user_id) {
      return res.status(401).json({ error: 'User ID not found in authentication data' });
    }

    const offset = (page - 1) * limit;
    const whereClause = { user_id };

    if (status && status !== 'all') {
      whereClause.status = status;
    }

    const bookings = await db.Booking.findAndCountAll({
      where: whereClause,
      include: [
        {
          model: db.Property,
          attributes: ['property_id', 'name', 'address', 'city', 'type', 'max_occupancy'],
          required: false
        }
      ],
      order: [['booking_date', 'DESC']],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    const formattedBookings = bookings.rows.map(booking => ({
      booking_id: booking.booking_id,
      property_id: booking.property_id,
      property_name: booking.Property?.name || 'N/A',
      property_address: booking.Property?.address || 'N/A',
      property_city: booking.Property?.city || 'N/A',
      property_type: booking.Property?.type || 'N/A',
      booking_date: booking.booking_date,
      shift_type: booking.shift_type,
      total_cost: booking.total_cost,
      status: booking.status,
      payment_screenshot_url: booking.payment_screenshot_url,
      booking_source: booking.booking_source,
      booked_at: booking.booked_at,
      created_at: booking.created_at,
      updated_at: booking.updated_at
    }));

    res.status(200).json({
      message: 'User bookings retrieved successfully',
      bookings: formattedBookings,
      pagination: {
        total: bookings.count,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(bookings.count / limit)
      }
    });
  } catch (error) {
    console.error('Error retrieving user bookings:', error);
    res.status(500).json({ error: 'Failed to retrieve bookings', details: error.message });
  }
};

// Get available properties for booking
export const getAvailableProperties = async (req, res) => {
  try {
    const { city, type, page = 1, limit = 10 } = req.query;
    const offset = (page - 1) * limit;

    const whereClause = {};
    if (city) whereClause.city = city;
    if (type) whereClause.type = type;

    const properties = await db.Property.findAndCountAll({
      where: whereClause,
      include: [
        {
          model: db.PropertyPricing,
          attributes: ['pricing_id', 'season_start_date', 'season_end_date'],
          required: false
        },
        {
          model: db.PropertyAmenity,
          attributes: ['amenity_id', 'type', 'value'],
          required: false
        },
        {
          model: db.PropertyImage,
          attributes: ['image_id', 'image_url'],
          required: false,
          limit: 3
        }
      ],
      attributes: ['property_id', 'name', 'description', 'address', 'city', 'province', 'country', 'max_occupancy', 'type', 'advance_percentage'],
      limit: parseInt(limit),
      offset: parseInt(offset)
    });

    const formattedProperties = properties.rows.map(property => ({
      property_id: property.property_id,
      name: property.name,
      description: property.description,
      address: property.address,
      city: property.city,
      province: property.province,
      country: property.country,
      max_occupancy: property.max_occupancy,
      type: property.type,
      advance_percentage: property.advance_percentage,
      pricing: property.PropertyPricings?.[0] || null,
      amenities: property.PropertyAmenities || [],
      images: property.PropertyImages || []
    }));

    res.status(200).json({
      message: 'Available properties retrieved successfully',
      properties: formattedProperties,
      pagination: {
        total: properties.count,
        page: parseInt(page),
        limit: parseInt(limit),
        totalPages: Math.ceil(properties.count / limit)
      }
    });
  } catch (error) {
    console.error('Error retrieving available properties:', error);
    res.status(500).json({ error: 'Failed to retrieve properties', details: error.message });
  }
};

// Get property details with pricing and availability
export const getPropertyDetails = async (req, res) => {
  try {
    const { property_id } = req.params;

    if (!property_id) {
      return res.status(400).json({ error: 'Property ID is required' });
    }

    const property = await db.Property.findOne({
      where: { property_id },
      include: [
        {
          model: db.PropertyPricing,
          include: [
            {
              model: db.PropertyShiftPricing,
              attributes: ['id', 'day_of_week', 'shift_type', 'price']
            }
          ]
        },
        {
          model: db.PropertyAmenity,
          attributes: ['amenity_id', 'type', 'value']
        },
        {
          model: db.PropertyImage,
          attributes: ['image_id', 'image_url']
        },
        {
          model: db.PropertyVideo,
          attributes: ['video_id', 'video_url']
        }
      ]
    });

    if (!property) {
      return res.status(404).json({ error: 'Property not found' });
    }

    res.status(200).json({
      message: 'Property details retrieved successfully',
      property: {
        property_id: property.property_id,
        name: property.name,
        description: property.description,
        address: property.address,
        city: property.city,
        province: property.province,
        country: property.country,
        contact_person: property.contact_person,
        contact_number: property.contact_number,
        email: property.email,
        max_occupancy: property.max_occupancy,
        type: property.type,
        advance_percentage: property.advance_percentage,
        pricing: property.PropertyPricings || [],
        amenities: property.PropertyAmenities || [],
        images: property.PropertyImages || [],
        videos: property.PropertyVideos || []
      }
    });
  } catch (error) {
    console.error('Error retrieving property details:', error);
    res.status(500).json({ error: 'Failed to retrieve property details', details: error.message });
  }
};

// Upload payment screenshot for a booking
export const uploadPaymentScreenshot = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { user_id } = req.user;
    const { booking_id } = req.body;

    if (!user_id) {
      await transaction.rollback();
      return res.status(401).json({ error: 'User ID not found in authentication data' });
    }

    if (!booking_id) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Booking ID is required' });
    }

    if (!req.file) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Payment screenshot file is required' });
    }

    // Find booking and verify it belongs to the user
    const booking = await db.Booking.findOne({
      where: { booking_id, user_id },
      transaction
    });

    if (!booking) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Booking not found or does not belong to this user' });
    }

    // Upload to Cloudinary
    const imageBuffer = req.file.buffer.toString('base64');
    const result = await cloudinary.uploader.upload(
      `data:${req.file.mimetype};base64,${imageBuffer}`,
      {
        folder: `huts_and_farms/bookings/${booking_id}/payment_screenshots`,
        resource_type: 'image'
      }
    );

    // Update booking with screenshot URL
    await booking.update(
      { payment_screenshot_url: result.secure_url, updated_at: new Date() },
      { transaction }
    );

    await transaction.commit();

    res.status(200).json({
      message: 'Payment screenshot uploaded successfully',
      booking: {
        booking_id: booking.booking_id,
        payment_screenshot_url: result.secure_url
      }
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error uploading payment screenshot:', error);
    res.status(500).json({ error: 'Failed to upload payment screenshot', details: error.message });
  }
};

// Get booking details
export const getBookingDetails = async (req, res) => {
  try {
    const { user_id } = req.user;
    const { booking_id } = req.params;

    if (!user_id) {
      return res.status(401).json({ error: 'User ID not found in authentication data' });
    }

    if (!booking_id) {
      return res.status(400).json({ error: 'Booking ID is required' });
    }

    const booking = await db.Booking.findOne({
      where: { booking_id, user_id },
      include: [
        {
          model: db.Property,
          attributes: ['property_id', 'name', 'address', 'city', 'type', 'max_occupancy', 'contact_number', 'email'],
          required: false
        },
        {
          model: db.User,
          attributes: ['user_id', 'name', 'email', 'phone_number', 'cnic'],
          required: false
        }
      ]
    });

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }

    res.status(200).json({
      message: 'Booking details retrieved successfully',
      booking: {
        booking_id: booking.booking_id,
        user_id: booking.user_id,
        user_name: booking.User?.name || 'N/A',
        user_email: booking.User?.email || 'N/A',
        user_phone_number: booking.User?.phone_number || 'N/A',
        user_cnic: booking.User?.cnic || 'N/A',
        property_id: booking.property_id,
        property_name: booking.Property?.name || 'N/A',
        property_address: booking.Property?.address || 'N/A',
        property_city: booking.Property?.city || 'N/A',
        property_type: booking.Property?.type || 'N/A',
        property_contact: booking.Property?.contact_number || 'N/A',
        property_email: booking.Property?.email || 'N/A',
        booking_date: booking.booking_date,
        shift_type: booking.shift_type,
        total_cost: booking.total_cost,
        status: booking.status,
        payment_screenshot_url: booking.payment_screenshot_url,
        booking_source: booking.booking_source,
        booked_at: booking.booked_at,
        created_at: booking.created_at,
        updated_at: booking.updated_at
      }
    });
  } catch (error) {
    console.error('Error retrieving booking details:', error);
    res.status(500).json({ error: 'Failed to retrieve booking details', details: error.message });
  }
};

// Cancel user's booking
export const cancelUserBooking = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { user_id } = req.user;
    const { booking_id } = req.body;

    if (!user_id) {
      await transaction.rollback();
      return res.status(401).json({ error: 'User ID not found in authentication data' });
    }

    if (!booking_id) {
      await transaction.rollback();
      return res.status(400).json({ error: 'Booking ID is required' });
    }

    // Find booking and verify it belongs to the user
    const booking = await db.Booking.findOne({
      where: { booking_id, user_id },
      transaction
    });

    if (!booking) {
      await transaction.rollback();
      return res.status(404).json({ error: 'Booking not found or does not belong to this user' });
    }

    // Check if booking can be cancelled
    if (booking.status === 'Cancelled') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Booking is already cancelled' });
    }

    if (booking.status === 'Completed') {
      await transaction.rollback();
      return res.status(400).json({ error: 'Cannot cancel a completed booking' });
    }

    // Update booking status to Cancelled
    await booking.update(
      { status: 'Cancelled', updated_at: new Date() },
      { transaction }
    );

    await transaction.commit();

    res.status(200).json({
      message: 'Booking cancelled successfully',
      booking: {
        booking_id: booking.booking_id,
        status: booking.status,
        updated_at: booking.updated_at
      }
    });
  } catch (error) {
    await transaction.rollback();
    console.error('Error cancelling booking:', error);
    res.status(500).json({ error: 'Failed to cancel booking', details: error.message });
  }
};
