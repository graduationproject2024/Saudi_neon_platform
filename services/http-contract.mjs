export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export const invalid = () => new HttpError(422, 'invalid_input');
const hexUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const categories = ['project', 'engineering', 'finance', 'security', 'analytics'];
const actions = ['view', 'create', 'start', 'complete', 'record_rfq', 'submit_design', 'review_design', 'manage', 'view_admin'];
const evidenceCommands = ['record_rfq', 'submit_design', 'review_design'];

export function uuid(value) {
  if (typeof value !== 'string' || !hexUuid.test(value)) throw invalid();
  return value;
}

function valueText(value, limit) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || value.includes('\0')) throw invalid();
  return value.trim();
}

function integer(value, minimum, maximum) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw invalid();
  return value;
}

function dimension(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0.01 || value >= 10000000
    || Number(value.toFixed(2)) !== value) throw invalid();
  return value;
}

export function credentials(body) {
  const email = valueText(body.email, 254).toLowerCase();
  if (typeof body.password !== 'string' || !body.password || body.password.length > 256
    || !['factory', 'access'].includes(body.platform)) throw invalid();
  return { email, password: body.password, platform: body.platform };
}

export function projectInput(body) {
  return {
    p_name: valueText(body.name, 160),
    p_subproject: valueText(body.subproject, 160),
    p_product: valueText(body.product, 160),
    p_key: uuid(body.key),
  };
}

export function productCommand(id, body) {
  if (['start', 'complete'].includes(body.command)) {
    return ['sfms_transition', {
      p_id: id, p_command: body.command,
      p_version: integer(body.version, 0, 2147483646), p_key: uuid(body.key),
    }];
  }
  if (!evidenceCommands.includes(body.command)) throw invalid();
  const params = {
    p_id: id, p_command: body.command, p_reference: null, p_description: null,
    p_width: null, p_height: null, p_revision: null, p_key: null,
  };
  switch (body.command) {
    case 'record_rfq':
      params.p_reference = valueText(body.reference, 120);
      params.p_description = valueText(body.description, 2000);
      break;
    case 'submit_design':
      params.p_reference = valueText(body.reference, 120);
      params.p_width = dimension(body.widthMm);
      params.p_height = dimension(body.heightMm);
      params.p_key = uuid(body.key);
      break;
    case 'review_design':
      params.p_revision = integer(body.revision, 1, 2147483647);
      break;
  }
  return ['sfms_evidence', params];
}

export function membershipInput(body) {
  if (typeof body.grant !== 'boolean') throw invalid();
  return { p_user: uuid(body.userId), p_project: uuid(body.projectId), p_grant: body.grant };
}

export function simulationInput(body) {
  if (!actions.includes(body.action) || !categories.includes(body.category)) throw invalid();
  return {
    p_user: uuid(body.userId),
    p_project: body.projectId == null || body.projectId === '' ? null : uuid(body.projectId),
    p_product: body.productId == null || body.productId === '' ? null : uuid(body.productId),
    p_stage: body.stage == null || body.stage === '' ? null : integer(body.stage, 1, 18),
    p_action: body.action,
    p_category: body.category,
  };
}

const publicConflicts = new Set([
  'idempotency_conflict', 'stale_version', 'blocking_issue', 'invalid_state', 'rfq_required',
  'stage_locked', 'design_review_required', 'rfq_already_recorded', 'stale_design', 'design_already_reviewed',
]);
const publicForbidden = new Set(['admin_required', 'factory_required', 'permission_required', 'self_review']);

export function rpcError(error) {
  if (error instanceof HttpError) return error;
  if (error.code === '42501') {
    return new HttpError(403, publicForbidden.has(error.message) ? error.message : 'permission_required');
  }
  if (error.code === 'P0002') return new HttpError(404, 'product_unavailable');
  if (error.code === 'P0001' && publicConflicts.has(error.message)) return new HttpError(409, error.message);
  if (['23502', '23514', '22023', '22003', '22P02'].includes(error.code)) {
    return error.message === 'membership_invalid' ? new HttpError(422, 'membership_invalid') : invalid();
  }
  return new HttpError(500, 'unavailable');
}
