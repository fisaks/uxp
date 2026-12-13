import { DocumentType } from "@h2c/common";
import { DateTime } from "luxon";
import { luxonTransformer } from "@uxp/bff-common";
import { nanoid } from "nanoid";
import { Column, CreateDateColumn, DeleteDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity("documents")
@Index("IDX_DOCUMENTS_DOCUMENT_ID", ["documentId"])
export class DocumentEntity {

    constructor(init?: Partial<DocumentEntity>) {
        Object.assign(this, init);
        if (!this.documentId) {
            this.documentId = nanoid();
        }
    }

    @PrimaryGeneratedColumn()
    id!: number;

    @Column({ type: "char", length: 21, nullable: false })
    documentId!: string;

    @Column({ type: "varchar", length: 50, nullable: false })
    documentType!: DocumentType;

    @Column({ type: "varchar", length: 150, nullable: true })
    name!: string;

    @Column({ type: "mediumblob", nullable: true })
    content!: Buffer | null | undefined; 

    @Column({ type: "boolean", default: false })
    deleted!: boolean; // Soft delete flag

    @CreateDateColumn({
        type: "timestamp",
        transformer: luxonTransformer,
    })
    createdAt!: DateTime;

    @UpdateDateColumn({
        type: "timestamp", update: false,
        transformer: luxonTransformer,
    })
    updatedAt!: DateTime;

    @DeleteDateColumn({
        type: "timestamp",
        transformer: luxonTransformer,
    })
    removedAt?: DateTime;

}
