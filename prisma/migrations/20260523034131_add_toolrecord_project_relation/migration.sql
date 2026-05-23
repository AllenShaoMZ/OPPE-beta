-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ToolRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "toolSchemaId" INTEGER NOT NULL,
    "projectId" INTEGER NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ToolRecord_toolSchemaId_fkey" FOREIGN KEY ("toolSchemaId") REFERENCES "ToolSchema" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ToolRecord_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_ToolRecord" ("createdAt", "data", "id", "projectId", "toolSchemaId") SELECT "createdAt", "data", "id", "projectId", "toolSchemaId" FROM "ToolRecord";
DROP TABLE "ToolRecord";
ALTER TABLE "new_ToolRecord" RENAME TO "ToolRecord";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
