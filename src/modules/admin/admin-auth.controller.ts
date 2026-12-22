import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { Env } from '../../config/env.js';
import type { AuthAdmin } from '../../common/auth/auth-user.js';
import { ADMIN_COOKIES, clearSessionCookies, readCookie, setSessionCookies } from '../../common/auth/cookies.js';
import { AdminOnly, CurrentAdmin, Public } from '../../common/auth/decorators.js';
import { clientMeta, type IssuedTokens } from '../../common/auth/tokens.js';
import { ChangePasswordDto, LoginDto, RefreshDto } from '../auth/dto/auth.dto.js';
import { AdminAuthService } from './admin-auth.service.js';

@ApiTags('Admin')
@AdminOnly()
@Controller({ path: 'admin/auth', version: '1' })
export class AdminAuthController {
  constructor(
    private readonly auth: AdminAuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log in to the admin panel' })
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { tokens, authAdmin } = await this.auth.login(dto, clientMeta(req));
    this.setCookies(res, tokens);
    return {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.accessTokenExpiresIn,
      ...(await this.auth.me(authAdmin)),
    };
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Get a new admin access token using the refresh token (cookie or body)' })
  async refresh(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      const tokens = await this.auth.refresh(dto.refreshToken ?? readCookie(req, ADMIN_COOKIES.refresh), clientMeta(req));
      this.setCookies(res, tokens);
      return {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        expiresIn: tokens.accessTokenExpiresIn,
      };
    } catch (error) {
      this.clearCookies(res);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Log out of the admin panel on this device' })
  async logout(@Body() dto: RefreshDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(dto.refreshToken ?? readCookie(req, ADMIN_COOKIES.refresh));
    this.clearCookies(res);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'The signed-in admin' })
  me(@CurrentAdmin() admin: AuthAdmin) {
    return this.auth.me(admin);
  }

  @ApiBearerAuth()
  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Change your admin password (logs out your other devices)' })
  async changePassword(@CurrentAdmin() admin: AuthAdmin, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(admin, dto);
  }

  private setCookies(res: Response, tokens: IssuedTokens) {
    setSessionCookies(res, ADMIN_COOKIES, tokens, this.config.get('COOKIE_SECURE_RESOLVED', { infer: true }));
  }

  private clearCookies(res: Response) {
    clearSessionCookies(res, ADMIN_COOKIES, this.config.get('COOKIE_SECURE_RESOLVED', { infer: true }));
  }
}
