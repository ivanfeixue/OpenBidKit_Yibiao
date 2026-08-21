const { ipcMain } = require('electron');

function registerPresalePlanIpc({ presalePlanStore, taskService }) {
  ipcMain.handle('presale-plan:load-state', () => presalePlanStore.loadPresalePlan());
  ipcMain.handle('presale-plan:import-source-documents', (_event, filePaths) => taskService.importPresaleSourceDocuments(filePaths));
  ipcMain.handle('presale-plan:remove-source-document', (_event, sourceId) => taskService.removePresaleSourceDocument(sourceId));
  ipcMain.handle('presale-plan:read-source-markdown', (_event, sourceId) => presalePlanStore.readSourceMarkdown(sourceId));
  ipcMain.handle('presale-plan:read-combined-source-markdown', () => presalePlanStore.readCombinedSourceMarkdown());
  ipcMain.handle('presale-plan:update-step', (_event, step) => presalePlanStore.updateStep(step));
  ipcMain.handle('presale-plan:save-project-info', (_event, projectInfo) => taskService.savePresaleProjectInfo(projectInfo));
  ipcMain.handle('presale-plan:save-analysis', (_event, markdown) => taskService.savePresaleAnalysis(markdown));
  ipcMain.handle('presale-plan:save-outline-config', (_event, payload) => presalePlanStore.saveOutlineConfig(payload));
  ipcMain.handle('presale-plan:save-outline', (_event, payload) => taskService.savePresaleOutline(payload));
  ipcMain.handle('presale-plan:save-chapter-content', (_event, payload) => presalePlanStore.saveChapterContent(payload));
  ipcMain.handle('presale-plan:clear', () => taskService.resetPresalePlan());
}

module.exports = {
  registerPresalePlanIpc,
};
