import { Body, Controller, Delete, ForbiddenException, Get, Headers, HttpStatus, Logger, NotFoundException, Param, Post, Put, Query, Req, SetMetadata, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminGroupsResponseDTO } from '@dto/adminGroups.dto';
import { ArrayResponseDTO, BasicResponseDTO } from '@dto/basicResponse.dto';
import { GroupDTO, GroupResponseDTO, GroupsResponseDTO, LdapGroupsResponseDTO, UpdateLdapGroupDTO } from '@dto/groupsResponse.dto';
import { ChangePasswordDTO, CreateUserApiKey, RegisterUserDTO, UpdateLoggedUserDTO, UpdateUserDTO, UserApiKeyResponseDTO, UserApiKeysResponseDTO, UserBase, UserResponseDTO, UsersResponseDTO } from '@dto/usersResponse.dto';
import { auditEventId } from '@entity/auditEvent.entity';
import { XormonException } from '@xormon/exception/xormon.exception';
import { Audit } from '@xormon/service/configuration/Audit';
import { Request } from 'express';
import { LdapService } from '../ldap/ldap.service';
import { ApiKey } from '../public/ApiKey';
import { User } from './User';
import { UsersService } from './users.service';
import { PM } from '../configuration/PM';
import { AdminGuard } from '@xormon/guard/admin.guard';

@ApiTags('Users')
@Controller('api/users')
export class UsersController {
  private readonly logger = new Logger(UsersController.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly ldapService: LdapService
    ) {}

  /** register new user */
  @Post('v1/users')
  @SetMetadata('roles', ['admin'])
  async registerUser(@Req() request: Request, @Headers() headers, @Body() user: RegisterUserDTO): Promise<UserResponseDTO> {
    if (await this.usersService.findUser(user.username)) {
      throw new XormonException("Username is already in use", HttpStatus.BAD_REQUEST);
    }

    const registeredUser = await User.register(user);

    if (registeredUser) {
      // audit
      Audit.log(
        request,
        auditEventId.USER_ADD,
        user.username
      );

      return {
        statusCode: HttpStatus.CREATED,
        message: 'User ' + user.username + ' registered',
        data: registeredUser
      };
    } else {
      throw new XormonException("Error occurred while registering the user", HttpStatus.BAD_REQUEST);
    }
  }

  /** get logged user */
  @Get('v1/user')
  async getProfile(@Req() request: Request): Promise<UserResponseDTO> {
    const user = await User.getUserByRequest(request, true);

    if (user) {
      const [isManager, allowedFeatures] = await this.usersService.getUserAdminFeatures(user);
      return {
        statusCode: HttpStatus.OK,
        data: {
          ...user,
          password: null,
          isAdmin: user.groups.find((group) => group.group_id === 1) ? true : false,
          ldapLabel: user._ldap?.label,
          allowedFeatures: allowedFeatures,
          isManager: isManager,
          lastLoggedVersion: await User.getLastLoggedVersion(user),
          wsToken: User.getWsTokenByRequest(request)
        },
      };
    } else {
      throw new XormonException("User not found", HttpStatus.NOT_FOUND);
    }
  }

  /** get logged user api keys */
  @Get('v1/user/keys')
  async getUserApiKeys(@Req() request: Request): Promise<UserApiKeysResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const apiKeys = await this.usersService.getApiKeys(user.user_id);

    return {
      statusCode: HttpStatus.OK,
      data: apiKeys.map(apiKey =>{
        return {
          label: apiKey.label,
          api_key: apiKey.api_key,
          expiration: apiKey.expiration
        }
      })
    }
  }

  /** generate new user api key */
  @Post('v1/user/key')
  async generateUserApiKeys(@Req() request: Request, @Body() apiKeyRequest: CreateUserApiKey): Promise<UserApiKeyResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const apiKey = await ApiKey.generateApiKey(user.user_id, apiKeyRequest.expiration, apiKeyRequest.label, false);

    return {
      statusCode: HttpStatus.OK,
      data: {
        label: apiKey.label,
        api_key: apiKey.api_key,
        expiration: apiKey.expiration
      }
    }
  }

  /** delete api key */
  @Delete('v1/user/key/:key')
  async deleteUserApiKey(@Req() request: Request, @Param('key') key: string): Promise<BasicResponseDTO> {
    const user = await User.getUserByRequest(request, true);
    const apiKey = await this.usersService.getApiKey(key);
    if (!apiKey) {
      throw new NotFoundException();
    }

    if (apiKey.user_id !== user.user_id) {
      throw new ForbiddenException();
    }

    await this.usersService.deleteApiKey(key);

    return {
      statusCode: HttpStatus.OK,
      message: "API Key successfully deleted"
    }
  }

  /** update logged user */
  @Put('v1/user')
  async updateProfile(@Req() request: Request, @Body() update: UpdateLoggedUserDTO): Promise<UserResponseDTO> {
    const user = await User.getUserByRequest(request);

    //if (user.ldap_id) {
    //  throw new XormonException("LDAP user cannot be edited", HttpStatus.BAD_REQUEST);
    //}

    const updatedUser = user.ldap_id
      ? await User.update(user.user_id, {
        timezone: update.timezone ? update.timezone : undefined,
        configuration: update.configuration ? update.configuration : undefined
      }, true)
      : await User.update(user.user_id, {
        oldPassword: update.oldPassword ? update.oldPassword : undefined,
        password: update.password ? update.password : undefined,
        timezone: update.timezone ? update.timezone : undefined,
        email: update.email ?? undefined,
        configuration: update.configuration ? update.configuration : undefined
    }, true);
    if (updatedUser) {
      // audit
      Audit.log(
        request,
        auditEventId.USER_EDIT,
        updatedUser.username
      );

      return {
        statusCode: HttpStatus.OK,
        message: 'User updated',
        data: updatedUser,
      };
    } else {
      throw new XormonException("Error occurred while updating the user", HttpStatus.BAD_REQUEST);
    }
  }

  /** update user */
  @Put('v1/users/:user_id')
  @SetMetadata('roles', ['admin'])
  async updateUser(@Req() request: Request, @Headers() headers, @Param('user_id') user_id: number, @Body() user: UpdateUserDTO): Promise<UserResponseDTO> {
    const loggedUser = await User.getUserByRequest(request);

    const toUpdateUser = await this.usersService.getUser(user_id);
    if (!toUpdateUser) {
      throw new XormonException("User not found", HttpStatus.NOT_FOUND);
    }
    if (toUpdateUser.ldap_id) {
      throw new XormonException("LDAP user cannot be edited", HttpStatus.BAD_REQUEST);
    }
    if (user.username) {
      const checkUser = await this.usersService.findUser(user.username);
      if (checkUser && checkUser.user_id !== toUpdateUser.user_id) {
        throw new XormonException("Username is already in use", HttpStatus.BAD_REQUEST);
      }
    }
    if (+user_id === 1 && user.groups_id !== undefined) {
      if (!user.groups_id.includes(1)) {
        throw new XormonException("Cannot remove xormon's admin group (id=1).", HttpStatus.BAD_REQUEST);
      }
    }

    const sameUser = loggedUser.user_id === +user_id ? true : false;

    const updatedUser = await User.update(user_id, user, false, sameUser);
    if (updatedUser) {
      // audit
      Audit.log(
        request,
        auditEventId.USER_EDIT,
        updatedUser.username,
        loggedUser.user_id
      );

      // refresh dashboard
      if (user.groups_id) {
        const wsToken = User.getWsTokenByRequest(request)
        PM.sendMessage('backend', {
          action: "refresh-dashboard",
          userId: updatedUser.user_id,
          excludeWsToken: wsToken
        });
      }

      return {
        statusCode: HttpStatus.OK,
        message: 'User updated',
        data: updatedUser,
      };
    } else {
      throw new XormonException("Error occurred while updating the user", HttpStatus.BAD_REQUEST);
    }
  }

  // when user is not logged
  @Put('v1/change-password')
  async changePassword(@Req() request: Request, @Body() changePasswordDto: ChangePasswordDTO) {
    const user = await User.authByUsername(changePasswordDto.username, changePasswordDto.oldPassword);

    if (!user) {
      throw new XormonException("Bad credentials", HttpStatus.NOT_FOUND);
    }

    if (typeof changePasswordDto.password !== 'string' || !changePasswordDto.password) {
      throw new XormonException("New password is missing", HttpStatus.BAD_REQUEST);
    }

    const updatedUser = await User.update(user.user_id, { password: changePasswordDto.password });

    if (updatedUser) {
      Audit.log(
        request,
        auditEventId.USER_EDIT,
        updatedUser.username,
        user.user_id
      );

      return {
        statusCode: HttpStatus.OK,
        message: 'User password updated succesfully',
        data: updatedUser
      }
    } else {
      throw new XormonException("Error occurred while updating the user", HttpStatus.BAD_REQUEST);
    }
  }

  /** get all users */
  @Get('v1/users')
  @SetMetadata('roles', ['admin'])
  async getUsers(): Promise<UsersResponseDTO> {
    let users = await this.usersService.getUsers();
    return {
      statusCode: HttpStatus.OK,
      data: users.map(u => {
        return {
          ...u,
          password: null
        };
      }),
    };
  }

  /** get user */
  @Get('v1/users/:user_id')
  @UseGuards(AdminGuard)
  async getUser(@Param('user_id') user_id: number): Promise<UserResponseDTO> {
    let user = await this.usersService.getUser(user_id);
    if (user) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          ...user,
          password: null
        },
      };
    } else {
      throw new XormonException("User not found", HttpStatus.NOT_FOUND);
    }
  }

  /** delete user */
  @Delete('v1/users/:user_id')
  @SetMetadata('roles', ['admin'])
  async deleteUser(@Req() request: Request, @Headers() headers, @Param('user_id') user_id: number): Promise<BasicResponseDTO> {
    const user = await this.usersService.getUser(user_id);
    if (!user) {
      throw new XormonException("User not found", HttpStatus.NOT_FOUND);
    }
    await this.usersService.deleteUserFromNonCascadeTables(user_id);
    const deleted = await this.usersService.deleteUser(user_id);
    if (deleted) {
      // audit
      Audit.log(
        request,
        auditEventId.USER_DELETE,
        user.username
      );

      return {
        statusCode: HttpStatus.OK,
        message: 'user deleted',
      };
    } else {
      throw new XormonException("Error occurred while deleting the user", HttpStatus.BAD_REQUEST);
    }
  }

  /** register new group */
  @Post('v1/groups')
  @SetMetadata('roles', ['admin'])
  async registerGroup(@Req() request: Request, @Headers() headers, @Body() group: GroupDTO): Promise<GroupResponseDTO> {
    if (await this.usersService.findGroup(group.name)) {
      throw new XormonException("Group name is already in use", HttpStatus.BAD_REQUEST);
    }

    let created = await this.usersService.saveGroup(group);
    if (created) {
      // audit
      Audit.log(
        request,
        auditEventId.GROUP_ADD,
        created.name
      );

      return {
        statusCode: HttpStatus.CREATED,
        message: 'user group created',
        data: created,
      };
    } else {
      throw new XormonException("Error occurred while creating the group", HttpStatus.BAD_REQUEST);
    }
  }

  /** get all ldap groups */
  @Get('v1/ldap_groups')
  @UseGuards(AdminGuard)
  async getLdapGroups(): Promise<LdapGroupsResponseDTO> {
    const groups = await this.ldapService.getLdapGroups();

    return {
      statusCode: HttpStatus.OK,
      data: groups.map(ldap => {
        return {
          ldap_group: ldap.ldap_group,
          ldap_id: ldap.ldap_id,
          ldap_label: ldap._ldap.label
        }
      })
    }
  }

  /** update group ldap groups */
  @Put('v1/ldap_groups/:group_id')
  @UseGuards(AdminGuard)
  async updateLdapGroups(@Req() request: Request, @Param('group_id') group_id: number, @Body() ldap_groups: UpdateLdapGroupDTO): Promise<BasicResponseDTO> {
    const saved = await this.ldapService.updateGroupLdapGroups(group_id, ldap_groups.ldap_groups);

    if (saved) {
      const user = await User.getUserByRequest(request);
      const group = await this.usersService.getGroup(group_id);
      Audit.log(request, auditEventId.USER_EDIT, group.name, user.user_id)
      return {
        statusCode: HttpStatus.OK,
        message: "Ldap groups updated successfully"
      }
    }
  }

  /** get all groups */
  @Get('v1/groups')
  @UseGuards(AdminGuard)
  async getGroups(): Promise<GroupsResponseDTO> {
    let groups = (await this.usersService.getGroups()).map((group) => {
      return {
        group_id: group.group_id,
        name: group.name,
        description: group.description,
        users: group._users.map((user) => {
          return {
            user_id: user.user_id,
            username: user.username,
            email: user.email,
            active: user.active,
          };
        }),
        ldapGroups: group._groupLdapGroups ? group._groupLdapGroups.map(ldapGroup => {
          return {
            ldap_id: ldapGroup.ldap_id,
            ldap_group: ldapGroup.ldap_group
          }
        }) : []
      };
    });
    return {
      statusCode: HttpStatus.OK,
      data: groups,
    };
  }

  /** get group */
  @Get('v1/groups/:group_id')
  @UseGuards(AdminGuard)
  async getGroup(@Param('group_id') group_id: number): Promise<GroupResponseDTO> {
    let group = await this.usersService.getGroup(group_id);
    if (group) {
      return {
        statusCode: HttpStatus.OK,
        data: {
          group_id: group.group_id,
          name: group.name,
          description: group.description,
          users: group._users.map((user) => {
            return {
              user_id: user.user_id,
              username: user.username,
              email: user.email,
              active: user.active,
            };
          }),
          ldapGroups: group._groupLdapGroups ? group._groupLdapGroups.map(ldapGroup => {
            return {
              ldap_id: ldapGroup.ldap_id,
              ldap_group: ldapGroup.ldap_group
            }
          }) : []
        },
      };
    } else {
      throw new XormonException("Group not found", HttpStatus.NOT_FOUND);
    }
  }

  /** delete group */
  @Delete('v1/groups/:group_id')
  @SetMetadata('roles', ['admin'])
  async deleteGroup(@Req() request: Request, @Headers() headers, @Param('group_id') group_id: number): Promise<BasicResponseDTO> {
    if (group_id == 1) {
      throw new XormonException('Admin group cannot be deleted', HttpStatus.BAD_REQUEST);
    }
    const group = await this.usersService.getGroup(group_id);
    if (!group) {
      throw new XormonException('Group not found', HttpStatus.NOT_FOUND);
    }
    const deleted = await this.usersService.deleteGroup(group_id);
    if (deleted) {
      // audit
      Audit.log(
        request,
        auditEventId.GROUP_DELETE,
        group.name
      );

      return {
        statusCode: HttpStatus.OK,
        message: 'group deleted',
      };
    } else {
      throw new XormonException('Error occurred while deleting the group', HttpStatus.BAD_REQUEST);
    }
  }

  /** update group */
  @Put('v1/groups/:group_id')
  @SetMetadata('roles', ['admin'])
  async updateGroup(@Req() request: Request, @Headers() headers, @Param('group_id') group_id: number, @Body() group: GroupDTO): Promise<GroupResponseDTO> {
    if (!this.usersService.getGroup(group_id)) {
      throw new XormonException('Group not found', HttpStatus.NOT_FOUND);
    } /* check on front-end instead
    else if (await this.usersService.findGroup(group.name)) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Group name is already in use',
          error: 'Group name is already in use',
        },
        HttpStatus.BAD_REQUEST
      );
    } */

    if (group_id == 1) {
      if (!group.user_ids || group.user_ids.length < 1) {
        throw new XormonException('Cannot remove all users from the Admin group', HttpStatus.BAD_REQUEST);
      }
    }

    const updated = await this.usersService.updateGroup(group_id, group);
    if (updated) {
      const updatedGroup = await this.usersService.getGroup(group_id);
      // audit
      Audit.log(
        request,
        auditEventId.GROUP_EDIT,
        updatedGroup.name
      );

      return {
        statusCode: HttpStatus.OK,
        message: 'group updated',
        data: await this.usersService.getGroup(group_id),
      };
    } else {
      throw new XormonException('Error occurred while updating the group', HttpStatus.BAD_REQUEST);
    }
  }

  /** admin-role configuration tree */
  @Get('v1/group/roles')
  @SetMetadata('roles', ['admin'])
  async getAdminGroupConfig(@Query('group_id') group_id?: number): Promise<AdminGroupsResponseDTO> {
    const tree = await this.usersService.getAdminGroupTree(group_id);

    return {
      statusCode: HttpStatus.OK,
      data: tree,
    };
  }

  @Get('v1/export')
  @SetMetadata('roles', ['admin'])
  async exportUsers(): Promise<UserBase[]> {
    const users = await this.usersService.exportUsers();

    return users.map(user => {
      return {
        username: user.username,
        email: user.email,
        active: user.active,
        password: user.password,
        timezone: user.timezone,
        configuration: user.configuration
      }
    });
  }

  @Post('v1/import')
  @SetMetadata('roles', ['admin'])
  async importUsers(@Body() users: UserBase[]): Promise<ArrayResponseDTO> {
    try {
      return {
        statusCode: HttpStatus.CREATED,
        data: await this.usersService.importUsers(users),
      };
    } catch(e) {
      console.error("[ImportUsers] Error: " + e);
      throw new XormonException("An error occurred while importing users", HttpStatus.BAD_REQUEST)
    }
  }
}
