import type { PresaleProjectInfo } from '../types';
import { DEFAULT_PRESALE_PROJECT_INFO } from '../types';

interface RequirementsPageProps {
  projectInfo: PresaleProjectInfo;
  onProjectInfoChange: (projectInfo: PresaleProjectInfo) => void;
}

function RequirementsPage({ projectInfo, onProjectInfoChange }: RequirementsPageProps) {
  const draft = { ...DEFAULT_PRESALE_PROJECT_INFO, ...projectInfo };

  const updateField = <K extends keyof PresaleProjectInfo>(key: K, value: PresaleProjectInfo[K]) => {
    onProjectInfoChange({ ...draft, [key]: value });
  };

  return (
    <div className="plan-step-body feasibility-materials-page">
      <section className="panel feasibility-project-form">
        <div>
          <span className="section-kicker">STEP 01</span>
          <h3>项目需求</h3>
          <p>填写客户与项目背景、客户痛点与诉求。无需招标文件即可开始编写售前方案；下一步可按需补充资料文件（非必填）。</p>
        </div>
        <div className="feasibility-form-grid">
          <label>
            <span>项目名称 *</span>
            <input value={draft.projectName} onChange={(event) => updateField('projectName', event.target.value)} placeholder="例如：某某园区数字化平台建设项目" />
          </label>
          <label>
            <span>客户名称</span>
            <input value={draft.clientName} onChange={(event) => updateField('clientName', event.target.value)} placeholder="目标客户或业主单位" />
          </label>
          <label>
            <span>所属行业</span>
            <input value={draft.industry} onChange={(event) => updateField('industry', event.target.value)} placeholder="如：政务、制造、金融、教育" />
          </label>
          <label>
            <span>预算 / 工期</span>
            <input value={draft.budget} onChange={(event) => updateField('budget', event.target.value)} placeholder="预算区间或交付周期，未知可留空" />
          </label>
          <label className="is-wide">
            <span>项目背景</span>
            <textarea value={draft.projectBackground} onChange={(event) => updateField('projectBackground', event.target.value)} rows={5} placeholder="客户当前业务现状、触发项目的契机、初步范围等" />
          </label>
          <label className="is-wide">
            <span>客户需求与痛点 *</span>
            <textarea value={draft.customerNeeds} onChange={(event) => updateField('customerNeeds', event.target.value)} rows={5} placeholder="客户最关心的诉求、痛点和希望解决的问题" />
          </label>
        </div>
      </section>
    </div>
  );
}

export default RequirementsPage;
