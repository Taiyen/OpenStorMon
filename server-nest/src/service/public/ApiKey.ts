import { UnauthorizedException } from "@nestjs/common";
import { getDataSource } from "@xormon/config/dataSource";
import { User as UserEntity } from "@xormon/entity/user.entity";
import { UserApiKey } from "@xormon/entity/userApiKey.entity";
import { Request } from 'express';
import { MoreThan } from "typeorm";
import { User } from "../users/User";

export class ApiKey {
    static async authAndGenerate(username:string, password:string) {
        const auth = await User.authByUsername(username, password);
        if (!auth) {
            await User.checkLoginAttemptsLimit(username);
            await User.incrementLoginAttempt(username);
            throw new UnauthorizedException();
        }
        const user = await getDataSource().getRepository(UserEntity).findOneBy({username: username});

        // 30 days for testing
        const expiration = new Date();
        expiration.setDate(expiration.getDate() + 30);

        const apiKey = await getDataSource().getRepository(UserApiKey).save({
            user_id: user.user_id,
            api_key: this.getRanHex(),
            expiration: expiration.toISOString(),
            label: `${new Date().toISOString()} - ${username}`,
        })

        return apiKey;
    }

    static async generateApiKey(user_id: number, expiration: number, label:string, temporary: boolean = true) {
        const apiKey = await getDataSource().getRepository(UserApiKey).save({
            user_id: user_id,
            label: label,
            api_key: this.getRanHex(),
            expiration: new Date(expiration * 1000).toISOString(),
            isTemporary: temporary
        })

        return apiKey;
    }

    static async getUserByRequest(request: Request, withGroups:boolean = false) {
        const apiKey = request.header('apiKey') ? request.header('apiKey') : request.header('apikey');
        return this.getUserByApiKey(apiKey, withGroups);
    }

    static async getUserByApiKey(apiKey:string, withGroups:boolean = false): Promise<UserEntity> {
        const key = await getDataSource().getRepository(UserApiKey).findOne({
            where: {
                api_key: apiKey,
                expiration: MoreThan(new Date().toISOString())
            }, relations: {
                _user: withGroups
                    ? {
                        groups: true
                    } : true
            }
        })
        return key ? key._user : undefined;
    }

    static async check(apiKey:string): Promise<boolean> {
        return (await getDataSource().getRepository(UserApiKey).findOneBy({api_key: apiKey, expiration: MoreThan(new Date().toISOString())})) !== null;
    }

    static getRanHex(size:number = 32) {
        let result = [];
        let hexRef = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd', 'e', 'f'];

        for (let n = 0; n < size; n++) {
          result.push(hexRef[Math.floor(Math.random() * 16)]);
        }
        return result.join('');
      }
}