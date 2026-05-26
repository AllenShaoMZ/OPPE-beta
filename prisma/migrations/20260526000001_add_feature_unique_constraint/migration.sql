-- AddUniqueConstraint: Feature(projectId, featureId)
-- 防止同一项目下出现重复 featureId
CREATE UNIQUE INDEX "Feature_projectId_featureId_key" ON "Feature"("projectId", "featureId");
