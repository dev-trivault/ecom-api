import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminOnly } from '../../common/auth/decorators.js';
import {
  AdminCreateUserDto,
  AdminSetPasswordDto,
  AdminUpdateUserDto,
  AdminUserQueryDto,
} from './dto/admin-user.dto.js';
import { AdminUsersService } from './admin-users.service.js';

@ApiTags('Admin')
@ApiBearerAuth()
@AdminOnly()
@Controller({ path: 'admin/users', version: '1' })
export class AdminUsersController {
  constructor(private readonly users: AdminUsersService) {}

  @Get()
  @ApiOperation({ summary: 'Logins of every business, or of one' })
  list(@Query() query: AdminUserQueryDto) {
    return this.users.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Add a login to a business' })
  create(@Body() dto: AdminCreateUserDto) {
    return this.users.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change name or email, or turn the login off (logs it out everywhere) or back on' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminUpdateUserDto) {
    return this.users.update(id, dto);
  }

  @Post(':id/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Set a new password (logs the login out everywhere)' })
  async setPassword(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminSetPasswordDto) {
    await this.users.setPassword(id, dto);
  }

  @Post(':id/logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Log the login out of every device' })
  logOutEverywhere(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.logOutEverywhere(id);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move a login to the archive (logs it out everywhere). Its entries are kept.' })
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.archive(id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bring a login back from the archive, on or off as it was' })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.restore(id);
  }
}
