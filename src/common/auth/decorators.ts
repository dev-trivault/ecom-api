import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthAdmin, AuthUser } from './auth-user.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const IS_ADMIN_KEY = 'isAdmin';

/** Skip authentication for this route (login, forgot password, health ...). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Admin panel routes: they take an admin login's token instead of a firm login's. Put it on the controller. */
export const AdminOnly = () => SetMetadata(IS_ADMIN_KEY, true);

/** Injects the authenticated caller. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const request = ctx.switchToHttp().getRequest<Request & { user: AuthUser }>();
  return request.user;
});

/** Injects the signed-in admin on @AdminOnly() routes. */
export const CurrentAdmin = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthAdmin => {
  const request = ctx.switchToHttp().getRequest<Request & { admin: AuthAdmin }>();
  return request.admin;
});
