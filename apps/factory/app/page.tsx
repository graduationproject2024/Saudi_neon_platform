import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ActionForm } from "../../../packages/web/action-form";
import { gateway, isAccessError, languageFor, localizedError, translator } from "../../../packages/web/server";
import type { FactoryWorkspace, Localize, Project, Stage } from "../../../packages/web/types";
import { Failure, PageHeading, SignIn, Workspace } from "../../../packages/web/workspace";
import { createProjectAction, localeAction, signInAction, signOutAction } from "./actions";

const platform = "factory";

function ProjectTable({ projects, t }: { projects: Project[]; t: Localize }) {
  const subprojectLabel = t(["Subproject", "المشروع الفرعي"]);
  const productLabel = t(["Product", "المنتج"]);
  const identifierLabel = t(["Product ID", "معرّف المنتج"]);
  if (projects.length === 0) {
    return <p className="empty">{t(["No projects are assigned to your account.", "لا توجد مشاريع مسندة إلى حسابك."])}</p>;
  }
  return (
    <table className="record-table">
      <thead><tr><th scope="col">{productLabel}</th><th scope="col">{identifierLabel}</th><th scope="col">{subprojectLabel}</th></tr></thead>
      {projects.map(project => (
        <tbody key={project.id}>
          <tr className="group-heading">
            <th scope="rowgroup" colSpan={3}>
              <span className="project-identity"><bdi>{project.name}</bdi><bdi className="identifier" dir="ltr">{project.code}</bdi></span>
            </th>
          </tr>
          {project.subprojects.flatMap(subproject => subproject.products.map(product => (
            <tr key={product.id}>
              <td><span className="mobile-label">{productLabel}</span><Link className="table-link code-link" href={`/product/${product.id}`}>{product.name}</Link></td>
              <td><span className="mobile-label">{identifierLabel}</span><bdi className="identifier">{product.code}</bdi></td>
              <td><span className="mobile-label">{subprojectLabel}</span><bdi>{subproject.name}</bdi></td>
            </tr>
          )))}
        </tbody>
      ))}
    </table>
  );
}

function Stages({ stages, arabic, t }: { stages: Stage[]; arabic: boolean; t: Localize }) {
  return (
    <details id="stages" className="panel" open>
      <summary className="summary-row">{t(["Official workflow", "سير العمل الرسمي"])}</summary>
      <ol className="choices stage-list">
        {stages.map(stage => (
          <li key={stage.number}>
            <span className="stage-number">{stage.number}</span>
            <span>{arabic ? stage.nameAr : stage.name}</span>
            {stage.number > 2 && <span className="stage-flag locked">{t(["Locked", "مقفلة"])}</span>}
          </li>
        ))}
      </ol>
    </details>
  );
}

export default async function FactoryPage() {
  const language = await languageFor(platform);
  const t = translator(language);
  let data: FactoryWorkspace;
  try {
    data = await gateway(platform, "/factory");
  } catch (error) {
    if (isAccessError(error)) {
      return <SignIn platform={platform} language={language} changeLocale={localeAction} action={signInAction} />;
    }
    return <Failure language={language} message={localizedError(error, language)} />;
  }

  const subprojects = data.projects.flatMap(project => project.subprojects);
  const productCount = subprojects.reduce((count, project) => count + project.products.length, 0);
  const metrics = [
    [t(["Projects", "المشاريع"]), data.projects.length],
    [t(["Subprojects", "المشاريع الفرعية"]), subprojects.length],
    [t(["Products", "المنتجات"]), productCount],
  ] as const;
  const number = new Intl.NumberFormat(language === "ar" ? "ar-SA" : "en-GB");
  return (
    <Workspace platform={platform} language={language} username={data.name} changeLocale={localeAction} signOut={signOutAction} location={t(["Projects", "المشاريع"])} canCreate={data.canCreate}>
      <PageHeading
        title={t(["Factory projects", "مشاريع المصنع"])}
        detail={t(["Find assigned projects and advance each product through its workflow.", "استعرض المشاريع المسندة وتابع سير العمل لكل منتج."])}
        action={data.canCreate && <Link className="button button-primary" href="#create">{t(["New project", "مشروع جديد"])}</Link>}
      />
      <section className="panel metric-strip" aria-label={t(["Projects visible to you", "المشاريع المتاحة لك"])}>
        {metrics.map(([label, value]) => <div className="metric" key={label}><span>{label}</span><strong>{number.format(value)}</strong></div>)}
      </section>
      <section className="panel">
        <div className="panel-header"><h2>{t(["Project register", "سجل المشاريع"])}</h2></div>
        <ProjectTable projects={data.projects} t={t} />
      </section>
      {data.canCreate && <section className="panel" id="create">
        <div className="panel-header"><h2>{t(["New project", "مشروع جديد"])}</h2></div>
        <div className="panel-body">
          <ActionForm language={language} action={createProjectAction} submit={t(["Create project", "أنشئ المشروع"])}>
            <input type="hidden" name="key" value={randomUUID()} />
            <div className="form-grid">
              <label>{t(["Project name", "اسم المشروع"])}<input name="name" required maxLength={160} /></label>
              <label>{t(["First subproject", "المشروع الفرعي الأول"])}<input name="subproject" required maxLength={160} /></label>
              <label>{t(["First product", "المنتج الأول"])}<input name="product" required maxLength={160} /></label>
            </div>
          </ActionForm>
        </div>
      </section>}
      <Stages stages={data.stages} arabic={language === "ar"} t={t} />
    </Workspace>
  );
}
