// jest cannot load uuid's ESM build, which the whole public API imports
jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000', v5: () => '00000000-0000-5000-8000-000000000000' }));
// common/ sits outside server-nest, so jest cannot resolve dayjs from it; nothing here reads a date
jest.mock('@common/util/DateUtil', () => ({ DateUtil: {} }));

import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Test } from '@nestjs/testing';
import { PublicModule } from '../public.module';
import { ConfigurationChangesPublicController } from './configuration-changes.public.controller';
import { ConfigurationChangesPublicModule } from './configuration-changes.public.module';
import { ConfigurationChangesPublicService } from './configuration-changes.public.service';

describe('ConfigurationChangesPublicModule', () => {
  it('is served by the public API', () => {
    expect(Reflect.getMetadata(MODULE_METADATA.IMPORTS, PublicModule)).toContain(ConfigurationChangesPublicModule);
  });

  it('answers POST on the path the chat calls', () => {
    const controller = ConfigurationChangesPublicController;
    expect(Reflect.getMetadata(PATH_METADATA, controller)).toBe('api/public/v1/configuration/changes');
    expect(Reflect.getMetadata(METHOD_METADATA, controller.prototype.query)).toBe(RequestMethod.POST);
  });

  it('boots on its own and hands the controller its service', async () => {
    const booted = await Test.createTestingModule({ imports: [ConfigurationChangesPublicModule] }).compile();

    const controller = booted.get(ConfigurationChangesPublicController);
    expect(controller).toBeInstanceOf(ConfigurationChangesPublicController);
    expect((controller as unknown as { service: unknown }).service).toBe(booted.get(ConfigurationChangesPublicService));
    await booted.close();
  });
});
