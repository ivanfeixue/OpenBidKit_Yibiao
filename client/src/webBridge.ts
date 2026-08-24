import type { YibiaoBridge } from './shared/types';

type Listener = (payload: unknown) => void;

const eventListeners = new Map<string, Set<Listener>>();
let eventSource: EventSource | null = null;

function ensureEvents() {
  if (eventSource || typeof EventSource === 'undefined') return;
  eventSource = new EventSource('/api/events');
  eventSource.addEventListener('message', (event) => {
    const payload = JSON.parse(event.data || '{}');
    emit(payload.channel, payload.payload);
  });
}

function emit(channel: string, payload: unknown) {
  eventListeners.get(channel)?.forEach((listener) => listener(payload));
}

async function invoke<T = unknown>(channel: string, ...args: unknown[]): Promise<T> {
  const response = await fetch('/api/invoke', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel, args }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) {
    throw new Error(result.message || `调用失败：${channel}`);
  }
  return result.data as T;
}

async function send(channel: string, ...args: unknown[]) {
  await fetch('/api/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ channel, args }),
  }).catch(() => undefined);
}

function on<T>(channel: string, callback: (payload: T) => void, subscribeChannel?: string) {
  ensureEvents();
  const listener: Listener = (payload) => callback(payload as T);
  const listeners = eventListeners.get(channel) || new Set<Listener>();
  listeners.add(listener);
  eventListeners.set(channel, listeners);
  if (subscribeChannel) void send(subscribeChannel);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) eventListeners.delete(channel);
  };
}

function pickFiles(options: { multiple?: boolean; accept?: string } = {}) {
  return new Promise<File[]>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = options.multiple !== false;
    if (options.accept) input.accept = options.accept;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const files = Array.from(input.files || []);
      input.remove();
      resolve(files);
    }, { once: true });
    input.click();
  });
}

async function uploadFiles(files: File[]) {
  if (!files.length) return [];
  const form = new FormData();
  files.forEach((file) => form.append('files', file, file.name));
  const response = await fetch('/api/upload', { method: 'POST', body: form });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) {
    throw new Error(result.message || '上传文件失败');
  }
  return (result.files || []).map((file: { path: string }) => file.path).filter(Boolean);
}

async function chooseAndUpload(options: { multiple?: boolean; accept?: string } = {}) {
  return uploadFiles(await pickFiles(options));
}

const documentAccept = '.txt,.md,.markdown,.doc,.docx,.wps,.pdf,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.gif,.bmp';

if (!window.yibiao) {
  const bridge: YibiaoBridge = {
    appName: '易标投标工具箱',
    platform: navigator.platform || 'web',
    getVersion: () => invoke('app:get-version'),
    getGpuHardwareAccelerationStatus: () => invoke('app:get-gpu-hardware-acceleration-status'),
    saveGpuHardwareAccelerationPreference: (enabled) => invoke('app:save-gpu-hardware-acceleration-preference', enabled),
    startGpuHardwareAccelerationTrial: () => invoke('app:start-gpu-hardware-acceleration-trial'),
    relaunchWithGpuHardwareAccelerationDisabled: () => invoke('app:relaunch-with-gpu-hardware-acceleration-disabled'),
    requiredOnlineServices: { getStatus: () => invoke('required-online-services:get-status') },
    getLatestVersion: () => invoke('app:get-latest-version'),
    getUpdateDownloadUrl: () => invoke('app:get-update-download-url'),
    openExternal: async (url) => {
      window.open(url, '_blank', 'noopener,noreferrer');
      return invoke<{ success: boolean; message?: string }>('app:open-external', url).catch(() => ({ success: true }));
    },
    checkUpdate: () => invoke('app:check-update'),
    startUpdate: () => invoke('app:start-update'),
    quitAndInstall: () => invoke('app:quit-and-install'),
    onUpdateProgress: (callback) => on('app:update-progress', callback),
    onUpdateDownloaded: (callback) => on('app:update-downloaded', callback),
    onUpdateError: (callback) => on('app:update-error', callback),
    onPluginUpdatesAvailable: (callback) => on('plugins:updates-available', callback),
    database: {
      getStatus: () => invoke('workspace-database:get-status'),
      onStatus: (callback) => on('workspace-database:status', callback),
    },
    ui: { setCurrentView: (view) => invoke('ui:set-current-view', view) },
    config: {
      load: () => invoke('config:load'),
      save: (config) => invoke('config:save', config),
      listModels: (config) => invoke('config:list-models', config),
      getModelInfo: (modelName) => invoke('config:get-model-info', modelName),
      openConfigFolder: () => invoke('config:open-config-folder'),
    },
    license: {
      getStatus: () => invoke('license:get-status'),
      refresh: () => invoke('license:refresh'),
      importOfflineFile: async () => invoke('license:import-offline-file'),
      activateOfflineCode: (code) => invoke('license:activate-offline-code', code),
    },
    ai: {
      chat: (request) => invoke('ai:chat', request),
      requestJson: (request) => invoke('ai:request-json', request),
      testImageModel: (config) => invoke('ai:test-image-model', config),
      onHttpError: (callback) => on('ai:http-error', callback),
    },
    autoConfirmation: {
      getState: () => invoke('auto-confirmation:get-state'),
      setEnabled: (enabled) => invoke('auto-confirmation:set-enabled', enabled),
      onChanged: (callback) => on('auto-confirmation:state', callback, 'auto-confirmation:subscribe'),
    },
    agent: {
      run: (payload) => invoke('agent:run', payload),
      selfCheck: () => invoke('agent:self-check'),
      exportSelfCheckReport: (payload) => invoke('agent:export-self-check-report', payload),
      getStatus: () => invoke('agent:get-status'),
      restart: (reason) => invoke('agent:restart', reason),
      getPendingQuestion: () => invoke('agent:get-pending-question'),
      answerQuestion: (payload) => invoke('agent:answer-question', payload),
      suppressQuestionAutoAnswer: (payload) => invoke('agent:suppress-question-auto-answer', payload),
      onStatus: (callback) => on('agent:status', callback, 'agent:subscribe'),
      onQuestion: (callback) => on('agent:question-state', callback, 'agent:subscribe'),
    },
    developerTokenStats: {
      openWindow: () => invoke('developer-token-stats:open-window'),
      get: () => invoke('developer-token-stats:get'),
      reset: () => invoke('developer-token-stats:reset'),
      onChanged: (callback) => on('developer-token-stats:changed', callback),
    },
    developerAgentMonitor: {
      openWindow: () => invoke('developer-agent-monitor:open-window'),
      openWorkspace: (workspaceDir) => invoke('developer-agent-monitor:open-workspace', workspaceDir),
      attach: () => invoke('developer-agent-monitor:attach'),
      detach: () => invoke('developer-agent-monitor:detach'),
      onEvent: (callback) => on('developer-agent-monitor:event', callback),
    },
    developerExpansionReplaceTest: { run: (payload) => invoke('developer-expansion-replace-test:run', payload) },
    file: {
      selectDuplicateCheckFiles: async (options = {}) => {
        const filePaths = options.filePaths?.length ? options.filePaths : await chooseAndUpload({ multiple: options.multiple !== false, accept: documentAccept });
        return invoke('file:select-duplicate-check-files', { ...options, filePaths });
      },
      getPathForFile: () => '',
    },
    knowledgeBase: {
      list: () => invoke('knowledge-base:list'),
      createFolder: (name) => invoke('knowledge-base:create-folder', name),
      renameFolder: (folderId, name) => invoke('knowledge-base:rename-folder', folderId, name),
      reorderFolder: (draggedFolderId, targetFolderId, position) => invoke('knowledge-base:reorder-folder', draggedFolderId, targetFolderId, position),
      deleteFolder: (folderId) => invoke('knowledge-base:delete-folder', folderId),
      deleteDocument: (documentId) => invoke('knowledge-base:delete-document', documentId),
      moveDocument: (documentId, targetFolderId, targetDocumentId, position) => invoke('knowledge-base:move-document', documentId, targetFolderId, targetDocumentId, position),
      uploadDocuments: async (folderId) => invoke('knowledge-base:upload-documents-web', folderId, await chooseAndUpload({ multiple: true, accept: documentAccept })),
      retryDocument: (documentId) => invoke('knowledge-base:retry-document', documentId),
      startMatching: (documentId, batchSize) => invoke('knowledge-base:start-matching', documentId, batchSize),
      readMarkdown: (documentId) => invoke('knowledge-base:read-markdown', documentId),
      readItems: (documentId) => invoke('knowledge-base:read-items', documentId),
      readAnalysis: (documentId) => invoke('knowledge-base:read-analysis', documentId),
      onEvent: (callback) => on('knowledge-base:event', callback),
    },
    technicalPlan: {
      loadState: () => invoke('technical-plan:load-state'),
      importTenderDocument: async (filePaths) => invoke('technical-plan:import-tender-document', filePaths?.length ? filePaths : await chooseAndUpload({ multiple: true, accept: documentAccept })),
      removeTenderDocument: (sourceId) => invoke('technical-plan:remove-tender-document', sourceId),
      importOriginalPlanDocument: async (filePaths) => invoke('technical-plan:import-original-plan-document', filePaths?.length ? filePaths : await chooseAndUpload({ multiple: true, accept: documentAccept })),
      checkBidSections: () => invoke('technical-plan:check-bid-sections'),
      selectBidSection: (selectedSection) => invoke('technical-plan:select-bid-section', selectedSection),
      readTenderMarkdown: () => invoke('technical-plan:read-tender-markdown'),
      readTenderSourceMarkdown: (sourceId) => invoke('technical-plan:read-tender-source-markdown', sourceId),
      readOriginalPlanMarkdown: () => invoke('technical-plan:read-original-plan-markdown'),
      updateStep: (step) => invoke('technical-plan:update-step', step),
      setWorkflowKind: (workflowKind) => invoke('technical-plan:set-workflow-kind', workflowKind),
      switchWorkflowKind: (workflowKind) => invoke('technical-plan:switch-workflow-kind', workflowKind),
      saveBidAnalysisConfig: (payload) => invoke('technical-plan:save-bid-analysis-config', payload),
      saveOutlineConfig: (payload) => invoke('technical-plan:save-outline-config', payload),
      saveOutlineSelection: (payload) => invoke('tasks:confirm-outline-selection', payload),
      saveOutline: (payload) => invoke('technical-plan:save-outline', payload),
      saveGlobalFactsConfig: (payload) => invoke('technical-plan:save-global-facts-config', payload),
      saveGlobalFacts: (globalFacts) => invoke('technical-plan:save-global-facts', globalFacts),
      saveContentGenerationOptions: (options) => invoke('technical-plan:save-content-generation-options', options),
      saveChapterContent: (payload) => invoke('technical-plan:save-chapter-content', payload),
      clear: () => invoke('technical-plan:clear'),
      openBidTemplate: () => invoke('technical-plan:open-bid-template'),
    },
    feasibilityReport: {
      loadState: () => invoke('feasibility-report:load-state'),
      importSourceDocuments: async (filePaths) => invoke('feasibility-report:import-source-documents', filePaths?.length ? filePaths : await chooseAndUpload({ multiple: true, accept: documentAccept })),
      removeSourceDocument: (sourceId) => invoke('feasibility-report:remove-source-document', sourceId),
      readSourceMarkdown: (sourceId) => invoke('feasibility-report:read-source-markdown', sourceId),
      readCombinedSourceMarkdown: () => invoke('feasibility-report:read-combined-source-markdown'),
      updateStep: (step) => invoke('feasibility-report:update-step', step),
      saveProjectInfo: (projectInfo) => invoke('feasibility-report:save-project-info', projectInfo),
      saveAnalysis: (markdown) => invoke('feasibility-report:save-analysis', markdown),
      saveOutlineConfig: (payload) => invoke('feasibility-report:save-outline-config', payload),
      saveOutline: (payload) => invoke('feasibility-report:save-outline', payload),
      saveKeyParameters: (markdown) => invoke('feasibility-report:save-key-parameters', markdown),
      saveChapterContent: (payload) => invoke('feasibility-report:save-chapter-content', payload),
      clear: () => invoke('feasibility-report:clear'),
    },
    presalePlan: {
      loadState: () => invoke('presale-plan:load-state'),
      importSourceDocuments: async (filePaths) => invoke('presale-plan:import-source-documents', filePaths?.length ? filePaths : await chooseAndUpload({ multiple: true, accept: documentAccept })),
      removeSourceDocument: (sourceId) => invoke('presale-plan:remove-source-document', sourceId),
      readSourceMarkdown: (sourceId) => invoke('presale-plan:read-source-markdown', sourceId),
      readCombinedSourceMarkdown: () => invoke('presale-plan:read-combined-source-markdown'),
      updateStep: (step) => invoke('presale-plan:update-step', step),
      saveProjectInfo: (projectInfo) => invoke('presale-plan:save-project-info', projectInfo),
      saveAnalysis: (markdown) => invoke('presale-plan:save-analysis', markdown),
      saveOutlineConfig: (payload) => invoke('presale-plan:save-outline-config', payload),
      saveOutline: (payload) => invoke('presale-plan:save-outline', payload),
      saveChapterContent: (payload) => invoke('presale-plan:save-chapter-content', payload),
      clear: () => invoke('presale-plan:clear'),
    },
    duplicateCheck: {
      loadState: () => invoke('duplicate-check:load-state'),
      saveFiles: (payload) => invoke('duplicate-check:save-files', payload),
      saveUiState: (payload) => invoke('duplicate-check:save-ui-state', payload),
      updateState: (partial) => invoke('duplicate-check:update-state', partial),
      clear: () => invoke('duplicate-check:clear'),
    },
    rejectionCheck: {
      loadState: () => invoke('rejection-check:load-state'),
      importDocument: async (role, filePaths) => invoke('rejection-check:import-document', role, filePaths?.length ? filePaths : await chooseAndUpload({ multiple: true, accept: documentAccept })),
      importTenderFromTechnicalPlan: () => invoke('rejection-check:import-tender-from-technical-plan'),
      removeDocument: (role, documentId) => invoke('rejection-check:remove-document', role, documentId),
      saveUiState: (payload) => invoke('rejection-check:save-ui-state', payload),
      updateState: (partial) => invoke('rejection-check:update-state', partial),
      clear: () => invoke('rejection-check:clear'),
    },
    templates: {
      list: () => invoke('templates:list'),
      get: (templateId) => invoke('templates:get', templateId),
      create: (config) => invoke('templates:create', config),
      update: (templateId, config) => invoke('templates:update', templateId, config),
      delete: (templateId) => invoke('templates:delete', templateId),
    },
    tasks: {
      startBidSectionExtraction: (payload) => invoke('tasks:start-bid-section-extraction', payload),
      startBidAnalysis: (payload) => invoke('tasks:start-bid-analysis', payload),
      startOutlineGeneration: (payload) => invoke('tasks:start-outline-generation', payload),
      suppressOutlineSelectionAutoConfirmation: (payload) => invoke('tasks:suppress-outline-selection-auto-confirmation', payload),
      startGlobalFactsGeneration: (payload) => invoke('tasks:start-global-facts-generation', payload),
      startContentGeneration: (payload) => invoke('tasks:start-content-generation', payload),
      pauseContentGeneration: () => invoke('tasks:pause-content-generation'),
      startRejectionItemsExtraction: (payload) => invoke('tasks:start-rejection-items-extraction', payload),
      startRejectionCheck: (payload) => invoke('tasks:start-rejection-check', payload),
      startDuplicateAnalysis: (payload) => invoke('tasks:start-duplicate-analysis', payload),
      startFeasibilityAnalysis: (payload) => invoke('tasks:start-feasibility-analysis', payload),
      startFeasibilityOutline: (payload) => invoke('tasks:start-feasibility-outline', payload),
      startFeasibilityParameters: (payload) => invoke('tasks:start-feasibility-parameters', payload),
      startFeasibilityContent: (payload) => invoke('tasks:start-feasibility-content', payload),
      pauseFeasibilityContent: () => invoke('tasks:pause-feasibility-content'),
      startFeasibilityHumanWriting: (payload) => invoke('tasks:start-feasibility-human-writing', payload),
      startPresalePlanAnalysis: (payload) => invoke('tasks:start-presale-plan-analysis', payload),
      startPresalePlanOutline: (payload) => invoke('tasks:start-presale-plan-outline', payload),
      startPresalePlanContent: (payload) => invoke('tasks:start-presale-plan-content', payload),
      pausePresalePlanContent: () => invoke('tasks:pause-presale-plan-content'),
      startPresalePlanHumanWriting: (payload) => invoke('tasks:start-presale-plan-human-writing', payload),
      getActiveTasks: () => invoke('tasks:get-active'),
      onTaskEvent: (callback) => on('tasks:event', callback, 'tasks:subscribe'),
    },
    export: {
      exportWord: (payload) => invoke('export:word', payload),
      openFile: (filePath) => invoke('export:open-file', filePath),
      onWordExportProgress: (callback) => on('export:word-progress', callback),
    },
    systemFonts: { list: () => invoke('system-fonts:list') },
    plugins: {
      getAvailablePlugins: () => invoke('plugins:getAvailablePlugins'),
      install: (pluginId) => invoke('plugins:install', pluginId),
      installOffline: () => invoke('plugins:installOffline'),
      uninstall: (pluginId) => invoke('plugins:uninstall', pluginId),
      enable: (pluginId) => invoke('plugins:enable', pluginId),
      disable: (pluginId) => invoke('plugins:disable', pluginId),
      update: (pluginId) => invoke('plugins:update', pluginId),
      checkUpdates: () => invoke('plugins:checkUpdates'),
      updateAll: () => invoke('plugins:updateAll'),
      openConfig: (pluginId) => invoke('plugins:openConfig', pluginId),
      refreshMarket: () => invoke('plugins:refreshMarket'),
      clearUpdateFailedState: (pluginId) => invoke('plugins:clearUpdateFailedState', pluginId),
      notifyEvent: (pluginId, event, payload) => invoke('plugins:notify-event', pluginId, event, payload),
    },
  };

  window.yibiao = bridge;
  window.yibiaoClient = { appName: bridge.appName, platform: bridge.platform };
}
