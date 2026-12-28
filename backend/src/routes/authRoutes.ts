import { Router } from 'express';
import {
  signup,
  login,
  adminLogin,
  logout,
  me,
  updateProfile,
  uploadAvatar,
  removeAvatar,
  changePassword,
  forgotPassword,
  verifyOtp,
  resetPassword,
  startMobileSignup,
  resendMobileSignupCode,
  verifyMobileSignup,
  loginWithMobile,
  mobileSignupConfig,
  googleConfig,
  googleSignIn,
  completeOnboarding,
  setAge,
} from '../controllers/authController';
import { identifyUser, requireAuth } from '../middleware/auth';
import { uploadAvatarImage } from '../middleware/upload';
import {
  loginRateLimiter,
  loginAccountRateLimiter,
  signupRateLimiter,
  forgotPasswordRateLimiter,
  verifyOtpRateLimiter,
  phoneOtpSendRateLimiter,
  phoneOtpVerifyRateLimiter,
} from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import {
  loginSchema,
  signupSchema,
  updateProfileSchema,
  changePasswordSchema,
  forgotPasswordSchema,
  verifyOtpSchema,
  resetPasswordSchema,
  mobileSignupStartSchema,
  mobileSignupResendSchema,
  mobileSignupVerifySchema,
  mobileLoginSchema,
  googleSignInSchema,
  completeOnboardingSchema,
  setAgeSchema,
} from '../validators/authValidators';

const router = Router();

router.post('/signup', signupRateLimiter, validate({ body: signupSchema }), signup);
router.post('/login', loginRateLimiter, loginAccountRateLimiter, validate({ body: loginSchema }), login);
// The admin panel's own sign-in page: same password check, administrator accounts only.
router.post('/admin/login', loginRateLimiter, loginAccountRateLimiter, validate({ body: loginSchema }), adminLogin);

// Mobile-number signup (OTP-verified) and login. All public; see phoneSignupService.
router.get('/signup/mobile/config', mobileSignupConfig);
router.post('/signup/mobile', phoneOtpSendRateLimiter, validate({ body: mobileSignupStartSchema }), startMobileSignup);
router.post('/signup/mobile/resend', phoneOtpSendRateLimiter, validate({ body: mobileSignupResendSchema }), resendMobileSignupCode);
router.post('/signup/mobile/verify', phoneOtpVerifyRateLimiter, validate({ body: mobileSignupVerifySchema }), verifyMobileSignup);
router.post('/login/mobile', loginRateLimiter, loginAccountRateLimiter, validate({ body: mobileLoginSchema }), loginWithMobile);

// "Continue with Google" (ID-token flow, verified server-side) and first-time onboarding.
router.get('/google/config', googleConfig);
router.post('/google', loginRateLimiter, validate({ body: googleSignInSchema }), googleSignIn);
router.post('/onboarding', requireAuth, validate({ body: completeOnboardingSchema }), completeOnboarding);
// The age of an account that has none yet; once only.
router.post('/age', requireAuth, validate({ body: setAgeSchema }), setAge);
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, me);
router.patch('/me', requireAuth, validate({ body: updateProfileSchema }), updateProfile);
router.post('/me/avatar', requireAuth, uploadAvatarImage, uploadAvatar);
router.delete('/me/avatar', requireAuth, removeAvatar);
router.post(
  '/change-password',
  requireAuth,
  // Rate limited like signing in: both take a password and both can be guessed at.
  loginRateLimiter,
  validate({ body: changePasswordSchema }),
  changePassword,
);
router.post(
  '/forgot-password',
  // Also used for "Resend OTP" — the frontend just calls this endpoint again.
  forgotPasswordRateLimiter,
  validate({ body: forgotPasswordSchema }),
  // Signed in, these three only work for that account — see assertOwnReset in the controller.
  identifyUser,
  forgotPassword,
);
router.post(
  '/verify-otp',
  verifyOtpRateLimiter,
  validate({ body: verifyOtpSchema }),
  identifyUser,
  verifyOtp,
);
router.post(
  '/reset-password',
  // Rate limited like signing in: both take a password and both can be guessed at.
  loginRateLimiter,
  validate({ body: resetPasswordSchema }),
  identifyUser,
  resetPassword,
);

export default router;
