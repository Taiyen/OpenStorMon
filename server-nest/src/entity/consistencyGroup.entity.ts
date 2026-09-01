import { Entity, Column, PrimaryGeneratedColumn, OneToMany, JoinColumn, PrimaryColumn } from "typeorm";
import { HealthStatusMirrorRel } from "./healthStatusMirrorRel.entity";


@Entity({name: "consistency_groups"})
export class ConsistencyGroup {
    @PrimaryColumn()
    consistency_group_id: string;

    @PrimaryColumn()
    label: string;

    @Column({nullable: true})
    mode?: string;

    @Column({nullable: true})
    status?: string;

    @Column({nullable: true})
    syncing_lvl?: string;

    @Column({nullable: true})
    role?: string;

    @OneToMany(() => HealthStatusMirrorRel, (mirrorRel) => mirrorRel._consistency_group)
    mirrors?: HealthStatusMirrorRel[];
}