import { Module } from '@nestjs/common';
import { AdminAuthController } from './admin-auth.controller.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminBusinessesController } from './admin-businesses.controller.js';
import { AdminBusinessesService } from './admin-businesses.service.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';

/** The admin panel (/admin): its own logins, and the firms and firm logins it manages. */
@Module({
  controllers: [AdminAuthController, AdminBusinessesController, AdminUsersController],
  providers: [AdminAuthService, AdminBusinessesService, AdminUsersService],
})
export class AdminModule {}
