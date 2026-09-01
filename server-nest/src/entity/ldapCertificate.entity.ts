import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'ldap_certificates', synchronize: false })
export class LdapCertificate {
  @PrimaryGeneratedColumn('uuid')
  ldap_certificate_id: string;

  @Column()
  path: string;
}
