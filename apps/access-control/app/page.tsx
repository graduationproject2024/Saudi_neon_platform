import { createHash } from "node:crypto";
import { ActionForm } from "../../../packages/web/action-form";
import { dateLabel, gateway, isAccessError, languageFor, localizedError, translator } from "../../../packages/web/server";
import type { AccessWorkspace, Language, Localize, Message } from "../../../packages/web/types";
import { Failure, PageHeading, SignIn, Workspace } from "../../../packages/web/workspace";
import { localeAction, membershipAction, signInAction, signOutAction, simulateAction } from "./actions";

const platform = "access";
const actionLabels: Record<string, Message> = {
  view: ["View", "عرض"],
  create: ["Create", "إنشاء"],
  start: ["Start stage", "بدء المرحلة"],
  complete: ["Complete stage", "إكمال المرحلة"],
  record_rfq: ["Record RFQ", "تسجيل طلب التسعير"],
  submit_design: ["Submit design revision", "إرسال إصدار التصميم"],
  review_design: ["Review design revision", "مراجعة إصدار التصميم"],
  manage: ["Manage", "إدارة"],
  view_admin: ["Open Access Control Center", "دخول مركز الصلاحيات"],
};
const categoryLabels: Record<string, Message> = {
  project: ["Project", "المشروع"],
  engineering: ["Engineering", "الهندسة"],
  finance: ["Finance", "المالية"],
  security: ["Security", "الأمن"],
  analytics: ["Analytics", "التحليلات"],
};
const auditLabels: Record<string, Message> = {
  "security.membership_granted": ["Project membership granted", "مُنحت عضوية المشروع"],
  "security.membership_revoked": ["Project membership revoked", "أُلغيت عضوية المشروع"],
  "security.permission_simulated": ["Permission evaluated", "تم التحقق من صلاحية"],
  membership_granted: ["Project membership granted", "مُنحت عضوية المشروع"],
  membership_revoked: ["Project membership revoked", "أُلغيت عضوية المشروع"],
  "membership.granted": ["Project membership granted", "مُنحت عضوية المشروع"],
  "membership.revoked": ["Project membership revoked", "أُلغيت عضوية المشروع"],
  project_created: ["Project created", "أُنشئ المشروع"],
  signed_in: ["Account signed in", "سجّل الحساب الدخول"],
};

function EmployeeOptions({ people, t }: { people: AccessWorkspace["people"]; t: Localize }) {
  return <>
    <option value="">{t(["Select employee", "اختر موظفاً"])}</option>
    {people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
  </>;
}

function ProjectOptions({ projects, t, optional }: { projects: AccessWorkspace["projects"]; t: Localize; optional?: boolean }) {
  return <>
    <option value="">{optional ? t(["No project scope", "بلا نطاق مشروع"]) : t(["Select project", "اختر مشروعاً"])}</option>
    {projects.map(project => <option key={project.id} value={project.id}>
      {project.name === project.code ? project.code : `${project.name} (${project.code})`}
    </option>)}
  </>;
}

function Simulator({ data, language, t }: { data: AccessWorkspace; language: Language; t: Localize }) {
  const products = data.projects.flatMap(project => project.subprojects?.flatMap(subproject => subproject.products) ?? []);
  return (
    <section className="panel">
      <header className="panel-header">
        <div>
          <h2>{t(["Permission simulator", "اختبار الصلاحيات"])}</h2>
          <p className="subtle">{t(["Check an employee’s effective access for a specific action and scope.", "تحقق من صلاحية موظف لتنفيذ إجراء ضمن نطاق محدد."])}</p>
        </div>
      </header>
      <div className="panel-body">
        {data.people.length ? (
          <ActionForm action={simulateAction} language={language} submit={t(["Check permission", "تحقق من الصلاحية"])}>
            <div className="form-grid two">
              <label>{t(["Employee", "الموظف"])}<select name="userId" defaultValue="" required><EmployeeOptions people={data.people} t={t} /></select></label>
              <label>{t(["Project scope", "نطاق المشروع"])}<select name="projectId" defaultValue=""><ProjectOptions projects={data.projects} t={t} optional /></select></label>
              {products.length > 0 && <label>{t(["Product scope", "نطاق المنتج"])}<select name="productId" defaultValue="">
                <option value="">{t(["No product scope", "بلا نطاق منتج"])}</option>
                {products.map(product => <option value={product.id} key={product.id}>{product.name} ({product.code})</option>)}
              </select></label>}
              <label>{t(["Action", "الإجراء"])}<select name="action" defaultValue="view">
                {Object.entries(actionLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
              </select></label>
              <label>{t(["Data category", "فئة البيانات"])}<select name="category" defaultValue="project">
                {Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}
              </select></label>
              <label>{t(["Workflow stage (optional)", "مرحلة العمل (اختياري)"])}
                <select name="stage" defaultValue="">
                  <option value="">{t(["No stage scope", "بلا نطاق مرحلة"])}</option>
                  {Array.from({ length: 18 }, (_, index) => index + 1).map(stage => <option key={stage} value={stage}>{stage}</option>)}
                </select>
              </label>
            </div>
          </ActionForm>
        ) : <p className="subtle">{t(["There are no employee accounts to check.", "لا توجد حسابات موظفين للتحقق منها."])}</p>}
      </div>
    </section>
  );
}

function Memberships({ data, language, t }: { data: AccessWorkspace; language: Language; t: Localize }) {
  const people = new Map(data.people.map(person => [person.id, person.name]));
  const projects = new Map(data.projects.map(project => [project.id, project.name]));
  return (
    <section id="memberships" className="panel">
      <header className="panel-header">
        <div>
          <h2>{t(["Project membership", "عضوية المشروع"])}</h2>
          <p className="subtle">{t(["Assign or remove project membership. Action permissions are evaluated separately.", "أضف عضوية مشروع أو ألغِها. تُقيّم صلاحيات الإجراءات بصورة مستقلة."])}</p>
        </div>
      </header>
      <div className="panel-body">
        {data.people.length > 0 && data.projects.length > 0 ? (
          <ActionForm action={membershipAction} language={language} submit={t(["Update membership", "حدّث العضوية"])}>
            <label>{t(["Employee", "الموظف"])}<select name="userId" required defaultValue=""><EmployeeOptions people={data.people} t={t} /></select></label>
            <label>{t(["Project", "المشروع"])}<select name="projectId" required defaultValue=""><ProjectOptions projects={data.projects} t={t} /></select></label>
            <label>{t(["Membership change", "تغيير العضوية"])}<select name="operation" defaultValue="" required>
              <option value="">{t(["Select change", "اختر التغيير"])}</option>
              <option value="grant">{t(["Grant membership", "منح العضوية"])}</option>
              <option value="revoke">{t(["Revoke membership", "إلغاء العضوية"])}</option>
            </select></label>
          </ActionForm>
        ) : <p className="subtle">{t(["Employee accounts and projects are required to manage membership.", "تتطلب إدارة العضوية وجود حسابات موظفين ومشاريع."])}</p>}
        {data.memberships?.length > 0 && (
          <details>
            <summary className="membership-summary">{t(["Current memberships", "العضويات الحالية"])}</summary>
            <ul className="history">
              {data.memberships.map(membership => (
                <li key={`${membership.userId}/${membership.projectId}`}>
                  <bdi>{people.get(membership.userId) ?? membership.userId}</bdi>
                  <bdi>{projects.get(membership.projectId) ?? membership.projectId}</bdi>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}

function Audit({ data, language, t }: { data: AccessWorkspace; language: Language; t: Localize }) {
  const eventLabel = t(["Event", "الحدث"]);
  const entityLabel = t(["Record", "السجل"]);
  const timeLabel = t(["Time (Riyadh)", "الوقت (الرياض)"]);
  return (
    <section id="audit" className="panel">
      <header className="panel-header"><h2>{t(["Recent security activity", "النشاط الأمني الأخير"])}</h2></header>
      {data.audit.length ? (
        <table className="record-table">
          <thead><tr><th scope="col">{eventLabel}</th><th scope="col">{entityLabel}</th><th scope="col">{timeLabel}</th></tr></thead>
          <tbody>{data.audit.map((event, index) => (
            <tr key={`${event.at}-${index}`}>
              <td><span className="mobile-label">{eventLabel}</span>{auditLabels[event.type] ? t(auditLabels[event.type]) : event.type}</td>
              <td><span className="mobile-label">{entityLabel}</span><bdi className="identifier">{event.entity ?? "—"}</bdi></td>
              <td><span className="mobile-label">{timeLabel}</span><time dateTime={event.at}>{dateLabel(event.at, language)}</time></td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p className="empty">{t(["No security events have been recorded.", "لم تُسجل أحداث أمنية حتى الآن."])}</p>}
    </section>
  );
}

export default async function AccessPage() {
  const language = await languageFor(platform);
  const t = translator(language);
  let data: AccessWorkspace;
  try {
    data = await gateway(platform, "/access");
  } catch (error) {
    if (isAccessError(error)) {
      return <SignIn platform={platform} language={language} changeLocale={localeAction} action={signInAction} />;
    }
    return <Failure language={language} message={localizedError(error, language)} />;
  }
  const membershipSnapshot = data.memberships.map(({ userId, projectId }) => `${userId}/${projectId}`).sort();
  const simulatorKey = createHash("sha256").update(membershipSnapshot.join("\n")).digest("base64url");
  return (
    <Workspace platform={platform} language={language} username={data.name} changeLocale={localeAction} signOut={signOutAction} location={t(["Permissions", "الصلاحيات"])}>
      <PageHeading title={t(["Access control", "التحكم بالصلاحيات"])} detail={t(["Verify effective permissions, manage project membership, and review security events.", "تحقق من الصلاحيات الفعلية وأدر عضوية المشاريع وراجع الأحداث الأمنية."])} />
      <div className="columns">
        <Simulator key={simulatorKey} data={data} language={language} t={t} />
        <Memberships data={data} language={language} t={t} />
      </div>
      <Audit data={data} language={language} t={t} />
    </Workspace>
  );
}
