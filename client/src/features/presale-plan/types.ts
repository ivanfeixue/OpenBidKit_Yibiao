import type { OutlineData, OutlineItem } from '../../shared/types';

export type PresalePlanStep = 'requirements' | 'sources' | 'analysis' | 'outline' | 'content';
export type PresaleOutlineTemplate = 'general' | 'solution' | 'government';
export type PresaleTaskType =
  | 'presale-plan-analysis'
  | 'presale-plan-outline'
  | 'presale-plan-content'
  | 'presale-plan-human-writing';
export type PresaleTaskStatus = 'running' | 'pausing' | 'paused' | 'success' | 'error';
export type PresaleSaveOutlineReason = 'sort' | 'edit' | 'delete' | 'add-root' | 'add-child' | 'replace';

export interface PresaleProjectInfo {
  projectName: string;
  clientName: string;
  industry: string;
  projectBackground: string;
  customerNeeds: string;
  budget: string;
}

export interface PresaleSourceFile {
  id: string;
  fileName: string;
  markdownPath: string;
  markdownChars: number;
  contentHash: string;
  parserLabel: string | null;
  importedAt: string;
}

export interface PresaleBackgroundTaskState {
  task_id: string;
  type: PresaleTaskType;
  status: PresaleTaskStatus;
  progress: number;
  logs: string[];
  started_at: string;
  updated_at: string;
  error?: string;
  stats?: unknown;
  pause_requested?: boolean;
}

export interface PresaleSaveOutlineRequest {
  outlineData: OutlineData;
  reason: PresaleSaveOutlineReason;
  idMap?: Record<string, string>;
  affectedNodeIds?: string[];
}

export interface PresaleExportOptions {
  includeCover: boolean;
  includePreparationNotes: boolean;
  includeAppendixTables: boolean;
  preparationUnit: string;
  securityLevel: string;
  documentCode: string;
}

export interface PresalePlanState {
  step: PresalePlanStep;
  projectInfo: PresaleProjectInfo;
  sourceFiles: PresaleSourceFile[];
  analysisMarkdown: string;
  outlineTemplate: PresaleOutlineTemplate;
  targetWords: number;
  referenceDocumentIds: string[];
  outlineData: OutlineData | null;
  analysisTask?: PresaleBackgroundTaskState;
  outlineTask?: PresaleBackgroundTaskState;
  contentTask?: PresaleBackgroundTaskState;
  humanWritingTask?: PresaleBackgroundTaskState;
}

export const PRESALE_STEPS: PresalePlanStep[] = ['requirements', 'sources', 'analysis', 'outline', 'content'];

export const PRESALE_STEP_LABELS: Record<PresalePlanStep, string> = {
  requirements: '项目需求',
  sources: '资料文件',
  analysis: '需求分析',
  outline: '方案目录',
  content: '正文生成',
};

export const PRESALE_OUTLINE_TEMPLATE_LABELS: Record<PresaleOutlineTemplate, string> = {
  general: '通用售前方案模板',
  solution: '解决方案型售前模板',
  government: '政府/国企售前模板',
};

export const DEFAULT_PRESALE_PROJECT_INFO: PresaleProjectInfo = {
  projectName: '',
  clientName: '',
  industry: '',
  projectBackground: '',
  customerNeeds: '',
  budget: '',
};

export const DEFAULT_PRESALE_EXPORT_OPTIONS: PresaleExportOptions = {
  includeCover: true,
  includePreparationNotes: true,
  includeAppendixTables: true,
  preparationUnit: '售前解决方案中心',
  securityLevel: '内部资料 / 普通',
  documentCode: '',
};

export function collectPresaleLeaves(items: OutlineItem[] = [], leaves: OutlineItem[] = []): OutlineItem[] {
  items.forEach((item) => {
    if (item.children?.length) {
      collectPresaleLeaves(item.children, leaves);
      return;
    }
    leaves.push(item);
  });
  return leaves;
}
