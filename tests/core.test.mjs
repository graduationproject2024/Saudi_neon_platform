import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { fixture, openLocalPostgres, withIdentity } from '../services/local-postgres.mjs';

let store;
const sales = { id: fixture.sales };
const designer = { id: fixture.designer };
const reviewer = { id: fixture.reviewer };
const administrator = { id: fixture.security, aal: 'aal2' };

before(async () => { store = await openLocalPostgres(); });
after(async () => { await store?.db.close(); });

const rpc = (identity, name, body) => store.rpc(identity, name, body);
const product = (identity, id = fixture.product) => rpc(identity, 'sfms_product', { p_id: id });
const simulate = (body) => rpc(administrator, 'sfms_simulate', body);
const transition = (identity, command, version, key = randomUUID(), id = fixture.product) =>
  rpc(identity, 'sfms_transition', { p_id: id, p_command: command, p_version: version, p_key: key });
const evidence = (identity, command, args = {}, id = fixture.product) =>
  rpc(identity, 'sfms_evidence', { p_id: id, p_command: command, ...args });

test('official stages remain ordered and security administration cannot access factory operations', async () => {
  const factory = await rpc(sales, 'sfms_factory');
  assert.deepEqual(factory.stages.map(({ name }) => name), [
    'RFQ', 'Design', 'Quotation', 'Sample Request', 'Approval to Start', 'Shop Drawing',
    'Approved Shop Drawing & BOM', 'Work Order', 'Material Request', 'Material Status',
    'Manufacturing & Fabrication', 'Art Section', 'Painting', 'Assembly', 'QA & QC',
    'Packaging', 'Installation & Delivery', 'Invoice',
  ]);
  assert.equal(factory.projects.length, 3);
  await assert.rejects(rpc(sales, 'sfms_access'), /admin_required/);
  await assert.rejects(rpc({ id: fixture.security, aal: 'aal1' }, 'sfms_access'), /admin_required/);
  await assert.rejects(rpc(administrator, 'sfms_factory'), /factory_required/);
  const access = await rpc(administrator, 'sfms_access');
  assert.ok(access.projects.every((project) => project.code === project.name));
  assert.deepEqual(await simulate({
    p_user: fixture.security, p_project: fixture.project, p_action: 'view', p_category: 'finance',
  }), { allowed: false, reason: 'membership' });
});

test('project IDs are unique across competing creates and direct SQL reads obey project RLS', async () => {
  const args = { p_name: 'Synthetic Rapid Sign', p_subproject: 'West Branch', p_product: 'Fascia' };
  const records = await Promise.all(Array.from({ length: 6 },
    () => rpc(sales, 'sfms_create_project', { ...args, p_key: randomUUID() })));
  assert.equal(new Set(records.map(({ code }) => code)).size, records.length);
  for (const record of records) {
    assert.equal((await product(sales, record.productId)).code, record.code + '-001-P001');
    await assert.rejects(product(designer, record.productId), /product_unavailable/);
  }
  const { rows } = await withIdentity(store.db, designer, (tx) => tx.query('select id,name from sfms.projects'));
  assert.equal(rows.length, 2);
  await assert.rejects(withIdentity(store.db, sales, (tx) => tx.exec('delete from sfms.projects')), /permission denied/);
  await assert.rejects(withIdentity(store.db, sales, (tx) => tx.exec('select id from sfms.audit')), /permission denied/);
  await assert.rejects(store.db.transaction(async (tx) => {
    await tx.exec('set local role anon');
    await tx.exec('select public.sfms_factory()');
  }), /permission denied/);
  const replay = { ...args, p_key: randomUUID() };
  const duplicate = await Promise.all([rpc(sales, 'sfms_create_project', replay), rpc(sales, 'sfms_create_project', replay)]);
  assert.deepEqual(duplicate[0], duplicate[1]);
  await assert.rejects(rpc(sales, 'sfms_create_project', { ...replay, p_name: 'Changed' }), /idempotency_conflict/);
});

test('membership, explicit deny, expiry and ancestry use the same decision as live reads', async () => {
  const target = {
    p_user: fixture.designer, p_project: fixture.project, p_product: fixture.product,
    p_stage: 1, p_action: 'view', p_category: 'project',
  };
  const replaceDeny = async (interval) => {
    await store.db.query(`delete from sfms.rules where employee_id = $1 and effect = 'deny'`, [fixture.designer]);
    await store.db.query(`
      insert into sfms.rules(employee_id,effect,product_id,stage,action,category,expires_at)
      values($1,'deny',$2,1,'view','project',now()+$3::interval)`, [fixture.designer, fixture.product, interval]);
  };
  assert.equal((await simulate(target)).reason, 'allow');
  await store.db.query(`insert into sfms.rules(employee_id,effect,product_id,stage,action,category)
    values($1,'allow',$2,1,'start','project')`, [fixture.designer, fixture.product]);
  assert.equal((await simulate({ ...target, p_action: 'start' })).reason, 'allow');
  await replaceDeny('1 hour');
  assert.equal((await simulate(target)).reason, 'deny');
  assert.equal((await simulate({ ...target, p_action: 'start' })).reason, 'deny');
  await assert.rejects(transition(designer,'start',0), /product_unavailable/);
  await assert.rejects(product(designer), /product_unavailable/);
  assert.ok(await product(designer, fixture.secondProduct));
  await replaceDeny('-1 hour');
  assert.equal((await simulate(target)).reason, 'allow');
  assert.ok(await product(designer));
  assert.equal((await simulate({ ...target, p_project: randomUUID() })).reason, 'scope');
  assert.equal((await simulate({ ...target, p_category: 'finance' })).reason, 'default_deny');
});

test('authorized membership revocation takes effect on the next read and is audited once', async () => {
  const args = { p_user: fixture.reviewer, p_project: fixture.project, p_grant: false };
  await assert.rejects(rpc(sales, 'sfms_membership', args), /admin_required/);
  await store.db.query(`insert into sfms.rules(employee_id,effect,project_id,action,category)
    values($1,'deny',$2,'manage','security')`, [fixture.security, fixture.project]);
  await assert.rejects(rpc(administrator, 'sfms_membership', args), /permission_required/);
  assert.ok(await product(reviewer));
  await store.db.query(`delete from sfms.rules where employee_id=$1 and category='security'`, [fixture.security]);
  await rpc(administrator, 'sfms_membership', args);
  await rpc(administrator, 'sfms_membership', args);
  await assert.rejects(product(reviewer), /product_unavailable/);
  await rpc(administrator, 'sfms_membership', { ...args, p_grant: true });
  assert.ok(await product(reviewer));
  const audit = (await rpc(administrator, 'sfms_access')).audit;
  assert.equal(audit.filter(({ type }) => type === 'security.membership_revoked').length, 1);
});

test('RFQ and exact independently reviewed design advance a single product atomically', async () => {
  const key = randomUUID();
  const started = await transition(sales, 'start', 0, key);
  assert.deepEqual(await transition(sales, 'start', 0, key), started);
  await assert.rejects(transition(sales, 'complete', 1, key), /idempotency_conflict/);
  await assert.rejects(transition(sales, 'complete', 1), /rfq_required/);
  await evidence(sales, 'record_rfq', { p_reference: 'RFQ/SYNTH/1', p_description: 'Exterior letters' });
  await assert.rejects(evidence(sales, 'record_rfq', { p_reference: 'RFQ/SYNTH/1', p_description: 'Duplicate' }),
    /rfq_already_recorded/);
  await assert.rejects(transition(sales, 'complete', 1), /stale_version/);
  assert.equal((await transition(sales, 'complete', 2)).stage, 2);
  await assert.rejects(transition(sales, 'start', 3), /permission_required/);
  await transition(designer, 'start', 3);
  await assert.rejects(transition(designer, 'complete', 4), /design_review_required/);
  const draft = { p_reference: 'SYNTH-01', p_width: 920, p_height: 540, p_key: randomUUID() };
  await evidence(designer, 'submit_design', draft);
  await evidence(designer, 'submit_design', draft);
  await assert.rejects(evidence(designer, 'submit_design', { ...draft, p_width: 900 }), /idempotency_conflict/);
  await store.db.query(`insert into sfms.rules(employee_id,effect,stage,action,category)
    values ($1,'allow',2,'review_design','engineering')`, [fixture.designer]);
  await assert.rejects(evidence(designer, 'review_design', { p_revision: 1 }), /self_review/);
  assert.equal((await product(sales)).design, null);
  await evidence(reviewer, 'review_design', { p_revision: 1 });
  await assert.rejects(evidence(reviewer, 'review_design', { p_revision: 1 }), /design_already_reviewed/);
  await evidence(designer, 'submit_design', { p_reference: 'SYNTH-02', p_width: 960, p_height: 540, p_key: randomUUID() });
  await assert.rejects(evidence(reviewer, 'review_design', { p_revision: 1 }), /stale_design/);
  const current = await product(designer);
  await assert.rejects(transition(designer, 'complete', current.version), /design_review_required/);
  await evidence(reviewer, 'review_design', { p_revision: 2 });
  const revised = await product(designer);
  assert.equal(revised.design.revision, 2);
  assert.equal(revised.design.widthMm, 960);
  assert.equal((await transition(designer, 'complete', revised.version)).stage, 3);
  assert.equal((await product(sales, fixture.secondProduct)).stage, 1);
  assert.deepEqual((await product(designer)).allowedActions, []);
  await store.db.query(`insert into sfms.rules(employee_id,effect,stage,action,category)
    values ($1,'allow',3,'start','project')`, [fixture.designer]);
  await assert.rejects(transition(designer, 'start', revised.version + 1), /stage_locked/);
});

test('blocking issues, competing starts and failed outbox writes never leave partial workflow state', async () => {
  const id = fixture.secondProduct;
  await store.db.query(`insert into sfms.blocking_issues(product_id,description) values ($1,'Fixture hold')`, [id]);
  await assert.rejects(transition(sales, 'start', 0, randomUUID(), id), /blocking_issue/);
  await store.db.query('update sfms.blocking_issues set resolved_at = now() where product_id = $1', [id]);
  const startResults = await Promise.allSettled([
    transition(sales, 'start', 0, randomUUID(), id), transition(sales, 'start', 0, randomUUID(), id),
  ]);
  assert.equal(startResults.filter((entry) => entry.status === 'fulfilled').length, 1);
  assert.match(startResults.find((entry) => entry.status === 'rejected').reason.message, /stale_version/);
  const failedId = fixture.thirdProduct;
  await store.db.exec(`alter table sfms.outbox add check (product_id <> '${failedId}'::uuid)`);
  await assert.rejects(transition(sales, 'start', 0, randomUUID(), failedId), /check constraint/);
  const untouched = await product(sales, failedId);
  assert.equal(untouched.version, 0);
  assert.deepEqual(untouched.history, []);
  assert.equal((await store.db.query('select count(*)::integer as count from sfms.transitions where product_id=$1',
    [failedId])).rows[0].count, 0);
  assert.equal((await store.db.query('select count(*)::integer as count from sfms.outbox where product_id=$1',
    [id])).rows[0].count, 1);
});
