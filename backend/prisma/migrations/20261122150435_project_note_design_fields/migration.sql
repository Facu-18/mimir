-- AlterTable
ALTER TABLE "notes" ADD COLUMN     "title" VARCHAR(200);

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "archived_at" TIMESTAMP(3),
ADD COLUMN     "emoji" VARCHAR(16),
ADD COLUMN     "is_favorite" BOOLEAN NOT NULL DEFAULT false;
