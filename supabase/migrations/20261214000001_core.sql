create schema sfms;
revoke all on schema sfms from public;

create table sfms.people (
  id uuid primary key references auth.users(id),
  name text not null check (length(btrim(name)) between 1 and 120),
  active boolean not null default true
);

create table sfms.roles (code text primary key);
insert into sfms.roles values ('sales'), ('designer'), ('reviewer'), ('security_admin');
create table sfms.employee_roles (
  employee_id uuid references sfms.people,
  role text references sfms.roles,
  primary key (employee_id, role)
);

create table sfms.workflow_definitions (version integer primary key, created_at timestamptz not null default now());
insert into sfms.workflow_definitions(version) values (1);
create table sfms.stage_definitions (
  version integer references sfms.workflow_definitions,
  number integer check (number between 1 and 18),
  name text not null,
  name_ar text not null,
  primary key (version, number)
);
insert into sfms.stage_definitions values
  (1,1,'RFQ','طلب عرض سعر'), (1,2,'Design','التصميم'), (1,3,'Quotation','عرض السعر'),
  (1,4,'Sample Request','طلب عينة'), (1,5,'Approval to Start','اعتماد بدء العمل'),
  (1,6,'Shop Drawing','الرسومات التنفيذية'), (1,7,'Approved Shop Drawing & BOM','اعتماد الرسومات وقائمة المواد'),
  (1,8,'Work Order','أمر العمل'), (1,9,'Material Request','طلب المواد'), (1,10,'Material Status','حالة المواد'),
  (1,11,'Manufacturing & Fabrication','التصنيع والتشكيل'), (1,12,'Art Section','قسم الفن'),
  (1,13,'Painting','الدهان'), (1,14,'Assembly','التجميع'), (1,15,'QA & QC','ضمان الجودة ومراقبتها'),
  (1,16,'Packaging','التغليف'), (1,17,'Installation & Delivery','التركيب والتسليم'), (1,18,'Invoice','الفاتورة');

create sequence sfms.project_number;
create table sfms.projects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null check (length(btrim(name)) between 1 and 160),
  created_at timestamptz not null default now()
);
create table sfms.subprojects (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references sfms.projects,
  sequence_number integer not null check (sequence_number > 0),
  code text not null unique,
  name text not null check (length(btrim(name)) between 1 and 160),
  unique(project_id, sequence_number)
);
create table sfms.products (
  id uuid primary key default gen_random_uuid(),
  subproject_id uuid not null references sfms.subprojects,
  sequence_number integer not null check (sequence_number > 0),
  code text not null unique,
  name text not null check (length(btrim(name)) between 1 and 160),
  workflow_version integer not null default 1,
  stage integer not null default 1,
  version integer not null default 0 check (version >= 0),
  state text not null default 'ready' check (state in ('ready','in_progress')),
  foreign key (workflow_version, stage) references sfms.stage_definitions(version, number),
  unique(subproject_id, sequence_number)
);
create table sfms.members (
  project_id uuid references sfms.projects,
  employee_id uuid references sfms.people,
  primary key (project_id, employee_id)
);
create index members_by_employee on sfms.members(employee_id, project_id);

create table sfms.rules (
  id uuid primary key default gen_random_uuid(),
  role text references sfms.roles,
  employee_id uuid references sfms.people,
  effect text not null check (effect in ('allow','deny')),
  project_id uuid references sfms.projects,
  subproject_id uuid references sfms.subprojects,
  product_id uuid references sfms.products,
  stage integer check (stage between 1 and 18),
  action text not null check (action in ('view','create','start','complete','record_rfq','submit_design','review_design','manage','view_admin')),
  category text not null check (category in ('project','engineering','finance','security','analytics')),
  expires_at timestamptz,
  check ((role is null) <> (employee_id is null))
);
create index rule_scope on sfms.rules(action, category, stage);
insert into sfms.rules(role,effect,stage,action,category) values
  ('sales','allow',null,'view','project'), ('sales','allow',null,'create','project'),
  ('sales','allow',1,'start','project'), ('sales','allow',1,'complete','project'),
  ('sales','allow',1,'record_rfq','project'),
  ('designer','allow',null,'view','project'), ('designer','allow',2,'view','engineering'),
  ('designer','allow',2,'start','project'), ('designer','allow',2,'complete','project'),
  ('designer','allow',2,'submit_design','engineering'),
  ('reviewer','allow',null,'view','project'), ('reviewer','allow',2,'view','engineering'),
  ('reviewer','allow',2,'review_design','engineering'),
  ('security_admin','allow',null,'view_admin','security'),
  ('security_admin','allow',null,'manage','security');

create table sfms.rfq_intakes (
  product_id uuid primary key references sfms.products,
  reference text not null check (length(btrim(reference)) between 1 and 120),
  description text not null check (length(btrim(description)) between 1 and 2000),
  recorded_by uuid not null references sfms.people,
  recorded_at timestamptz not null default now()
);
create table sfms.design_revisions (
  product_id uuid references sfms.products,
  revision integer check (revision > 0),
  reference text not null check (length(btrim(reference)) between 1 and 120),
  width_mm numeric(12,2) not null check (width_mm > 0 and width_mm < 10000000),
  height_mm numeric(12,2) not null check (height_mm > 0 and height_mm < 10000000),
  submitted_by uuid not null references sfms.people,
  submitted_at timestamptz not null default now(),
  primary key (product_id, revision)
);
create table sfms.design_reviews (
  product_id uuid,
  revision integer,
  reviewer_id uuid not null references sfms.people,
  reviewed_at timestamptz not null default now(),
  foreign key (product_id, revision) references sfms.design_revisions,
  primary key (product_id, revision)
);
create table sfms.blocking_issues (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references sfms.products,
  description text not null,
  resolved_at timestamptz
);
create index active_product_issues on sfms.blocking_issues(product_id) where resolved_at is null;

create table sfms.audit (
  id uuid primary key default gen_random_uuid(),
  actor uuid not null references sfms.people,
  type text not null,
  project_id uuid references sfms.projects,
  product_id uuid references sfms.products,
  entity text not null,
  request_id uuid,
  occurred_at timestamptz not null default now()
);
create index product_audit_order on sfms.audit(product_id, occurred_at desc);
create index security_audit_order on sfms.audit(occurred_at desc) where type like 'security.%';
create table sfms.transitions (
  product_id uuid references sfms.products,
  version integer check (version > 0),
  actor uuid not null references sfms.people,
  request_id uuid not null,
  command text not null check (command in ('start','complete')),
  expected_version integer not null,
  stage integer not null,
  result jsonb not null,
  occurred_at timestamptz not null default now(),
  primary key (product_id, version),
  unique (product_id, actor, request_id)
);
create table sfms.outbox (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  transition_version integer not null,
  event_type text not null,
  created_at timestamptz not null default now(),
  dispatched_at timestamptz,
  foreign key (product_id, transition_version) references sfms.transitions(product_id, version),
  unique (product_id, transition_version)
);
create table sfms.mutation_requests (
  actor_id uuid references sfms.people,
  operation text,
  key uuid,
  payload jsonb not null,
  result jsonb,
  primary key (actor_id, operation, key)
);

do $$
declare relation record;
begin
  for relation in select tablename from pg_catalog.pg_tables where schemaname = 'sfms' loop
    execute format('alter table sfms.%I enable row level security', relation.tablename);
  end loop;
end $$;
revoke all on all tables in schema sfms from public, anon, authenticated;
revoke all on all sequences in schema sfms from public, anon, authenticated;

create function sfms.decision(
  subject uuid, p_project uuid, p_product uuid, p_stage integer, p_action text, p_category text
) returns text language plpgsql stable security definer set search_path = pg_catalog, sfms, pg_temp as $$
declare
  target_project uuid := p_project;
  target_subproject uuid;
  explicit_deny boolean;
  explicit_allow boolean;
begin
  if not exists (select from people where id = subject and active) then return 'inactive'; end if;
  if p_stage is not null and p_stage not between 1 and 18 then return 'scope'; end if;
  if p_product is not null then
    select s.project_id, s.id into target_project, target_subproject
      from products p join subprojects s on s.id = p.subproject_id where p.id = p_product;
    if target_project is null or (p_project is not null and p_project <> target_project) then
      return 'scope';
    end if;
  end if;
  if target_project is not null and not (p_category = 'security' and p_action = 'manage') and not exists (
    select from members m where m.project_id = target_project and m.employee_id = subject
  ) then return 'membership'; end if;
  select coalesce(bool_or(effect = 'deny'),false), coalesce(bool_or(effect = 'allow'),false)
    into explicit_deny, explicit_allow
    from rules r
    where r.action = p_action and r.category = p_category
      and (r.project_id is null or r.project_id = target_project)
      and (r.subproject_id is null or r.subproject_id = target_subproject)
      and (r.product_id is null or r.product_id = p_product)
      and (r.stage is null or r.stage = p_stage)
      and (r.expires_at is null or r.expires_at > statement_timestamp())
      and (r.employee_id = subject or exists (
        select from employee_roles er where er.employee_id = subject and er.role = r.role
      ));
  if explicit_deny then return 'deny'; end if;
  if explicit_allow then return 'allow'; end if;
  return 'default_deny';
end $$;

create function sfms.reserve_request(p_actor uuid,p_operation text,p_key uuid,p_payload jsonb)
returns jsonb language plpgsql set search_path = pg_catalog, sfms, pg_temp as $$
declare
  prior mutation_requests%rowtype;
begin
  if p_key is null then raise exception 'invalid_command' using errcode = '22023'; end if;
  insert into mutation_requests(actor_id,operation,key,payload) values(p_actor,p_operation,p_key,p_payload)
    on conflict do nothing;
  if found then return null; end if;
  select * into prior from mutation_requests where actor_id=p_actor and operation=p_operation and key=p_key;
  if prior.payload is distinct from p_payload then
    raise exception 'idempotency_conflict' using errcode = 'P0001';
  end if;
  return prior.result;
end $$;

create function sfms.assert_admin() returns void
language plpgsql stable security definer set search_path = pg_catalog, sfms, pg_temp as $$
begin
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2'
    or sfms.decision(auth.uid(),null,null,null,'view_admin','security') <> 'allow'
  then raise exception 'admin_required' using errcode = '42501'; end if;
end $$;

create function public.sfms_factory() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, sfms, pg_temp as $$
declare
  actor_id uuid := auth.uid();
  actor_name text;
begin
  select name into actor_name from people where id = actor_id and active;
  if actor_name is null or sfms.decision(actor_id,null,null,null,'view','project') <> 'allow' then
    raise exception 'factory_required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'name', actor_name,
    'canCreate', sfms.decision(actor_id,null,null,null,'create','project') = 'allow',
    'stages', (select jsonb_agg(jsonb_build_object('number',number,'name',name,'nameAr',name_ar) order by number)
      from stage_definitions where version = 1),
    'projects', coalesce((
      select jsonb_agg(jsonb_build_object('id',p.id,'code',p.code,'name',p.name,
        'subprojects', coalesce((
          select jsonb_agg(jsonb_build_object('id',s.id,'code',s.code,'name',s.name,
            'products', coalesce((
              select jsonb_agg(jsonb_build_object('id',pr.id,'code',pr.code,'name',pr.name) order by pr.code)
              from products pr where pr.subproject_id = s.id
                and sfms.decision(actor_id,p.id,pr.id,pr.stage,'view','project') = 'allow'
            ),'[]'::jsonb)
          ) order by s.code)
          from subprojects s where s.project_id = p.id and exists (
            select from products pr where pr.subproject_id = s.id
              and sfms.decision(actor_id,p.id,pr.id,pr.stage,'view','project') = 'allow'
          )
        ),'[]'::jsonb)
      ) order by p.created_at desc, p.id)
      from projects p where sfms.decision(actor_id,p.id,null,null,'view','project') = 'allow'
    ), '[]'::jsonb)
  );
end $$;

create function public.sfms_create_project(p_name text, p_subproject text, p_product text, p_key uuid) returns jsonb
language plpgsql security definer set search_path = pg_catalog, sfms, pg_temp as $$
declare
  actor_id uuid := auth.uid();
  new_project uuid;
  new_subproject uuid;
  new_product uuid;
  project_code text;
  serial text;
  accepted_response jsonb;
begin
  if sfms.decision(actor_id,null,null,null,'create','project') <> 'allow'
  then raise exception 'permission_required' using errcode = '42501'; end if;
  accepted_response := sfms.reserve_request(actor_id,'create_project',p_key,
    jsonb_build_array(btrim(p_name),btrim(p_subproject),btrim(p_product)));
  if accepted_response is not null then
    if sfms.decision(actor_id,(accepted_response ->> 'id')::uuid,null,null,'view','project') <> 'allow' then
      raise exception 'permission_required' using errcode = '42501';
    end if;
    return accepted_response;
  end if;
  serial := nextval('sfms.project_number')::text;
  project_code := 'SN-' || to_char(now() at time zone 'Asia/Riyadh','YYYY') || '-' ||
    lpad(serial,greatest(4,length(serial)),'0');
  insert into projects(code,name) values(project_code,btrim(p_name)) returning id into new_project;
  insert into subprojects(project_id,sequence_number,code,name)
    values(new_project,1,project_code || '-001',btrim(p_subproject)) returning id into new_subproject;
  insert into products(subproject_id,sequence_number,code,name)
    values(new_subproject,1,project_code || '-001-P001',btrim(p_product)) returning id into new_product;
  insert into members values(new_project,actor_id);
  insert into audit(actor,type,project_id,product_id,entity)
    values(actor_id,'project.created',new_project,new_product,project_code);
  accepted_response := jsonb_build_object('id',new_project,'code',project_code,'productId',new_product);
  update mutation_requests set result = accepted_response
    where mutation_requests.actor_id = auth.uid() and operation = 'create_project' and key = p_key;
  return accepted_response;
end $$;

create function public.sfms_product(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, sfms, pg_temp as $$
declare
  actor uuid := auth.uid();
  product products%rowtype;
  product_rfq jsonb;
  product_design jsonb;
  actions text[] := '{}';
begin
  select * into product from products where id = p_id;
  if not found or sfms.decision(actor,null,p_id,product.stage,'view','project') <> 'allow' then
    raise exception 'product_unavailable' using errcode = 'P0002';
  end if;
  if product.stage = 1 and sfms.decision(actor,null,p_id,1,'record_rfq','project') = 'allow' then
    select jsonb_build_object('reference',reference,'description',description) into product_rfq
      from rfq_intakes where product_id = p_id;
    if product.state = 'in_progress' and product_rfq is null
    then actions := array_append(actions,'record_rfq'); end if;
  end if;
  if sfms.decision(actor,null,p_id,2,'view','engineering') = 'allow' then
    select jsonb_build_object('reference',d.reference,'revision',d.revision,'reviewed',r.revision is not null,
      'widthMm',d.width_mm,'heightMm',d.height_mm)
      into product_design from design_revisions d left join design_reviews r using(product_id,revision)
      where d.product_id = p_id order by d.revision desc limit 1;
  end if;
  if product.stage = 2 and product.state = 'in_progress' then
    if sfms.decision(actor,null,p_id,2,'submit_design','engineering') = 'allow'
    then actions := array_append(actions,'submit_design'); end if;
    if sfms.decision(actor,null,p_id,2,'review_design','engineering') = 'allow'
      and exists (select from design_revisions d where product_id = p_id
        and revision = (product_design ->> 'revision')::integer and submitted_by <> actor)
      and product_design ->> 'reviewed' = 'false'
    then actions := array_append(actions,'review_design'); end if;
  end if;
  if product.stage <= 2 and product.state = 'ready'
    and sfms.decision(actor,null,p_id,product.stage,'start','project') = 'allow'
  then actions := array_append(actions,'start'); end if;
  if product.stage <= 2 and product.state = 'in_progress'
    and sfms.decision(actor,null,p_id,product.stage,'complete','project') = 'allow'
  then actions := array_append(actions,'complete'); end if;
  return jsonb_build_object('id',product.id,'code',product.code,'name',product.name,'stage',product.stage,
    'version',product.version,'state',product.state,'allowedActions',actions,'rfq',product_rfq,'design',product_design,
    'history',coalesce((select jsonb_agg(jsonb_build_object('label',event.type,'at',event.occurred_at)
      order by event.occurred_at desc) from (
        select type,occurred_at from audit
        where product_id = p_id and type in ('project.created','workflow.start','workflow.complete')
        order by occurred_at desc limit 30
      ) event),'[]'::jsonb));
end $$;

create function public.sfms_transition(p_id uuid, p_command text, p_version integer, p_key uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, sfms, pg_temp as $$
declare
  actor_id uuid := auth.uid();
  product products%rowtype;
  prior transitions%rowtype;
  product_project uuid;
  latest_revision integer;
  current_stage integer;
  response jsonb;
begin
  if p_command is null or p_command not in ('start','complete')
    or p_version is null or p_version < 0 or p_key is null then
    raise exception 'invalid_command' using errcode = '22023';
  end if;
  select * into product from products where id = p_id for update;
  if not found or sfms.decision(actor_id,null,p_id,product.stage,'view','project') <> 'allow' then
    raise exception 'product_unavailable' using errcode = 'P0002';
  end if;
  select * into prior from transitions where product_id = p_id and actor = actor_id and request_id = p_key;
  current_stage := coalesce(prior.stage,product.stage);
  if sfms.decision(actor_id,null,p_id,current_stage,p_command,'project') <> 'allow' then
    raise exception 'permission_required' using errcode = '42501';
  end if;
  if prior.request_id is not null then
    if prior.command <> p_command or prior.expected_version <> p_version then
      raise exception 'idempotency_conflict' using errcode = 'P0001';
    end if;
    return prior.result;
  end if;
  if product.version <> p_version then raise exception 'stale_version' using errcode = 'P0001'; end if;
  if product.stage > 2 then raise exception 'stage_locked' using errcode = 'P0001'; end if;
  if exists(select from blocking_issues where product_id = p_id and resolved_at is null) then
    raise exception 'blocking_issue' using errcode = 'P0001';
  end if;
  if (p_command = 'start' and product.state <> 'ready') or
     (p_command = 'complete' and product.state <> 'in_progress') then
    raise exception 'invalid_state' using errcode = 'P0001';
  end if;
  if p_command = 'complete' and product.stage = 1
    and not exists (select from rfq_intakes where product_id = p_id) then
    raise exception 'rfq_required' using errcode = 'P0001';
  end if;
  if p_command = 'complete' and product.stage = 2 then
    select max(revision) into latest_revision from design_revisions where product_id = p_id;
    if not exists (select from design_reviews where product_id = p_id and revision = latest_revision) then
      raise exception 'design_review_required' using errcode = 'P0001';
    end if;
  end if;
  select project_id into product_project from subprojects where id = product.subproject_id;
  update products
     set version = version + 1,
         stage = stage + case when p_command = 'complete' then 1 else 0 end,
         state = case when p_command = 'complete' then 'ready' else 'in_progress' end
   where id = p_id returning * into product;
  response := jsonb_build_object('ok',true,'stage',product.stage,'state',product.state,'version',product.version);
  insert into transitions(product_id,version,actor,request_id,command,expected_version,stage,result)
    values (p_id,product.version,actor_id,p_key,p_command,p_version,current_stage,response);
  insert into outbox(product_id,transition_version,event_type) values (p_id,product.version,'workflow.' || p_command);
  insert into audit(actor,type,project_id,product_id,entity,request_id)
    values(actor_id,'workflow.' || p_command,product_project,p_id,product.code,p_key);
  return response;
end $$;

create function public.sfms_evidence(
  p_id uuid, p_command text, p_reference text default null, p_description text default null,
  p_width numeric default null, p_height numeric default null, p_revision integer default null,
  p_key uuid default null
) returns jsonb language plpgsql security definer set search_path = pg_catalog, sfms, pg_temp as $$
declare
  employee uuid := auth.uid();
  product products%rowtype;
  current_design design_revisions%rowtype;
  project_scope uuid;
  category text;
  event_type text;
  evidence_stage integer;
  previous_response jsonb;
begin
  if p_command is null or p_command not in ('record_rfq','submit_design','review_design') then
    raise exception 'invalid_command' using errcode = '22023';
  end if;
  select * into product from products where id = p_id for update;
  if not found or sfms.decision(employee,null,p_id,product.stage,'view','project') <> 'allow' then
    raise exception 'product_unavailable' using errcode = 'P0002';
  end if;
  category := case when p_command = 'record_rfq' then 'project' else 'engineering' end;
  evidence_stage := case when p_command = 'record_rfq' then 1 else 2 end;
  if sfms.decision(employee,null,p_id,evidence_stage,p_command,category) <> 'allow' then
    raise exception 'permission_required' using errcode = '42501';
  end if;
  if p_command = 'submit_design' then
    previous_response := sfms.reserve_request(employee,'submit_design',p_key,
      jsonb_build_array(p_id,btrim(p_reference),p_width,p_height));
    if previous_response is not null then return previous_response; end if;
    if p_width is null or p_height is null or p_width <= 0 or p_height <= 0
      or p_width >= 10000000 or p_height >= 10000000 or p_width <> round(p_width,2) or p_height <> round(p_height,2)
    then raise exception 'invalid_command' using errcode = '22023'; end if;
  end if;
  if product.state <> 'in_progress' or product.stage <> evidence_stage then
    raise exception 'invalid_state' using errcode = 'P0001';
  end if;
  if p_command = 'record_rfq' then
    insert into rfq_intakes(product_id,reference,description,recorded_by)
      values(p_id,btrim(p_reference),btrim(p_description),employee)
      on conflict (product_id) do nothing;
    if not found then raise exception 'rfq_already_recorded' using errcode = 'P0001'; end if;
    event_type := 'rfq.recorded';
  else
    select * into current_design from design_revisions
      where product_id = p_id order by revision desc limit 1;
    if p_command = 'submit_design' then
      insert into design_revisions(product_id,revision,reference,width_mm,height_mm,submitted_by)
        values (p_id,coalesce(current_design.revision,0)+1,btrim(p_reference),p_width,p_height,employee);
      event_type := 'design.submitted';
    else
      if p_revision is null or current_design.revision is distinct from p_revision then
        raise exception 'stale_design' using errcode = 'P0001';
      end if;
      if current_design.submitted_by = employee then
        raise exception 'self_review' using errcode = '42501';
      end if;
      insert into design_reviews(product_id,revision,reviewer_id) values(p_id,p_revision,employee)
        on conflict (product_id,revision) do nothing;
      if not found then raise exception 'design_already_reviewed' using errcode = 'P0001'; end if;
      event_type := 'design.reviewed';
    end if;
  end if;
  update products set version = version + 1 where id = p_id;
  select project_id into project_scope from subprojects where id = product.subproject_id;
  insert into audit(actor,type,project_id,product_id,entity)
    values(employee,event_type,project_scope,p_id,product.code);
  if p_command = 'submit_design' then
    update mutation_requests set result = '{"ok":true}'::jsonb
      where actor_id = employee and operation = 'submit_design' and key = p_key;
  end if;
  return jsonb_build_object('ok',true);
end $$;

create function public.sfms_access() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, sfms, pg_temp as $$
begin
  perform sfms.assert_admin();
  return jsonb_build_object(
    'name',(select name from people where id = auth.uid()),
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from people),'[]'::jsonb),
    'projects',coalesce((select jsonb_agg(jsonb_build_object('id',id,'code',code,'name',code) order by code)
      from projects),'[]'::jsonb),
    'memberships',coalesce((select jsonb_agg(jsonb_build_object('userId',employee_id,'projectId',project_id)
      order by project_id,employee_id) from members),'[]'::jsonb),
    'audit',coalesce((select jsonb_agg(jsonb_build_object('type',type,'at',occurred_at,'entity',entity)
      order by occurred_at desc) from (
        select type,occurred_at,entity from audit where type like 'security.%' order by occurred_at desc limit 40
      ) recent),'[]'::jsonb)
  );
end $$;

create function public.sfms_simulate(p_user uuid,p_project uuid,p_product uuid,p_stage integer,p_action text,p_category text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, sfms, pg_temp as $$
declare
  reason text;
  selected_stage integer := p_stage;
begin
  perform sfms.assert_admin();
  if p_product is not null and selected_stage is null then
    select stage into selected_stage from products where id = p_product;
  end if;
  if p_product is not null and p_category in ('project','engineering') then
    reason := sfms.decision(p_user,p_project,p_product,selected_stage,'view','project');
  else
    reason := 'allow';
  end if;
  if reason = 'allow' then
    reason := sfms.decision(p_user,p_project,p_product,selected_stage,p_action,p_category);
  end if;
  insert into audit(actor,type,entity)
    values(auth.uid(),'security.permission_simulated',coalesce(p_user::text,'unknown'));
  return jsonb_build_object('allowed',reason = 'allow','reason',reason);
end $$;

create function public.sfms_membership(p_user uuid,p_project uuid,p_grant boolean) returns jsonb
language plpgsql security definer set search_path = pg_catalog, sfms, pg_temp as $$
declare
  actor_id uuid := auth.uid();
  project_code text;
begin
  perform sfms.assert_admin();
  if sfms.decision(actor_id,p_project,null,null,'manage','security') <> 'allow' then
    raise exception 'permission_required' using errcode = '42501';
  end if;
  select code into project_code from projects where id = p_project for update;
  if project_code is null or p_user is null or p_user = actor_id or p_grant is null
    or not exists(select from people where id = p_user)
    or (p_grant and sfms.decision(p_user,null,null,null,'view','project') <> 'allow')
  then raise exception 'membership_invalid' using errcode = '22023'; end if;
  if p_grant then
    insert into members values(p_project,p_user) on conflict do nothing;
  else
    delete from members where project_id = p_project and employee_id = p_user;
  end if;
  if found then
    insert into audit(actor,type,project_id,entity)
      values(actor_id,case when p_grant then 'security.membership_granted' else 'security.membership_revoked' end,
        p_project,project_code || ' / ' || p_user::text);
  end if;
  return jsonb_build_object('ok',true);
end $$;

create function sfms.project_visible(p_id uuid) returns boolean
language sql stable security definer set search_path = pg_catalog, sfms, pg_temp as $$
  select sfms.decision(auth.uid(),p_id,null,null,'view','project') = 'allow'
$$;
create policy scoped_project_read on sfms.projects for select to authenticated
  using (sfms.project_visible(id));

revoke all on all functions in schema sfms from public, anon, authenticated;
grant usage on schema sfms to authenticated;
grant select (id,code,name) on sfms.projects to authenticated;
grant execute on function sfms.project_visible(uuid) to authenticated;
revoke all on function public.sfms_factory(), public.sfms_product(uuid),
  public.sfms_create_project(text,text,text,uuid), public.sfms_transition(uuid,text,integer,uuid),
  public.sfms_evidence(uuid,text,text,text,numeric,numeric,integer,uuid), public.sfms_access(),
  public.sfms_simulate(uuid,uuid,uuid,integer,text,text), public.sfms_membership(uuid,uuid,boolean)
  from public, anon, authenticated;
grant execute on function public.sfms_factory(), public.sfms_product(uuid),
  public.sfms_create_project(text,text,text,uuid), public.sfms_transition(uuid,text,integer,uuid),
  public.sfms_evidence(uuid,text,text,text,numeric,numeric,integer,uuid), public.sfms_access(),
  public.sfms_simulate(uuid,uuid,uuid,integer,text,text), public.sfms_membership(uuid,uuid,boolean)
  to authenticated;
