import { Body, Controller, Get, HttpException, HttpStatus, Logger, Post, Req, Res, UnauthorizedException, UsePipes } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ApiTags } from '@nestjs/swagger';
import { TokenRefreshRequestDTO, TokenRequestDTO } from '@xormon/common/tokenRequest.dto';
import { auditEventId } from '@xormon/entity/auditEvent.entity';
import { JoiValidationPipe } from '@xormon/pipe/joiValidation.pipe';
import { Audit } from '@xormon/service/configuration/Audit';
import { Settings } from '@xormon/service/configuration/Settings';
import { User } from '@xormon/service/users/User';
import { UsersService } from '@xormon/service/users/users.service';
import { CookieOptions, Request, Response } from 'express';
import * as Joi from 'joi';
import { TokenContent, TokenResponseDTO, TokenResponseMetricsPort } from '../../common/tokenResponse.dto';
import { App } from '../configuration/App';
import { LdapService } from '../ldap/ldap.service';

const XORMON_TOKEN = 'xormon-token';
const COOKIE_OPTIONS: CookieOptions = {
  sameSite: 'none',
  //httpOnly: true
};

@ApiTags('Token')
@Controller('api/token')
export class TokenController {
  private readonly logger = new Logger(TokenController.name);
  private readonly debug: string;

  constructor(
    private configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly ldapService: LdapService,
    private eventEmitter: EventEmitter2,
  ) {
    this.debug = configService.get<string>('APP_DEBUG');
  }

  @Get('v1/remove')
  async logout(@Req() req: Request, @Res({ passthrough: true }) response: Response) {
    //const token = req.cookies['xormon-token'] ? req.cookies['xormon-token'] : req.header('authorization').replace('Bearer ', '');
    //if (token) {
    //  this.eventEmitter.emit('logout', token);
    //}

    response.clearCookie(XORMON_TOKEN, COOKIE_OPTIONS);
  }

  /** generating a new JWT token */
  @Post('v1/generate')
  @UsePipes(new JoiValidationPipe(Joi.object({
    username: Joi.string().required(),
    password: Joi.string().required(),
  })))
  async generateToken(@Req() request: Request, @Res({ passthrough: true }) res: Response, @Body() tokenRequest: TokenRequestDTO): Promise<TokenResponseDTO> {
    if (tokenRequest.username && tokenRequest.password) {
      let user = await User.authByUsername(tokenRequest.username, tokenRequest.password);

      if (!user) {
        //ldap check
        try {
          const ldap = await this.ldapService.login(tokenRequest.username, tokenRequest.password);
          if (ldap) {
            user = await this.usersService.saveLdapUser(ldap.ldap_id, tokenRequest.username.toLowerCase(), ldap.email, ldap.readonly);

            // get app groups
            user.groups = await this.ldapService.getGroupsByLdapGroups(ldap.ldap_id, ldap.groups);
          } else {
            throw new UnauthorizedException({
              statusCode: HttpStatus.UNAUTHORIZED,
              message: 'login failed',
              error: 'bad credentials',
              data: {
                state: 'failed',
                token: null,
              }
            })
          }
        } catch(e) {
          await User.checkLoginAttemptsLimit(tokenRequest.username);
          await User.incrementLoginAttempt(tokenRequest.username);
          console.error("[GenerateTokenLdapCheck] error: " + e);
          throw new UnauthorizedException({
            statusCode: HttpStatus.UNAUTHORIZED,
            message: 'login failed',
            error: e?.response?.error || 'bad credentials',
            data: {
              state: 'failed',
              token: null,
            }
          });
        }
      }
      // save last logged time
      // const entityManager = getDataSource();
      // user.logged = new Date().toUTCString();
      // entityManager.getRepository(Users).save(user);

      //audit
      Audit.log(request, auditEventId.LOGIN, null, user.user_id);

      //update logged time
      User.setLastLogged(user.user_id);

      // reset login attepts
      User.resetLoginAttempts(tokenRequest.username);

      if (user && user.active) {
        const secret = App.getSecret();
        const settings = await Settings.get({keys: ['GLOB_TOKEN_EXPIRATION']});
        const expiration = settings['GLOB_TOKEN_EXPIRATION'] && parseInt(settings['GLOB_TOKEN_EXPIRATION']) != 0 ? { expiresIn: settings['GLOB_TOKEN_EXPIRATION'] + "m" } : undefined;

        const jwt = require('jsonwebtoken');
        const groups = user.groups ? user.groups : (await this.usersService.getUser(user.user_id)).groups;
        const isAdmin = groups.find((group) => group.group_id === 1) ? true : false;
        const token = await jwt.sign(
          {
            username: tokenRequest.username,
            email: user.email,
            isAdmin: isAdmin,
            timezone: user.timezone,
            configuration: user.configuration,
            updated: user.updated,
            groupLabels: groups.map(group => group.name)
          } as TokenContent,
          secret,
          expiration
        );
        if (this.debug === 'true') {
          this.logger.debug(token);
        }

        user.password = undefined;

        res.status(HttpStatus.OK);
        res.cookie(XORMON_TOKEN, token, COOKIE_OPTIONS);
        return {
          statusCode: HttpStatus.OK,
          message: 'successfully logged in',
          data: {
            state: 'success',
            token: token,
            user: {
              ...user,
              isAdmin: isAdmin
            },
          },
        };
      } else {
        throw new HttpException(
          {
            statusCode: HttpStatus.UNAUTHORIZED,
            message: 'login failed',
            error: 'user is not active',
            data: {
              state: 'failed',
              token: null,
            },
          },
          HttpStatus.UNAUTHORIZED
        );
      }
    } else {
      throw new HttpException(
        {
          statusCode: HttpStatus.UNAUTHORIZED,
          message: 'login failed',
          error: 'missing credentials',
          data: {
            state: 'failed',
            token: null,
          },
        },
        HttpStatus.UNAUTHORIZED
      );
    }
  }

  @Post("v1/generate/proxy")
  async proxyGenerate(@Req() request: Request, @Body() tokenRequestDTO: TokenRequestDTO): Promise<TokenResponseMetricsPort>{

    const tokenRequest: TokenRequestDTO = tokenRequestDTO["body"] ? tokenRequestDTO["body"] : tokenRequestDTO;

    const host = request.ip;

    if (tokenRequest.username && tokenRequest.password) {
      let user = await User.authByUsername(tokenRequest.username, tokenRequest.password);


      if(user){
        //check admin group
        const groups = user.groups ? user.groups : (await this.usersService.getUser(user.user_id)).groups;
        const isAdmin = groups.find((group) => group.group_id === 1) ? true : false;

        if(isAdmin){
          const secret = App.getSecret();

          const jwt = require('jsonwebtoken');
          const token = await jwt.sign(
            {
              proxy: true,
              host: host,
            },
            secret
          );

          const metricsPort = process.env['METRICS_SERVER_PORT'] !== undefined
                              ? + process.env['METRICS_SERVER_PORT']
                              : 3030;


          return {
            statusCode: HttpStatus.OK,
            message: 'successfully logged in',
            data: {
              state: 'success',
              token: token,
              port: metricsPort
            },
          };

        }else{
          throw new HttpException(
            {
              statusCode: HttpStatus.UNAUTHORIZED,
              message: 'User unathorized for generating proxy token',
              error: 'Unauthorized',
              data: {
                state: 'failed',
                token: null,
              },
            },
            HttpStatus.UNAUTHORIZED
          );
        }

      }
      else{
        throw new HttpException(
          {
            statusCode: HttpStatus.UNAUTHORIZED,
            message: 'login failed',
            error: 'Bad credentials',
            data: {
              state: 'failed',
              token: null,
            },
          },
          HttpStatus.UNAUTHORIZED
        );
      }

    }else {
      throw new HttpException(
        {
          statusCode: HttpStatus.UNAUTHORIZED,
          message: 'login failed',
          error: 'missing credentials',
          data: {
            state: 'failed',
            token: null,
          },
        },
        HttpStatus.UNAUTHORIZED
      );
    }

  }

  /** refresh JWT token */
  @Post('v1/refresh')
  async refresh(@Body() tokenRequest: TokenRefreshRequestDTO): Promise<TokenResponseDTO> {
    // promyslet jak to uchopit, zda regenerovat aktuální token, nebo mít dvojici access + refresh token.

    return null;
  }
}
