import { Body, Controller, HttpException, HttpStatus, Post, Req, Res, UnauthorizedException, UsePipes } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BasicResponseDTO } from '@dto/basicResponse.dto';
import { LoginRequestDTO, LoginResponseDTO } from '@dto/session.dto';
import { auditEventId } from '@entity/auditEvent.entity';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Audit } from '@xormon/service/configuration/Audit';
import { User } from '@xormon/service/users/User';
import { UsersService } from '@xormon/service/users/users.service';
import { Request, Response } from 'express';
import * as Joi from 'joi';
import { LdapService } from '../ldap/ldap.service';
import { XormonException } from '@xormon/exception/xormon.exception';
import { App } from '../configuration/App';
import { Crypto } from '../configuration/Crypto';
import { User as UserEntity } from '@entity/user.entity';
import { Group } from '@entity/group.entity';
import { OidcService } from '../oidc/oidc.service';
import { Settings } from "@xormon/service/configuration/Settings";

@ApiTags('Session')
@Controller('api/session')
export class SessionController {

  constructor(
    private readonly usersService: UsersService,
    private readonly ldapService: LdapService,
    private readonly oidcService: OidcService
  ) { }

  @Post('v1/logout')
  async logout(@Req() req: Request): Promise<BasicResponseDTO> {
    const ssoRedirect = await this.oidcService.logoutUrl(req);

    req.session.destroy(function (err) {
      // what is the meaning of life?
    });

    return {
      statusCode: HttpStatus.OK,
      message: 'Successfully logged out',
      data: ssoRedirect
    };
  }


  @Post('v1/login')
  @UsePipes(new JoiValidationPipe(Joi.object<LoginRequestDTO>({
    username: Joi.string().required(),
    password: Joi.string().required(),
  })))
  async login(@Req() req: Request, @Body() loginRequest: LoginRequestDTO): Promise<LoginResponseDTO> {
    let user = await User.authByUsername(loginRequest.username, loginRequest.password);

    if (!App.isDemo() && loginRequest.username) {
      User.checkLoginAttemptsLimit(loginRequest.username);
    }

    if (!user) {
      //ldap check
      try {
        const ldap = await this.ldapService.login(loginRequest.username, loginRequest.password);
        if (ldap) {
          // get app groups
          const groups = await this.ldapService.getGroupsByLdapGroups(ldap.ldap_id, ldap.groups);
          user = await this.usersService.saveLdapUser(ldap.ldap_id, loginRequest.username.toLowerCase(), ldap.email, ldap.readonly && !SessionController.hasAdminGroup(groups));
          user.groups = groups;
          await this.usersService.saveUserLdapGroups(user.user_id, ldap.groups);
        } else {
          throw new UnauthorizedException({
            statusCode: HttpStatus.UNAUTHORIZED,
            message: 'login failed',
            error: 'bad credentials'
          });
        }
      } catch (e) {
        if (!App.isDemo()) {
          User.incrementLoginAttempt(loginRequest.username);
        }
        await Audit.log(req, auditEventId.LOGIN_FAILED, loginRequest?.username ?? 'unknown');
        console.error("[GenerateTokenLdapCheck] error: " + e);
        throw new UnauthorizedException({
          statusCode: HttpStatus.UNAUTHORIZED,
          message: 'login failed',
          error: e?.response?.error || 'bad credentials'
        });
      }
    }

    //audit
    await Audit.log(req, auditEventId.LOGIN, null, user.user_id);

    //update logged time
    User.setLastLogged(user.user_id);

    if (user.password) {
      const isPasswordExpired = await User.isPasswordExpired(user.passwordUpdatedAt, user.passwordNeverExpires);
      if (isPasswordExpired) {
        throw new UnauthorizedException({
          statusCode: HttpStatus.UNAUTHORIZED,
          message: 'Expired password',
          error: 'Expired password',
        });
      }
    }

    if (!App.isDemo()) {
      User.resetLoginAttempts(loginRequest.username);
    }

    return SessionController.doLogin(user, user.groups ?? (await this.usersService.getUser(user.user_id)).groups, req);
  }

  static hasAdminGroup(groups: Group[]) {
    return groups?.some((group) => group.group_id === 1);
  }

  static async doLogin(user: UserEntity, groups: Group[], req: Request) {
    if (user && user.active) {

      const isAdmin = SessionController.hasAdminGroup(groups);
      const wsToken = await Crypto.randomHash(12);

      req.session['userId'] = user.user_id;
      req.session['isAdmin'] = isAdmin;
      req.session['groups'] = groups.map(group => group.group_id);
      req.session['wsToken'] = wsToken;

      const showReleaseNote = User.showReleaseNote(App.getVersion().split('.').slice(0, 2).join('.'), await User.lastLoggedVersion(user));

      await User.setLastLoggedVersion(user, App.getVersion());

      return {
        data: {
          showReleaseNote: showReleaseNote
        },
        statusCode: HttpStatus.OK,
        message: 'Successfully logged in'
      };

    } else {
      throw new XormonException("User is not active", HttpStatus.UNAUTHORIZED);
    }
  }
}
