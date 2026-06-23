-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_BuildLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "projectId" INTEGER NOT NULL,
    "featuresCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'completed',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BuildLog_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_BuildLog" ("createdAt", "featuresCount", "id", "notes", "projectId", "status") SELECT "createdAt", "featuresCount", "id", "notes", "projectId", "status" FROM "BuildLog";
DROP TABLE "BuildLog";
ALTER TABLE "new_BuildLog" RENAME TO "BuildLog";
CREATE TABLE "new_Feature" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "projectId" INTEGER NOT NULL,
    "featureId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priority" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "steps" TEXT NOT NULL DEFAULT '[]',
    "passes" BOOLEAN NOT NULL DEFAULT false,
    "acceptanceCriteria" TEXT,
    "buildReport" TEXT,
    "qaReport" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Feature_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Feature" ("acceptanceCriteria", "buildReport", "category", "createdAt", "description", "featureId", "id", "passes", "priority", "projectId", "qaReport", "steps", "updatedAt") SELECT "acceptanceCriteria", "buildReport", "category", "createdAt", "description", "featureId", "id", "passes", "priority", "projectId", "qaReport", "steps", "updatedAt" FROM "Feature";
DROP TABLE "Feature";
ALTER TABLE "new_Feature" RENAME TO "Feature";
CREATE UNIQUE INDEX "Feature_projectId_featureId_key" ON "Feature"("projectId", "featureId");
CREATE TABLE "new_LLMConfig" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "userId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "providerType" TEXT NOT NULL,
    "apiKey" TEXT NOT NULL,
    "model" TEXT,
    "baseUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LLMConfig_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_LLMConfig" ("apiKey", "baseUrl", "createdAt", "id", "isActive", "model", "name", "providerType", "updatedAt", "userId") SELECT "apiKey", "baseUrl", "createdAt", "id", "isActive", "model", "name", "providerType", "updatedAt", "userId" FROM "LLMConfig";
DROP TABLE "LLMConfig";
ALTER TABLE "new_LLMConfig" RENAME TO "LLMConfig";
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
    CONSTRAINT "Project_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Project" ("createdAt", "currentFeatureId", "description", "engineerRole", "id", "isPublic", "name", "outputDirectory", "progressPercent", "status", "techStack", "updatedAt", "userId") SELECT "createdAt", "currentFeatureId", "description", "engineerRole", "id", "isPublic", "name", "outputDirectory", "progressPercent", "status", "techStack", "updatedAt", "userId" FROM "Project";
DROP TABLE "Project";
ALTER TABLE "new_Project" RENAME TO "Project";
CREATE TABLE "new_ToolRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "toolSchemaId" INTEGER NOT NULL,
    "projectId" INTEGER NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ToolRecord_toolSchemaId_fkey" FOREIGN KEY ("toolSchemaId") REFERENCES "ToolSchema" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ToolRecord_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ToolRecord" ("createdAt", "data", "id", "projectId", "toolSchemaId") SELECT "createdAt", "data", "id", "projectId", "toolSchemaId" FROM "ToolRecord";
DROP TABLE "ToolRecord";
ALTER TABLE "new_ToolRecord" RENAME TO "ToolRecord";
CREATE TABLE "new_ToolSchema" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "projectId" INTEGER NOT NULL,
    "schema" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ToolSchema_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_ToolSchema" ("createdAt", "id", "projectId", "schema", "updatedAt") SELECT "createdAt", "id", "projectId", "schema", "updatedAt" FROM "ToolSchema";
DROP TABLE "ToolSchema";
ALTER TABLE "new_ToolSchema" RENAME TO "ToolSchema";
CREATE UNIQUE INDEX "ToolSchema_projectId_key" ON "ToolSchema"("projectId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
