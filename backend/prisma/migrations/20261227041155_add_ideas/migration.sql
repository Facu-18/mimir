-- CreateEnum
CREATE TYPE "IdeaStatus" AS ENUM ('KEPT', 'CONVERTED', 'DISMISSED');

-- CreateTable
CREATE TABLE "ideas" (
    "id" UUID NOT NULL,
    "note_id" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "source_excerpt" TEXT NOT NULL,
    "status" "IdeaStatus" NOT NULL DEFAULT 'KEPT',
    "task_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ideas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ideas_note_id_status_idx" ON "ideas"("note_id", "status");

-- AddForeignKey
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
