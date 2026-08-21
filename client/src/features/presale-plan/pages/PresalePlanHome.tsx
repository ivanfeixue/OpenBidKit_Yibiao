import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { trackPageView } from '../../../shared/analytics/analytics';
import { AppDialog, AppSwitch, FloatingToolbar, ProgressBar, ToolbarArrowLeftIcon, ToolbarArrowRightIcon, ToolbarDocumentIcon, useToast } from '../../../shared/ui';
import type { FloatingToolbarGroup } from '../../../shared/ui';
import type { OutlineItem } from '../../../shared/types';
import type { ExportFormatConfig, ExportTemplateRecord } from '../../../shared/types/exportFormat';
import { DEFAULT_EXPORT_FORMAT } from '../../../shared/types/exportFormat';
import type { SectionId } from '../../../shared/types/navigation';
import { TemplatePreview } from '../../export-format/pages/ExportFormatPage';
import { buildExportFormatCssVars } from '../../../shared/utils/exportFormatCss';
import type { WordExportProgressEvent } from '../../../shared/types';
import AnalysisPage from './AnalysisPage';
import ContentPage from './ContentPage';
import OutlinePage from './OutlinePage';
import RequirementsPage from './RequirementsPage';
import SourcesPage from './SourcesPage';
import type { PresaleExportOptions, PresaleOutlineTemplate, PresalePlanState, PresalePlanStep, PresaleProjectInfo } from '../types';
import {
  collectPresaleLeaves,
  DEFAULT_PRESALE_EXPORT_OPTIONS,
  DEFAULT_PRESALE_PROJECT_INFO,
  PRESALE_STEP_LABELS,
  PRESALE_STEPS,
} from '../types';

interface PresalePlanHomeProps {
  registerLeaveGuard?: (guard: ((nextSection?: string) => Promise<boolean>) | null) => void;
  onSectionChange?: (section: SectionId) => void;
}

const initialExportProgress = {
  open: false,
  running: false,
  progress: 0,
  message: '',
  warnings: [] as string[],
  filePath: '',
  error: '',
};

function hasOwn(value: object | null | undefined, field: string) {
  return Object.prototype.hasOwnProperty.call(value || {}, field);
}

function isActiveStatus(status?: string) {
  return status === 'running' || status === 'pausing';
}

function sameProjectInfo(left: PresaleProjectInfo, right: PresaleProjectInfo) {
  return JSON.stringify(left) === JSON.stringify(right);
}

const emptyState: PresalePlanState = {
  step: 'requirements',
  projectInfo: DEFAULT_PRESALE_PROJECT_INFO,
  sourceFiles: [],
  analysisMarkdown: '',
  outlineTemplate: 'general',
  targetWords: 30000,
  referenceDocumentIds: [],
  outlineData: null,
};

function PresalePlanHome({ registerLeaveGuard, onSectionChange }: PresalePlanHomeProps) {
  const { showToast } = useToast();
  const [state, setState] = useState<PresalePlanState>(emptyState);
  const [draftProjectInfo, setDraftProjectInfo] = useState<PresaleProjectInfo>(DEFAULT_PRESALE_PROJECT_INFO);
  const [analysisDraft, setAnalysisDraft] = useState('');
  const [busyImport, setBusyImport] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [exportOptions, setExportOptions] = useState<PresaleExportOptions>(DEFAULT_PRESALE_EXPORT_OPTIONS);
  const [exportTemplateDialogOpen, setExportTemplateDialogOpen] = useState(false);
  const [exportTemplates, setExportTemplates] = useState<ExportTemplateRecord[]>([]);
  const [exportTemplatesLoading, setExportTemplatesLoading] = useState(false);
  const [exportTemplateSearch, setExportTemplateSearch] = useState('');
  const [selectedExportTemplateId, setSelectedExportTemplateId] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(initialExportProgress);

  const activeIndex = Math.max(0, PRESALE_STEPS.indexOf(state.step));
  const analysisRunning = isActiveStatus(state.analysisTask?.status);
  const outlineRunning = isActiveStatus(state.outlineTask?.status);
  const contentRunning = isActiveStatus(state.contentTask?.status);
  const contentPaused = state.contentTask?.status === 'paused';
  const reviewRunning = isActiveStatus(state.humanWritingTask?.status);
  const anyRunning = analysisRunning || outlineRunning || contentRunning || reviewRunning;
  const generatedContentCount = state.outlineData?.outline
    ? collectPresaleLeaves(state.outlineData.outline).filter((item) => item.content?.trim()).length
    : 0;
  const wrappingEnabled = exportOptions.includeCover || exportOptions.includePreparationNotes || exportOptions.includeAppendixTables;
  const selectedExportTemplate = exportTemplates.find((item) => item.template_id === selectedExportTemplateId) || null;
  const exportTemplatePreviewStyle = useMemo(
    () => buildExportFormatCssVars(selectedExportTemplate?.config || DEFAULT_EXPORT_FORMAT),
    [selectedExportTemplate],
  );
  const filteredExportTemplates = useMemo(() => {
    const keyword = exportTemplateSearch.trim().toLowerCase();
    if (!keyword) return exportTemplates;
    return exportTemplates.filter((template) => template.template_name.toLowerCase().includes(keyword));
  }, [exportTemplateSearch, exportTemplates]);

  useEffect(() => {
    trackPageView(`presale-plan/${state.step}`);
    void window.yibiao?.ui?.setCurrentView({ section: 'presale-plan', step: state.step });
  }, [state.step]);

  useEffect(() => {
    let mounted = true;
    let unsubscribe: (() => void) | undefined;

    const applyTaskPatch = (event: { presalePlanPatch?: Partial<PresalePlanState> }) => {
      const patch = event.presalePlanPatch;
      if (!patch) return;
      setState((prev) => {
        const next = { ...prev };
        (Object.keys(patch) as Array<keyof PresalePlanState>).forEach((key) => {
          if (hasOwn(patch, key)) {
            (next as Record<string, unknown>)[key] = patch[key];
          }
        });
        return next;
      });
      if (hasOwn(patch, 'analysisMarkdown') && patch.analysisMarkdown !== undefined) {
        setAnalysisDraft(patch.analysisMarkdown || '');
      }
      if (hasOwn(patch, 'projectInfo') && patch.projectInfo) {
        setDraftProjectInfo(patch.projectInfo);
      }
    };

    void (async () => {
      try {
        const next = await window.yibiao?.presalePlan.loadState();
        if (!mounted) return;
        if (next) {
          setState(next);
          setDraftProjectInfo(next.projectInfo);
          setAnalysisDraft(next.analysisMarkdown);
        }
      } catch (error) {
        if (mounted) {
          showToast(error instanceof Error ? error.message : '读取售前状态失败', 'error');
        }
      }
      if (!mounted || !window.yibiao?.tasks) return;
      unsubscribe = window.yibiao.tasks.onTaskEvent(applyTaskPatch);
      window.yibiao.tasks.getActiveTasks().catch(() => undefined);
    })();

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [showToast]);

  useEffect(() => {
    registerLeaveGuard?.(async () => {
      if (anyRunning) {
        showToast('后台任务仍在运行，离开页面不会取消任务。', 'info');
      }
      return true;
    });
    return () => registerLeaveGuard?.(null);
  }, [anyRunning, registerLeaveGuard, showToast]);

  const applyLoadedState = (next: PresalePlanState) => {
    setState(next);
    setDraftProjectInfo(next.projectInfo);
    setAnalysisDraft(next.analysisMarkdown);
  };

  const persistProjectInfoIfNeeded = async () => {
    if (sameProjectInfo(draftProjectInfo, state.projectInfo)) {
      return state;
    }
    const saved = await window.yibiao!.presalePlan.saveProjectInfo(draftProjectInfo);
    applyLoadedState(saved);
    return saved;
  };

  const persistAnalysisIfNeeded = async () => {
    if (analysisDraft === state.analysisMarkdown) return;
    const next = await window.yibiao!.presalePlan.saveAnalysis(analysisDraft);
    applyLoadedState(next);
  };

  const switchStep = async (step: PresalePlanStep) => {
    if (step !== 'requirements' && !draftProjectInfo.projectName.trim()) {
      showToast('请先填写项目名称', 'info');
      return;
    }
    const movingForward = PRESALE_STEPS.indexOf(step) > activeIndex;
    try {
      if (state.step === 'requirements') {
        await persistProjectInfoIfNeeded();
      }
      if (movingForward && state.step === 'analysis') {
        await persistAnalysisIfNeeded();
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : '保存当前步骤失败', 'error');
      return;
    }
    setState((prev) => ({ ...prev, step }));
    window.yibiao?.presalePlan.updateStep(step).catch((error) => {
      showToast(error instanceof Error ? error.message : '保存步骤失败', 'error');
    });
  };

  const goToOffset = async (offset: number) => {
    const next = PRESALE_STEPS[activeIndex + offset];
    if (next) await switchStep(next);
  };

  const importSources = async (filePaths?: string[]) => {
    setBusyImport(true);
    try {
      const result = await window.yibiao!.presalePlan.importSourceDocuments(filePaths);
      if (!result?.success) {
        showToast(result?.message || '未导入文件', result?.message === '已取消选择' ? 'info' : 'error');
        return;
      }
      applyLoadedState(await window.yibiao!.presalePlan.loadState());
      showToast(result.message || '资料已导入', 'success');
    } finally {
      setBusyImport(false);
    }
  };

  const removeSource = async (sourceId: string) => {
    const result = await window.yibiao!.presalePlan.removeSourceDocument(sourceId);
    if (!result.success) {
      showToast(result.message || '移除失败', 'error');
      return;
    }
    applyLoadedState(await window.yibiao!.presalePlan.loadState());
    showToast(result.message || '已移除资料', 'success');
  };

  const startAnalysis = async () => {
    try {
      await persistProjectInfoIfNeeded();
      await window.yibiao!.tasks.startPresalePlanAnalysis();
    } catch (error) {
      showToast(error instanceof Error ? error.message : '启动分析失败', 'error');
    }
  };

  const saveAnalysis = async () => {
    setSaving(true);
    try {
      const next = await window.yibiao!.presalePlan.saveAnalysis(analysisDraft);
      applyLoadedState(next);
      showToast('需求分析已保存', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '保存分析失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const startOutline = async (config: {
    outlineTemplate: PresaleOutlineTemplate;
    targetWords: number;
    referenceDocumentIds: string[];
  }) => {
    try {
      await window.yibiao!.tasks.startPresalePlanOutline(config);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '启动目录生成失败', 'error');
    }
  };

  const loadExportTemplates = useCallback(async () => {
    setExportTemplatesLoading(true);
    try {
      const templates = await window.yibiao?.templates.list();
      const nextTemplates = templates || [];
      setExportTemplates(nextTemplates);
      setSelectedExportTemplateId((prev) => (nextTemplates.some((item) => item.template_id === prev) ? prev : nextTemplates[0]?.template_id || ''));
    } catch (error) {
      setExportTemplates([]);
      setSelectedExportTemplateId('');
      showToast(error instanceof Error ? error.message : '读取导出模板失败', 'error');
    } finally {
      setExportTemplatesLoading(false);
    }
  }, [showToast]);

  const openExportTemplateDialog = async () => {
    if (!state.outlineData?.outline?.length) {
      showToast('请先生成目录', 'info');
      return;
    }
    setExportTemplateDialogOpen(true);
    setExportTemplateSearch('');
    await loadExportTemplates();
  };

  const runExportWord = async (exportFormat: ExportFormatConfig) => {
    if (!state.outlineData?.outline?.length) {
      showToast('请先生成目录', 'info');
      return;
    }
    const requestId = `export-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    let unsubscribe: (() => void) | undefined;
    try {
      setIsExporting(true);
      setExportProgress({
        ...initialExportProgress,
        open: true,
        running: true,
        progress: 2,
        message: '正在准备导出 Word。',
      });
      unsubscribe = window.yibiao?.export.onWordExportProgress((event: WordExportProgressEvent) => {
        if (event.requestId && event.requestId !== requestId) return;
        setExportProgress((prev) => ({
          ...prev,
          open: true,
          running: event.phase === 'running',
          progress: event.progress,
          message: event.message,
          warnings: event.warnings || prev.warnings,
          error: event.phase === 'error' ? event.message : '',
        }));
      });
      const result = await window.yibiao!.export.exportWord({
        requestId,
        project_name: state.projectInfo.projectName || '售前技术方案',
        outline: state.outlineData.outline,
        export_format: exportFormat,
        presale_options: {
          ...exportOptions,
          documentCode: String(exportOptions.documentCode || '').trim() || `SQFA-${Date.now().toString().slice(-6)}`,
          project_info: state.projectInfo,
        },
      });
      if ( (result as { canceled?: boolean }).canceled) {
        setExportProgress(initialExportProgress);
        showToast('已取消导出', 'info');
        return;
      }
      if (!result.success) {
        throw new Error(result.message || '导出失败');
      }
      setExportProgress((prev) => ({
        ...prev,
        open: true,
        running: false,
        progress: 100,
        message: result.message || 'Word 已导出，请打开文档核对封面、附表和正文。',
        warnings: result.warnings || prev.warnings,
        filePath: result.path || '',
      }));
      showToast(result.message || 'Word 已导出', result.warnings?.length ? 'info' : 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : '导出失败';
      setExportProgress((prev) => ({
        ...prev,
        open: true,
        running: false,
        progress: 100,
        message,
        error: message,
      }));
      showToast(message, 'error');
    } finally {
      setIsExporting(false);
      unsubscribe?.();
    }
  };

  const confirmExportTemplate = async () => {
    if (!selectedExportTemplate) {
      showToast('请先选择导出模板', 'info');
      return;
    }
    setExportTemplateDialogOpen(false);
    await runExportWord(selectedExportTemplate.config);
  };

  const createExportTemplate = () => {
    if (!onSectionChange) {
      showToast('请从左侧菜单进入模板设置新建模板', 'info');
      return;
    }
    setExportTemplateDialogOpen(false);
    onSectionChange('new-template');
  };

  const handleOpenExportedFile = async () => {
    if (!exportProgress.filePath) return;
    try {
      await window.yibiao?.export.openFile(exportProgress.filePath);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '打开文件失败', 'error');
    }
  };

  const nextDisabled = state.step === 'requirements'
    ? !draftProjectInfo.projectName.trim()
    : state.step === 'sources'
      ? busyImport
      : state.step === 'analysis'
        ? !state.analysisMarkdown.trim() || analysisRunning
        : state.step === 'outline'
          ? !state.outlineData?.outline?.length || outlineRunning
          : true;

  const toolbarGroups: FloatingToolbarGroup[] = [
    {
      id: 'presale-reset',
      actions: [{ id: 'reset', label: '重置', variant: 'danger', onClick: () => setResetOpen(true) }],
    },
    {
      id: 'presale-navigation',
      actions: state.step === 'content'
        ? [
          {
            id: 'previous-step',
            label: '上一步',
            icon: <ToolbarArrowLeftIcon />,
            disabled: activeIndex <= 0 || anyRunning,
            tooltip: activeIndex <= 0 ? '当前已经是第一步' : `返回${PRESALE_STEP_LABELS[PRESALE_STEPS[activeIndex - 1]]}`,
            onClick: () => { void goToOffset(-1); },
          },
          {
            id: 'export-word',
            label: isExporting ? '导出中...' : '导出 Word',
            icon: <ToolbarDocumentIcon />,
            variant: 'primary',
            disabled: contentRunning || reviewRunning || isExporting || !state.outlineData,
            tooltip: contentRunning || reviewRunning
              ? '正文生成或暂停处理中，完成暂停后再导出'
              : isExporting
                ? 'Word 正在导出，请稍候'
                : contentPaused
                  ? '正文生成已暂停，可导出当前已完成内容'
                  : generatedContentCount
                    ? '导出当前售前技术方案正文'
                    : '可导出空目录文档，建议先生成正文',
            onClick: () => { void openExportTemplateDialog(); },
          },
        ]
        : [
          {
            id: 'previous-step',
            label: '上一步',
            icon: <ToolbarArrowLeftIcon />,
            disabled: activeIndex <= 0,
            tooltip: activeIndex <= 0 ? '当前已经是第一步' : `返回${PRESALE_STEP_LABELS[PRESALE_STEPS[activeIndex - 1]]}`,
            onClick: () => { void goToOffset(-1); },
          },
          {
            id: 'next-step',
            label: '下一步',
            icon: <ToolbarArrowRightIcon />,
            variant: 'primary',
            disabled: nextDisabled,
            tooltip: nextDisabled ? '请先完成本步骤' : `进入${PRESALE_STEP_LABELS[PRESALE_STEPS[activeIndex + 1]]}`,
            onClick: () => { void goToOffset(1); },
          },
        ],
    },
  ];

  return (
    <div className="page-stack technical-workbench">
      {state.step === 'requirements' && (
        <RequirementsPage
          projectInfo={draftProjectInfo}
          onProjectInfoChange={setDraftProjectInfo}
        />
      )}
      {state.step === 'sources' && (
        <SourcesPage
          sourceFiles={state.sourceFiles}
          busy={busyImport}
          onImport={importSources}
          onRemove={removeSource}
        />
      )}
      {state.step === 'analysis' && (
        <AnalysisPage
          analysisMarkdown={analysisDraft}
          task={state.analysisTask}
          running={analysisRunning}
          saving={saving}
          dirty={analysisDraft !== state.analysisMarkdown}
          onChange={setAnalysisDraft}
          onSave={saveAnalysis}
          onStart={startAnalysis}
        />
      )}
      {state.step === 'outline' && (
        <OutlinePage
          outlineTemplate={state.outlineTemplate}
          targetWords={state.targetWords}
          referenceDocumentIds={state.referenceDocumentIds}
          outlineData={state.outlineData}
          task={state.outlineTask}
          running={outlineRunning}
          locked={contentRunning || contentPaused || reviewRunning}
          hasAnalysis={Boolean(state.analysisMarkdown.trim())}
          onConfigChange={async (config) => {
            const next = await window.yibiao!.presalePlan.saveOutlineConfig(config);
            setState(next);
          }}
          onOutlineSaved={async (request) => {
            const patch = await window.yibiao!.presalePlan.saveOutline(request);
            setState((prev) => ({ ...prev, ...patch }));
          }}
          onStart={startOutline}
        />
      )}
      {state.step === 'content' && (
        <ContentPage
          outlineData={state.outlineData}
          contentTask={state.contentTask}
          humanWritingTask={state.humanWritingTask}
          generating={contentRunning}
          reviewing={reviewRunning}
          locked={contentRunning || contentPaused || reviewRunning}
          onSave={async (item: OutlineItem, content: string) => {
            const patch = await window.yibiao!.presalePlan.saveChapterContent({ nodeId: item.id, content });
            setState((prev) => ({ ...prev, ...patch }));
            showToast('章节已保存', 'success');
          }}
        />
      )}

      <FloatingToolbar groups={toolbarGroups} label="售前技术方案工具条" />

      <AppDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        kicker="重置"
        title="重置售前技术方案？"
        description="将清空本模块的项目需求、分析、目录和正文，不影响技术方案、知识库和其他功能。"
        actions={(
          <>
            <button type="button" className="secondary-action" onClick={() => setResetOpen(false)}>取消</button>
            <button
              type="button"
              className="danger-action"
              onClick={() => {
                void window.yibiao!.presalePlan.clear().then(async (result) => {
                  setResetOpen(false);
                  applyLoadedState(await window.yibiao!.presalePlan.loadState());
                  showToast(result.message || '已重置', 'success');
                }).catch((error) => showToast(error instanceof Error ? error.message : '重置失败', 'error'));
              }}
            >确认重置</button>
          </>
        )}
      />

      <Dialog.Root open={exportTemplateDialogOpen} onOpenChange={(open) => !open && !isExporting && setExportTemplateDialogOpen(false)}>
        <Dialog.Portal>
          <Dialog.Overlay className="content-regenerate-modal" />
          <Dialog.Content className="export-template-select-dialog feasibility-export-dialog">
            <div className="export-template-select-head">
              <div>
                <span className="section-kicker">Word 导出</span>
                <Dialog.Title>选择导出模板</Dialog.Title>
                <Dialog.Description>选择一个已保存模板后继续导出。售前封面、编制说明和基本信息附表在下方单独确认。</Dialog.Description>
              </div>
              <Dialog.Close className="detail-help-close" type="button" aria-label="关闭模板选择" disabled={isExporting}>×</Dialog.Close>
            </div>

            <div className="feasibility-export-options">
              <label>
                <span>售前专用封面</span>
                <AppSwitch checked={exportOptions.includeCover} onCheckedChange={(checked) => setExportOptions((prev) => ({ ...prev, includeCover: checked }))} aria-label="售前专用封面" />
              </label>
              <label>
                <span>编制说明</span>
                <AppSwitch checked={exportOptions.includePreparationNotes} onCheckedChange={(checked) => setExportOptions((prev) => ({ ...prev, includePreparationNotes: checked }))} aria-label="编制说明" />
              </label>
              <label>
                <span>基本信息附表</span>
                <AppSwitch checked={exportOptions.includeAppendixTables} onCheckedChange={(checked) => setExportOptions((prev) => ({ ...prev, includeAppendixTables: checked }))} aria-label="基本信息附表" />
              </label>
              <label>
                <span>编制单位</span>
                <input value={exportOptions.preparationUnit} onChange={(event) => setExportOptions((prev) => ({ ...prev, preparationUnit: event.target.value }))} placeholder="售前解决方案中心" />
              </label>
              <label>
                <span>密级</span>
                <input value={exportOptions.securityLevel} onChange={(event) => setExportOptions((prev) => ({ ...prev, securityLevel: event.target.value }))} placeholder="内部资料 / 普通" />
              </label>
              <label>
                <span>文档号</span>
                <input value={exportOptions.documentCode} onChange={(event) => setExportOptions((prev) => ({ ...prev, documentCode: event.target.value }))} placeholder="留空则自动生成 SQFA- 编号" />
              </label>
            </div>

            <div className="export-template-select-body">
              <section className="export-template-select-list-panel" aria-label="模板列表">
                <input
                  className="export-template-select-search"
                  type="text"
                  value={exportTemplateSearch}
                  onChange={(event) => setExportTemplateSearch(event.target.value)}
                  placeholder="搜索模板名称"
                />
                <div className="export-template-select-list">
                  {exportTemplatesLoading ? (
                    <div className="export-template-select-empty"><strong>正在读取模板</strong><span>请稍候...</span></div>
                  ) : null}
                  {!exportTemplatesLoading && filteredExportTemplates.length === 0 ? (
                    <div className="export-template-select-empty">
                      <strong>{exportTemplates.length ? '没有匹配模板' : '暂无可用模板'}</strong>
                      <span>{exportTemplates.length ? '请换个关键词搜索，或新建一个模板。' : '请先新建并保存模板，保存后再返回导出。'}</span>
                      <button type="button" className="secondary-action" onClick={createExportTemplate} disabled={isExporting}>新建模板</button>
                    </div>
                  ) : null}
                  {!exportTemplatesLoading && filteredExportTemplates.map((template) => {
                    const selected = selectedExportTemplate?.template_id === template.template_id;
                    return (
                      <button
                        type="button"
                        className={`export-template-select-row${selected ? ' is-active' : ''}`}
                        key={template.template_id}
                        onClick={() => setSelectedExportTemplateId(template.template_id)}
                      >
                        <strong>{template.template_name}</strong>
                      </button>
                    );
                  })}
                </div>
              </section>
              <section className="export-template-select-preview" aria-label="模板预览">
                {selectedExportTemplate ? (
                  <>
                    <div className="export-template-select-preview-head">
                      <span className="section-kicker">预览</span>
                      <strong>{selectedExportTemplate.template_name}</strong>
                    </div>
                    <TemplatePreview config={selectedExportTemplate.config} previewStyle={exportTemplatePreviewStyle} />
                  </>
                ) : (
                  <div className="export-template-select-preview-empty">
                    <strong>暂无模板预览</strong>
                    <span>选择模板后会在这里显示预览。</span>
                  </div>
                )}
              </section>
            </div>

            <div className="content-regenerate-actions export-template-select-actions">
              <button type="button" className="secondary-action" onClick={createExportTemplate} disabled={isExporting}>新建模板</button>
              <Dialog.Close className="secondary-action" type="button" disabled={isExporting}>取消</Dialog.Close>
              <button type="button" className="primary-action" onClick={() => { void confirmExportTemplate(); }} disabled={exportTemplatesLoading || !selectedExportTemplate || isExporting}>继续导出</button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root
        open={exportProgress.open}
        onOpenChange={(open) => {
          if (!open && !exportProgress.running) {
            setExportProgress(initialExportProgress);
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="content-regenerate-modal" />
          <Dialog.Content className="export-progress-card">
            <div className="content-regenerate-card-head">
              <span className="section-kicker">Word 导出</span>
              <Dialog.Title>{exportProgress.running ? '正在导出 Word' : exportProgress.error ? '导出失败' : '导出完成'}</Dialog.Title>
              <Dialog.Description>
                {wrappingEnabled
                  ? '正在将正文、表格和图片写入 Word 文档，并按选项附加封面、编制说明和附表。'
                  : '正在将正文、表格和图片写入 Word 文档。'}
              </Dialog.Description>
            </div>
            <div className="export-progress-body">
              <ProgressBar value={exportProgress.progress} label={`Word 导出进度 ${exportProgress.progress}%`} />
              <p>{exportProgress.message || '正在处理导出任务，请稍候。'}</p>
              {exportProgress.warnings.length > 0 && (
                <div className="export-warning-list">
                  <strong>需要核对</strong>
                  {exportProgress.warnings.slice(0, 4).map((warning) => <small key={warning}>{warning}</small>)}
                  {exportProgress.warnings.length > 4 && <small>还有 {exportProgress.warnings.length - 4} 条图片提示，请打开导出的 Word 核对。</small>}
                </div>
              )}
            </div>
            {!exportProgress.running && (
              <div className="content-regenerate-actions">
                {!exportProgress.error && exportProgress.filePath ? <button className="primary-action" type="button" onClick={() => { void handleOpenExportedFile(); }}>打开文件</button> : null}
                <Dialog.Close className={exportProgress.filePath && !exportProgress.error ? 'secondary-action' : 'primary-action'} type="button">知道了</Dialog.Close>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

export default PresalePlanHome;
