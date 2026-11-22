-- CreateEnum
CREATE TYPE "SuggestionKind" AS ENUM ('UPDATE', 'UNLINK', 'REVIEW');

-- CreateEnum
CREATE TYPE "SuggestionStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "manually_edited_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "task_suggestions" (
    "id" UUID NOT NULL,
    "note_id" UUID NOT NULL,
    "task_id" UUID,
    "analysis_run_id" UUID NOT NULL,
    "kind" "SuggestionKind" NOT NULL,
    "changes" JSONB,
    "reason" TEXT,
    "source_excerpt" TEXT,
    "status" "SuggestionStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "task_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "task_suggestions_note_id_status_idx" ON "task_suggestions"("note_id", "status");

-- AddForeignKey
ALTER TABLE "task_suggestions" ADD CONSTRAINT "task_suggestions_note_id_fkey" FOREIGN KEY ("note_id") REFERENCES "notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_suggestions" ADD CONSTRAINT "task_suggestions_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_suggestions" ADD CONSTRAINT "task_suggestions_analysis_run_id_fkey" FOREIGN KEY ("analysis_run_id") REFERENCES "ai_analysis_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
