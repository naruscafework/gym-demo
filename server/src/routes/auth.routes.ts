import { Router } from "express";
import {
  changePasswordController,
  loginController,
  logoutAllController,
  logoutController,
  meController,
  memberLoginController,
  memberRegisterController,
  refreshController,
  setupOwnerController,
} from "../controllers/auth.controller.js";
import { authenticate } from "../middleware/auth.js";
import { authRateLimiter, loginRateLimiter } from "../middleware/security.js";
import { validateRequest } from "../middleware/validate.js";
import {
  changePasswordSchema,
  loginSchema,
  memberRegisterSchema,
  setupOwnerSchema,
} from "../validators/auth.validators.js";

const authRouter = Router();

authRouter.use(authRateLimiter);

authRouter.post(
  "/setup-owner",
  loginRateLimiter,
  validateRequest({ body: setupOwnerSchema }),
  setupOwnerController,
);

authRouter.post(
  "/login",
  loginRateLimiter,
  validateRequest({ body: loginSchema }),
  loginController,
);

authRouter.post("/refresh", refreshController);
authRouter.post("/logout", logoutController);
authRouter.post("/logout-all", authenticate, logoutAllController);
authRouter.get("/me", authenticate, meController);

authRouter.post(
  "/change-password",
  authenticate,
  validateRequest({ body: changePasswordSchema }),
  changePasswordController,
);

authRouter.post(
  "/member/register",
  loginRateLimiter,
  validateRequest({ body: memberRegisterSchema }),
  memberRegisterController,
);

authRouter.post(
  "/member/login",
  loginRateLimiter,
  validateRequest({ body: loginSchema }),
  memberLoginController,
);

export { authRouter };
