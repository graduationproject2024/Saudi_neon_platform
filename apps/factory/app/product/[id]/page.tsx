import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "../../../../../packages/web/action-form";
import { dateLabel, gateway, GatewayError, languageFor, localizedError, translator, uuidPattern } from "../../../../../packages/web/server";
import type { FactoryWorkspace, Language, Localize, Message, ProductDetail, Stage } from "../../../../../packages/web/types";
import { Failure, PageHeading, Workspace } from "../../../../../packages/web/workspace";
import { changeProductAction, localeAction, signOutAction } from "../../actions";

const platform = "factory";
const labels: Record<string, Message> = {
  "project.created": ["Project created", "أُنشئ المشروع"],
  "workflow.start": ["Stage started", "بدأت المرحلة"],
  "workflow.complete": ["Stage completed", "اكتملت المرحلة"],
  "rfq.recorded": ["RFQ recorded", "سُجّل طلب التسعير"],
  "design.submitted": ["Design revision submitted", "أُرسل إصدار التصميم للمراجعة"],
  "design.reviewed": ["Design revision reviewed", "رُوجع إصدار التصميم"],
  start: ["Stage started", "بدأت المرحلة"],
  complete: ["Stage completed", "اكتملت المرحلة"],
  record_rfq: ["RFQ recorded", "سُجّل طلب التسعير"],
  submit_design: ["Design revision submitted", "أُرسل إصدار التصميم للمراجعة"],
  review_design: ["Design revision reviewed", "رُوجع إصدار التصميم"],
};

function Evidence({ product, language, t }: { product: ProductDetail; language: Language; t: Localize }) {
  const action = changeProductAction.bind(null, product.id);
  const rfq = product.rfq;
  const design = product.design;
  const allowed = new Set(product.allowedActions);
  const nf = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  return (
    <>
      {(product.stage === 1 || rfq) && (
        <section className="panel">
          <header className="panel-header"><h2>{t(["RFQ intake", "استلام طلب التسعير"])}</h2></header>
          <div className="panel-body">
            {rfq && <dl className="info-list">
              <div><dt>{t(["Reference", "المرجع"])}</dt><dd><bdi className="identifier">{rfq.reference}</bdi></dd></div>
              <div><dt>{t(["Scope", "النطاق"])}</dt><dd>{rfq.description}</dd></div>
            </dl>}
            {allowed.has("record_rfq") && (
              <ActionForm language={language} action={action} submit={t(["Save RFQ", "احفظ طلب التسعير"])} variant="secondary">
                <input type="hidden" name="command" value="record_rfq" />
                <label>{t(["Intake reference", "مرجع الاستلام"])}<input name="reference" required maxLength={120} defaultValue={rfq?.reference} /></label>
                <label>{t(["Scope and requirements", "النطاق والمتطلبات"])}<textarea name="description" rows={3} required maxLength={2000} defaultValue={rfq?.description} /></label>
              </ActionForm>
            )}
            {!rfq && !allowed.has("record_rfq") && <p className="subtle">{t(["No RFQ details have been recorded.", "لم تُسجل تفاصيل طلب التسعير بعد."])}</p>}
          </div>
        </section>
      )}
      {(product.stage === 2 || design) && (
        <section className="panel">
          <header className="panel-header">
            <h2>{t(["Drawing revision", "إصدار الرسم"])}</h2>
            {design && <span className={`stage-flag ${design.reviewed ? "" : "progress"}`}>
              {design.reviewed ? t(["Reviewed", "تمت المراجعة"]) : t(["Needs review", "بانتظار المراجعة"])}
            </span>}
          </header>
          <div className="panel-body">
            {design && (
              <dl className="info-list">
                <div><dt>{t(["Reference", "المرجع"])}</dt><dd><bdi className="identifier">{design.reference}</bdi></dd></div>
                <div><dt>{t(["Revision", "الإصدار"])}</dt><dd>{design.revision}</dd></div>
                <div><dt>{t(["Width × height (mm)", "العرض × الارتفاع (مم)"])}</dt><dd><bdi>{nf.format(design.widthMm)} × {nf.format(design.heightMm)}</bdi></dd></div>
              </dl>
            )}
            {!design && <p className="subtle">{t(["Enter a drawing reference and both dimensions to create a revision for review.", "أدخل مرجع الرسم والأبعاد لإرسال إصدار للمراجعة."])}</p>}
            {allowed.has("submit_design") && (
              <ActionForm language={language} action={action} submit={t(["Submit revision", "أرسل الإصدار"])}>
                <input type="hidden" name="command" value="submit_design" />
                <input type="hidden" name="key" value={randomUUID()} />
                <label>{t(["Drawing reference", "مرجع الرسم"])}<input name="reference" required maxLength={120} /></label>
                <div className="form-grid two">
                  <label>{t(["Width (mm)", "العرض (مم)"])}<input name="widthMm" type="number" min=".01" max="9999999.99" step=".01" required dir="ltr" /></label>
                  <label>{t(["Height (mm)", "الارتفاع (مم)"])}<input name="heightMm" type="number" min=".01" max="9999999.99" step=".01" required dir="ltr" /></label>
                </div>
              </ActionForm>
            )}
            {design && allowed.has("review_design") && !design.reviewed && (
              <ActionForm language={language} action={action} submit={t(["Approve this revision", "اعتمد هذا الإصدار"])} variant="secondary">
                <input type="hidden" name="command" value="review_design" />
                <input type="hidden" name="revision" value={design.revision} />
                <p className="subtle">{t(["Review requires an authorized employee other than its author.", "تتطلب المراجعة موظفاً مخوّلاً آخر غير من أرسل الإصدار."])}</p>
              </ActionForm>
            )}
          </div>
        </section>
      )}
    </>
  );
}

function Workflow({ product, stages, language, t }: { product: ProductDetail; stages: Stage[]; language: Language; t: Localize }) {
  return (
    <section className="panel">
      <header className="panel-header"><h2>{t(["Product workflow", "سير عمل المنتج"])}</h2></header>
      <ol className="choices">
        {stages.map(stage => {
          const current = stage.number === product.stage;
          const completed = stage.number < product.stage;
          return (
            <li key={stage.number} className={current ? "current-stage" : undefined} aria-current={current ? "step" : undefined}>
              <span className="stage-number">{stage.number}</span>
              <span>{language === "ar" ? stage.nameAr : stage.name}</span>
              {completed && <span className="stage-flag">{t(["Complete", "مكتملة"])}</span>}
              {!completed && stage.number > 2 && <span className="stage-flag locked">{t(["Locked", "مقفلة"])}</span>}
              {current && stage.number <= 2 && <span className="stage-flag progress">{t(["Current", "الحالية"])}</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const language = await languageFor(platform);
  const t = translator(language);
  if (!uuidPattern.test(id)) {
    return <Failure language={language} message={t(["The product identifier is invalid.", "معرّف المنتج غير صالح."])} />;
  }
  let workspace: FactoryWorkspace;
  let product: ProductDetail;
  try {
    [workspace, product] = await Promise.all([
      gateway<FactoryWorkspace>(platform, "/factory"),
      gateway<ProductDetail>(platform, `/factory/product/${id}`),
    ]);
  } catch (error) {
    if (error instanceof GatewayError && error.status === 401) redirect("/");
    return <Failure language={language} message={localizedError(error, language)} />;
  }
  const stage = workspace.stages.find(entry => entry.number === product.stage);
  const stageName = (language === "ar" ? stage?.nameAr : stage?.name) ?? t(["Current stage", "المرحلة الحالية"]);
  const transitionAction = changeProductAction.bind(null, product.id);
  const command = product.allowedActions.find(item => item === "start" || item === "complete");
  const locked = product.stage > 2;
  return (
    <Workspace platform={platform} language={language} username={workspace.name} changeLocale={localeAction} signOut={signOutAction} location={t(["Product", "المنتج"])} returnTo={`/product/${id}`} canCreate={workspace.canCreate}>
      <div>
        <Link href="/" className="code-link">{t(["Back to projects", "العودة إلى المشاريع"])}</Link>
        <PageHeading title={product.name} detail={product.code} />
      </div>
      <div className="columns">
        <div className="stack">
          <section className="panel">
            <header className="panel-header">
              <h2>{stageName}</h2>
              <span className={`stage-flag ${locked ? "locked" : product.state === "in_progress" ? "progress" : ""}`}>
                {locked ? t(["Locked", "مقفلة"]) : product.state === "in_progress" ? t(["In progress", "قيد التنفيذ"]) : t(["Ready", "جاهزة"])}
              </span>
            </header>
            <div className="panel-body">
              {locked && <p className="message message-warning">{t(["Quotation and later stages remain locked until their release rules are available.", "مرحلة عرض السعر والمراحل اللاحقة مقفلة إلى حين إتاحة قواعدها."])}</p>}
              {command && !locked && (
                <ActionForm key={`${product.version}-${command}`} language={language} action={transitionAction} className="inline-action"
                  submit={command === "start" ? t(["Start stage", "ابدأ المرحلة"]) : t(["Complete stage", "أكمل المرحلة"])}>
                  <input type="hidden" name="command" value={command} />
                  <input type="hidden" name="version" value={product.version} />
                  <input type="hidden" name="key" value={randomUUID()} />
                </ActionForm>
              )}
              {!locked && !command && <p className="subtle">{t(["No stage action is available to your account.", "لا تتوفر إجراءات لهذه المرحلة لحسابك."])}</p>}
            </div>
          </section>
          <Evidence product={product} language={language} t={t} />
          <section className="panel">
            <header className="panel-header"><h2>{t(["Workflow history", "سجل سير العمل"])}</h2></header>
            {product.history.length ? (
              <ul className="history">{product.history.map((item, index) =>
                <li key={`${item.at}-${index}`}><span>{labels[item.label] ? t(labels[item.label]) : item.label}</span><time dateTime={item.at}>{dateLabel(item.at, language)}</time></li>
              )}</ul>
            ) : <p className="empty">{t(["No recorded activity.", "لا توجد أحداث مسجلة."])}</p>}
          </section>
        </div>
        <Workflow product={product} stages={workspace.stages} language={language} t={t} />
      </div>
    </Workspace>
  );
}
