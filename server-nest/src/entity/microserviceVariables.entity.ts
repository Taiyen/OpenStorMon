import { Entity, Column, PrimaryGeneratedColumn, OneToOne, JoinTable, OneToMany, UpdateDateColumn, CreateDateColumn, ManyToOne, JoinColumn } from 'typeorm';
import {HostCfg} from "./hostcfg.entity"
import {HwType} from "./hwType.entity"

@Entity({name: 'microservice_variables', synchronize: false})
export class MicroserviceVariables {

    @PrimaryGeneratedColumn("uuid")
    microservice_variables_id: string;

    @Column()
    key: string;

    @Column()
    value: string;

    @ManyToOne(() => HostCfg, (hostCfg) => hostCfg.hostcfg_id,{ cascade: true, onDelete: 'CASCADE', nullable: true})
    @JoinColumn({name: 'hostcfg_id'})
    _hostcfg_id?: HostCfg;

    @Column({nullable: true})
    hostcfg_id: string;

    @ManyToOne(() => HwType, (hwType) => hwType.microservices, { cascade: true, onDelete: 'CASCADE', nullable: true })
    @JoinColumn({ name: 'hw_type' })
    _hw_type?: HwType;

    @Column({nullable: true})
    hw_type: string;
}