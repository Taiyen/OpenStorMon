import { MigrationInterface, QueryRunner } from "typeorm";

export class LLMHistory1753698346150 implements MigrationInterface {
  name = 'LLMHistory1753698346150'
  
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE public.llm_history (
        llm_history_id serial4 NOT NULL,
        user_id int4 NOT NULL,
        topic varchar NOT NULL,
        created_at timestamptz DEFAULT now() NOT NULL,
        updated_at timestamptz DEFAULT now() NOT NULL,
        CONSTRAINT "PK_b6087a6be7ecb50869f22a0504f" PRIMARY KEY (llm_history_id)
      );

      ALTER TABLE public.llm_history ADD CONSTRAINT "FK_810a5c96dc18e5c9b721d71b1f7" FOREIGN KEY (user_id) REFERENCES public.users(user_id) ON DELETE CASCADE;
    `);

     await queryRunner.query(`
      CREATE TABLE public.llm_history_messages (
        llm_history_message_id serial4 NOT NULL,
        llm_history_id int4 NOT NULL,
        message varchar NOT NULL,
        "role" varchar NOT NULL,
        created_at timestamptz DEFAULT now() NOT NULL,
        CONSTRAINT "PK_bcb7b0780601b8dfbbf8def0bfd" PRIMARY KEY (llm_history_message_id)
      );

      ALTER TABLE public.llm_history_messages ADD CONSTRAINT "FK_e82f551b89dfc131e26aa14639c" FOREIGN KEY (llm_history_id) REFERENCES public.llm_history(llm_history_id) ON DELETE CASCADE;
    `);
  }
  
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE public.llm_history;
      DROP TABLE public.llm_history_messages;
    `);
  }
  
}