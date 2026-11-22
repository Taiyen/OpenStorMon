import { UnauthorizedException } from "@nestjs/common";
import { getDataSource } from "@xormon/config/dataSource";
import { User as UserEntity } from "@entity/user.entity";
import { UserApiKey } from "@entity/userApiKey.entity";
import { Request } from 'express';
import { LessThan, Like, MoreThan } from "typeorm";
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

    // Longest-lived valid temporary key for this label; labels aren't unique so ties can happen.
    static async findTemporary(user_id: number, label: string): Promise<UserApiKey | null> {
        if (!this.isUserId(user_id) || !label) {
            return null;
        }
        return getDataSource().getRepository(UserApiKey).findOne({
            where: {
                user_id: user_id,
                label: label,
                isTemporary: true,
                expiration: MoreThan(new Date().toISOString()),
            },
            order: { expiration: 'DESC' },
        });
    }

    // Escapes % _ \ so the prefix is matched literally, not as a LIKE pattern.
    static async countTemporary(user_id: number, labelPrefix: string): Promise<number> {
        if (!this.isUserId(user_id) || !labelPrefix) {
            return 0;
        }
        let literal = '';
        for (const character of labelPrefix) {
            const wildcard = character === '\\' || character === '%' || character === '_';
            literal += wildcard ? `\\${character}` : character;
        }
        return getDataSource().getRepository(UserApiKey).count({
            where: {
                user_id: user_id,
                label: Like(`${literal}%`),
                isTemporary: true,
                expiration: MoreThan(new Date().toISOString()),
            },
        });
    }

    // Only touches temporary keys; a hand-created key is never modified.
    static async extendTemporary(user_id: number, api_key: string, expiration: number): Promise<void> {
        if (!this.isUserId(user_id) || !api_key) {
            return;
        }
        await getDataSource().getRepository(UserApiKey).update(
            { user_id: user_id, api_key: api_key, isTemporary: true },
            { expiration: new Date(expiration * 1000).toISOString() },
        );
    }

    static async deleteTemporary(user_id: number, label: string): Promise<number> {
        if (!this.isUserId(user_id) || !label) {
            return 0;
        }
        const result = await getDataSource().getRepository(UserApiKey).delete({
            user_id: user_id,
            label: label,
            isTemporary: true,
        });
        return result.affected ?? 0;
    }

    // Just housekeeping: an expired key already can't be used (getUserByApiKey checks the expiry).
    static async deleteExpiredTemporary(): Promise<number> {
        const result = await getDataSource().getRepository(UserApiKey).delete({
            isTemporary: true,
            expiration: LessThan(new Date().toISOString()),
        });
        return result.affected ?? 0;
    }

    private static isUserId(user_id: number): boolean {
        return Number.isInteger(user_id) && user_id > 0;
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
                        groups: true,
                        ldap_groups: true,
                    } : true
            }
        })
        return key ? key._user : undefined;
    }

    static async check(apiKey:string): Promise<boolean> {
        return (await ApiKey.findValid(apiKey)) !== null;
    }

    /** The key if it exists and hasn't expired, else null. */
    static async findValid(apiKey: string): Promise<UserApiKey | null> {
        return getDataSource().getRepository(UserApiKey).findOneBy({api_key: apiKey, expiration: MoreThan(new Date().toISOString())});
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