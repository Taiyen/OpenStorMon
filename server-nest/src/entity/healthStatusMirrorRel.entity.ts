import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";
import { ConsistencyGroup } from "./consistencyGroup.entity";
import { HealthStatusMirror } from "./healthStatusMirror.entity";
import { Severity } from "@xormon/common/constants/healthStatusMirror.constants";
import { MirrorRole } from "@xormon/common/healthStatusMirror.dto";

@Entity({ name: 'health_status_mirror_rel', synchronize: false })
export class HealthStatusMirrorRel {

    @PrimaryColumn()
    source_vol_id: string;

    @Column()
    source_hostcfg_id: string

    @PrimaryColumn()
    target_vol_id: string;

    @Column()
    target_hostcfg_id?: string;

    @PrimaryColumn()
    system_name: string;

    @PrimaryColumn()
    remote_system_name: string;

    @Column()
    consistency_group_id?: string;

    @Column()
    consistency_group_label?: string;

    @ManyToOne(() => HealthStatusMirror, (mr) => mr._source_rels, { onDelete: 'CASCADE' })
    @JoinColumn([
        { name: "source_vol_id", referencedColumnName: "vol_id" },
        { name: "source_hostcfg_id", referencedColumnName: "hostcfg_id" }
    ])
    _sourceMirror?: HealthStatusMirror

    @ManyToOne(() => HealthStatusMirror, (mr) => mr._target_rels, { onDelete: 'CASCADE' })
    @JoinColumn([
        { name: "target_vol_id", referencedColumnName: "vol_id" },
        { name: "target_hostcfg_id", referencedColumnName: "hostcfg_id" }
    ])
    _targetMirror?: HealthStatusMirror

    @ManyToOne(() => ConsistencyGroup, (cg) => cg.mirrors, { onDelete: 'CASCADE' })
    @JoinColumn([
        { name: 'consistency_group_id', referencedColumnName: "consistency_group_id" },
        { name: 'consistency_group_label', referencedColumnName: "label" },
    ])
    _consistency_group?: ConsistencyGroup;

    @Column()
    type_state: string;

    @Column({ type: "int" })
    severity: Severity;

    @Column({ nullable: true })
    freeze_time?: Date;

    @Column({ nullable: true })
    progress?: number;

    @CreateDateColumn({ name: 'created_at', type: 'timestamp with time zone' })
    readonly createdAt?: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamp with time zone' })
    updatedAt?: Date;

    @PrimaryColumn({ name: "target_vol_name", type: "varchar" })
    target_vol_name?: string;

    @PrimaryColumn({ name: "source_vol_name", type: "varchar" })
    source_vol_name?: string;

    @Column({ name: "role" })
    role: MirrorRole;

    @Column({ name: "state_before", type: "varchar", nullable: true })
    state_before?: Severity;
}