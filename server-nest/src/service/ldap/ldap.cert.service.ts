
import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LdapCertificate } from '@xormon/entity/ldapCertificate.entity';
import * as fs from 'fs';
import { Repository } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { App } from '../configuration/App';
import { LdapService } from './ldap.service';

@Injectable()
export class LdapCertService implements OnModuleInit {

  constructor(
    @InjectRepository(LdapCertificate) private readonly ldapCertificateRepository: Repository<LdapCertificate>,
  ) {
  }

  onModuleInit() {
    if (!fs.existsSync(App.LDAP_CERT_FILES_PATH)) {
      fs.mkdirSync(App.LDAP_CERT_FILES_PATH);
    }
  }

  async saveLdapCertificate(data: string, fileName: string): Promise<boolean> {
    const uuid = uuidv4();

    try {

      const filePath = this.createLdapCertificatePath(fileName);

      fs.writeFileSync(filePath, data);
      await this.ldapCertificateRepository.save({
        ldap_certificate_id: uuid,
        path: filePath
      })
    } catch (e) {
      LdapService.logger.error(`[saveLdapCertificate] Error: ${e}`);
      return false;
    }

    return true;
  }

  createLdapCertificatePath(fileName: string): string {
    return `${App.LDAP_CERT_FILES_PATH}/${fileName}`;
  }

  async checkLdapCertificatePath(path: string): Promise<boolean> {
    return (await this.ldapCertificateRepository.findOneBy({ path: path })) !== null
  }

  async getLdapCertificate(ldapCertificateId: string): Promise<LdapCertificate> {
    return await this.ldapCertificateRepository.findOneBy({
      ldap_certificate_id: ldapCertificateId
    });
  }

  async getLdapCertificates(): Promise<LdapCertificate[]> {
    return await this.ldapCertificateRepository.find();
  }

  async deleteLdapCertificates(ldapCertificateId: string): Promise<boolean> {
    const certificate = await this.getLdapCertificate(ldapCertificateId);
    if ((await this.ldapCertificateRepository.delete({
      ldap_certificate_id: ldapCertificateId
    })).affected == 1) {
      fs.unlinkSync(certificate.path);
      return true;
    }
    return false;
  }
}
