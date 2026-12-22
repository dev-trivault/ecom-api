import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminOnly } from '../../common/auth/decorators.js';
import { AdminBusinessQueryDto, AdminCreateBusinessDto, AdminUpdateBusinessDto } from './dto/admin-business.dto.js';
import { AdminBusinessesService } from './admin-businesses.service.js';

@ApiTags('Admin')
@ApiBearerAuth()
@AdminOnly()
@Controller({ path: 'admin/businesses', version: '1' })
export class AdminBusinessesController {
  constructor(private readonly businesses: AdminBusinessesService) {}

  @Get()
  @ApiOperation({ summary: 'Every business, with how many users it has' })
  list(@Query() query: AdminBusinessQueryDto) {
    return this.businesses.list(query);
  }

  @Post()
  @ApiOperation({ summary: 'Add a business with its first login, main warehouse and the four marketplaces' })
  create(@Body() dto: AdminCreateBusinessDto) {
    return this.businesses.create(dto);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.businesses.get(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a business, or turn it off (logs out its users) or back on' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminUpdateBusinessDto) {
    return this.businesses.update(id, dto);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Move a business to the archive (logs out its users). Its data is kept.' })
  archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.businesses.archive(id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bring a business back from the archive, on or off as it was' })
  restore(@Param('id', ParseUUIDPipe) id: string) {
    return this.businesses.restore(id);
  }
}
