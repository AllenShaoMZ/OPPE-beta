-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Project" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "currentFeatureId" TEXT,
    "progressPercent" INTEGER NOT NULL DEFAULT 0,
    "outputDirectory" TEXT,
    "techStack" TEXT NOT NULL DEFAULT 'vanilla',
    "engineerRole" TEXT NOT NULL DEFAULT 'fullstack',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_Project" ("createdAt", "currentFeatureId", "description", "id", "isPublic", "name", "outputDirectory", "progressPercent", "status", "techStack", "updatedAt", "userId") SELECT "createdAt", "currentFeatureId", "description", "id", "isPublic", "name", "outputDirectory", "progressPercent", "status", "techStack", "updatedAt", "userId" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
