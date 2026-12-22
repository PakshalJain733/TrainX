import { Router } from 'express';
import {
  sendRegisterOtp,
  verifyRegisterEmailOtp,
  verifyRegisterOtp,
  checkRegistrationStatus,
  sendOtp,
  verifyOtpAndLogin,
  passwordLogin,
  getMe,
  updateProfile,
  changePassword,
  resetPasswordWithOtp,
  getDepartmentsByEmail,
  getCollegeByEmail,
  registerInstitution,
  requestSecureCode,
  getSecureCodeRequests,
  resolveSecureCodeRequest,
  deleteSecureCodeRequest,
  deleteSecureCodeRequestByEmail,
  verifyInstitutionTokenHandler,
  completeInstitutionSetupHandler,
  activateWithCodeHandler,
  forceChangePasswordHandler,
} from '../controllers/auth.controller.js';
import { validateRequestBody } from '../middleware/validation.middleware.js';
import { authenticateToken } from '../middleware/auth.middleware.js';
import { authorizeRoles } from '../middleware/role.middleware.js';
import { ROLES } from '../utils/constants.js';

const router = Router();

// Registration endpoint
// Two-phase: the email OTP must be verified before any account is created.
// The legacy unauthenticated POST /register is intentionally gone so the
// email verification cannot be bypassed.
router.get('/departments-by-email', getDepartmentsByEmail);
router.get('/college-by-email', getCollegeByEmail);
router.get('/registration-status', authenticateToken, checkRegistrationStatus);
router.post('/register/send-otp', validateRequestBody(['email']), sendRegisterOtp);
router.post('/register/verify-email-otp', validateRequestBody(['email', 'otp']), verifyRegisterEmailOtp);
router.post('/register/verify-otp', validateRequestBody(['email']), verifyRegisterOtp);
router.post('/request-secure-code', requestSecureCode);
// Admin & Super Admin protected management of secure code requests
const secureCodeAdminOnly = [authenticateToken, authorizeRoles(ROLES.SUPER_ADMIN, ROLES.COLLEGE_ADMIN)];
router.get('/secure-code-requests', ...secureCodeAdminOnly, getSecureCodeRequests);
router.patch('/secure-code-requests/:id', ...secureCodeAdminOnly, resolveSecureCodeRequest);
router.delete('/secure-code-requests/:id', ...secureCodeAdminOnly, deleteSecureCodeRequest);
router.delete('/secure-code-requests/by-email/:email', ...secureCodeAdminOnly, deleteSecureCodeRequestByEmail);

// Private Institution Setup (Option 1: Private Email Invitation Link)
router.get('/verify-institution-token', verifyInstitutionTokenHandler);
router.post('/complete-institution-setup', validateRequestBody(['token', 'name', 'email', 'password']), completeInstitutionSetupHandler);

// Account Activation with Secure Code (Part 2 & Part 4)
router.post('/activate-with-code', validateRequestBody(['email', 'code', 'password', 'confirmPassword']), activateWithCodeHandler);

// Mandatory Force Password Change on First Login (Part 5)
router.post('/force-change-password', authenticateToken, validateRequestBody(['currentPassword', 'newPassword', 'confirmPassword']), forceChangePasswordHandler);

// OTP & Password Login flows
router.post('/send-otp', sendOtp);
router.post('/verify-otp', verifyOtpAndLogin);
router.post('/login-password', passwordLogin);
router.post('/login', (req, res, next) => {
  if (req.body.password) {
    return passwordLogin(req, res, next);
  }
  return verifyOtpAndLogin(req, res, next);
});

router.get('/me', authenticateToken, getMe);
router.put('/profile', authenticateToken, updateProfile);
router.patch('/profile', authenticateToken, updateProfile);
router.post('/change-password', authenticateToken, changePassword);
router.post('/reset-password-otp', resetPasswordWithOtp);

export default router;

router.post('/register-institution', registerInstitution);

