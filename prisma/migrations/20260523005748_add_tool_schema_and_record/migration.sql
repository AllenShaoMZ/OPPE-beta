-- CreateTable
CREATE TABLE "ToolSchema" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "projectId" INTEGER NOT NULL,
    "schema" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ToolSchema_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ToolRecord" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "toolSchemaId" INTEGER NOT NULL,
    "projectId" INTEGER NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ToolRecord_toolSchemaId_fkey" FOREIGN KEY ("toolSchemaId") REFERENCES "ToolSchema" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ToolSchema_projectId_key" ON "ToolSchema"("projectId");
