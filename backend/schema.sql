-- 在 Supabase SQL Editor 以项目管理员身份运行。云端登录需在 extensions 中启用 pgcrypto。
-- 脚本可重跑，保留事件、密码、会话和登录限制。密码摘要单独配置，见 README。
begin;
set local search_path = '';
create schema if not exists private;

-- 同名但不属于本站的表或函数不应被本次迁移修改。
do $$
begin
  if exists (
    select 1 from pg_class c
    where c.relnamespace = 'private'::regnamespace
      and c.relname in ('site_settings','site_events','site_logins')
      and obj_description(c.oid,'pg_class') is distinct from 'zhuyunfei.com/tongji v1'
  ) or exists (
    select 1 from pg_proc p
    where ((p.pronamespace = 'public'::regnamespace and p.proname in
           ('track_site_event','read_site_events','login_site_stats','logout_site_stats'))
        or (p.pronamespace = 'private'::regnamespace and p.proname = 'purge_zyf_events'))
      and obj_description(p.oid,'pg_proc') is distinct from 'zhuyunfei.com/tongji v1'
  ) then
    raise exception 'tongji: conflicting table or function, migration cancelled';
  end if;
end $$;

create table if not exists private.site_settings (
  singleton boolean primary key default true check (singleton),
  key_hash bytea not null check (octet_length(key_hash) = 32)
);
comment on table private.site_settings is 'zhuyunfei.com/tongji v1';
alter table private.site_settings
  add column if not exists password_hash text,
  add column if not exists failed_attempts integer not null default 0,
  add column if not exists last_failure timestamptz,
  add column if not exists blocked_until timestamptz;

create table if not exists private.site_logins (
  token_hash bytea primary key check(octet_length(token_hash) = 32),
  expires_at timestamptz not null
);
comment on table private.site_logins is 'zhuyunfei.com/tongji v1';
alter table private.site_logins enable row level security;
revoke all on private.site_logins from public, anon, authenticated;

create table if not exists private.site_events (
  row_id bigint generated always as identity primary key,
  at_ms bigint not null,
  id uuid not null unique,
  visitor uuid not null,
  session uuid not null,
  view uuid not null,
  name text not null,
  target text not null,
  placement text not null,
  device text not null,
  source text not null,
  seconds integer not null,
  seq integer not null,
  unique (view, seq)
);
comment on table private.site_events is 'zhuyunfei.com/tongji v1';
create index if not exists zyf_event_time on private.site_events(at_ms);
create index if not exists zyf_session_time on private.site_events(session, at_ms);
create unique index if not exists zyf_view_once on private.site_events(view, name, target)
  where name in ('page_view', 'section_view', 'scroll_depth');

alter table private.site_settings enable row level security;
alter table private.site_events enable row level security;
revoke all on private.site_settings, private.site_events from public, anon, authenticated;
revoke all on sequence private.site_events_row_id_seq from public, anon, authenticated;

-- 在成功读写时清理。启用了 pg_cron 的项目还会定时清理空闲期的过期数据。
create or replace function private.purge_zyf_events() returns void
language sql set search_path = '' as $$
  delete from private.site_logins where expires_at <= statement_timestamp();
  delete from private.site_events
   where at_ms < floor(extract(epoch from statement_timestamp()) * 1000)::bigint - 7776000000;
$$;
comment on function private.purge_zyf_events() is 'zhuyunfei.com/tongji v1';
revoke all on function private.purge_zyf_events() from public, anon, authenticated;

create or replace function public.track_site_event(payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  fields constant text[] := array['id','visitor','session','view','name','target',
                                  'placement','device','source','seconds','seq'];
  uuid4 constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
  received bigint;
  event_name text;
  event_target text;
  event_place text;
begin
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text) > 1024 then
    raise sqlstate '22023' using message = 'Invalid event';
  end if;
  if not (payload ?& fields) or payload - fields <> '{}'::jsonb
    or exists (
      select 1 from jsonb_each(payload)
      where jsonb_typeof(value) <> case when key in ('seconds','seq') then 'number' else 'string' end
    )
    or exists (
      select 1 from unnest(array['id','visitor','session','view']) f where payload->>f !~* uuid4
    )
    or payload->>'seconds' !~ '^[0-9]{1,5}$' or payload->>'seq' !~ '^[0-9]{1,8}$'
    or payload->>'device' not in ('desktop','tablet','mobile')
    or payload->>'source' not in ('direct','search','zcool','social','github','other','internal')
    or payload->>'placement' not in ('hero','header','works','about','notes','contact','footer','lightbox','page','book','lab','ideas')
  then
    raise sqlstate '22023' using message = 'Invalid event fields';
  end if;

  event_name := payload->>'name';
  event_target := payload->>'target';
  event_place := payload->>'placement';
  if (payload->>'seconds')::integer > 86400
    or (event_name = 'page_view') <> (payload->>'seq' = '0')
    -- 仅接受固定枚举，禁止上报文件名、方案名、搜索词或设置值。
    or not (case
      when event_name in ('page_view','engagement') then
        event_place = 'page' and event_target in ('top','book','lab','ideas')
      when event_place = 'ideas' then case event_name
        when 'nav_click' then event_target = 'top'
        when 'ideas_action' then event_target in (
          'idea_spin','idea_respin','idea_refresh','idea_favorite','idea_share','idea_settings','idea_multi_role',
          'idea_app','idea_game','idea_web','idea_business','idea_ai_start','idea_ai_success','idea_ai_failure','idea_ai_cancel')
        else false end
      when event_place = 'book' then case event_name
        when 'nav_click' then event_target = 'top'
        when 'book_page' then event_target ~ '^p(0[1-9]|[1-4][0-9]|5[0-5])$'
        when 'book_action' then event_target in ('skip','continue','read','replay','contents','jump','zoom','full')
        else false end
      when event_place = 'lab' then case
        when event_name = 'nav_click' then event_target = 'top'
        when event_name = 'lab_action' then event_target in (
          'ready','parts','air','fluid','heat','arrows','fans','load','zones','score','compare','explode',
          'measure','save','restore','export','import','snapshot','reset','fan_flip','fan_speed','power','slice','baffle_width')
        when event_name = 'lab_preset' then event_target in ('photo','up','mix','front','back')
        when event_name in ('lab_install','lab_remove') then event_target in (
          'bottom1','bottom2','bottom3','top1','top2','top3','rear','aux','tower','frontFan','centerFan',
          'board','cpu','ramA','ramB','ssd','shield1','shield2','gpu','gpuCable','psu','bracket','baffle','atx','eps','mains',
          'glass','front','frontFilter','top','topFilter','base','baseFilter','side','handle','feet','io',
          'frame','slot1','slot2','slot3','slot4','slot5','slot6','slot7')
        else false end
      else case event_name
        when 'section_view' then event_target in ('works','about','notes','contact')
        when 'scroll_depth' then event_target in ('25','50','75','100')
        when 'work_click'   then event_target in ('portfolio','escape','solar','horse')
        when 'preview_view' then event_target in ('survey','outcome','innoday','screens')
        when 'note_click'   then event_target in ('note4','note3','note2')
        when 'email_click'  then event_target = 'email'
        when 'profile_click' then event_target = 'zcool'
        when 'nav_click'    then event_target in ('top','works','about','notes','contact')
          or (event_target in ('book','lab') and event_place in ('hero','header','footer'))
          or (event_target = 'ideas' and event_place = 'footer')
        when 'theme_change' then event_target in ('dark','light')
        else false end
      end)
  then
    raise sqlstate '22023' using message = 'Invalid event values';
  end if;

  -- 小站串行校验写入额度，限制每分钟每会话 120 条、全站 1200 条。
  -- 前端事件可以被伪造，额度限制只能抑制滥写。
  perform pg_advisory_xact_lock(1435472, 1);
  received := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  if exists (select 1 from private.site_events where session = (payload->>'session')::uuid
              and at_ms >= received - 60000 offset 119)
     or exists (select 1 from private.site_events where at_ms >= received - 60000 offset 1199)
  then
    raise sqlstate 'PT429' using message = 'Too many events';
  end if;

  perform private.purge_zyf_events();
  insert into private.site_events (at_ms, id, visitor, session, view, name, target,
                                   placement, device, source, seconds, seq)
  values (received, (payload->>'id')::uuid, (payload->>'visitor')::uuid, (payload->>'session')::uuid,
          (payload->>'view')::uuid, event_name, event_target, payload->>'placement',
          payload->>'device', payload->>'source', (payload->>'seconds')::integer, (payload->>'seq')::integer)
  on conflict do nothing;
end $$;
comment on function public.track_site_event(jsonb) is 'zhuyunfei.com/tongji v1';
revoke all on function public.track_site_event(jsonb) from public, anon, authenticated;
grant execute on function public.track_site_event(jsonb) to anon;

-- 按站长账号串行检查失败次数，不依赖客户端提供的 IP 或设备标识。
-- 登录失败要正常返回，抛出异常会回滚计数。已登录的会话不受登录限制影响。
create or replace function public.login_site_stats(passcode text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg private.site_settings%rowtype;
  checked_at timestamptz;
  expires timestamptz;
  failures integer;
  delay_seconds integer;
  bearer text;
begin
  perform set_config('response.headers', '[{"Cache-Control":"private, no-store"}]', true);
  if passcode is null or passcode !~ '^[0-9]{4}$' then
    return jsonb_build_object('error','invalid');
  end if;
  select * into cfg from private.site_settings where singleton for update;
  if cfg.password_hash is null then
    return jsonb_build_object('error','invalid');
  end if;
  checked_at := clock_timestamp();
  if cfg.blocked_until > checked_at then
    return jsonb_build_object('error','rate_limited','retry_after',
      ceil(extract(epoch from cfg.blocked_until - checked_at))::integer);
  end if;
  if extensions.crypt(passcode, cfg.password_hash) is distinct from cfg.password_hash then
    failures := case when cfg.last_failure > checked_at - interval '24 hours'
      then least(cfg.failed_attempts + 1, 10) else 1 end;
    delay_seconds := case when failures < 5 then 0 else 900 * (1 << (failures - 5)) end;
    update private.site_settings set failed_attempts = failures, last_failure = checked_at,
      blocked_until = checked_at + make_interval(secs => delay_seconds)
    where singleton;
    if delay_seconds > 0 then
      return jsonb_build_object('error','rate_limited','retry_after',delay_seconds);
    end if;
    return jsonb_build_object('error','invalid');
  end if;
  update private.site_settings set failed_attempts=0, last_failure=null, blocked_until=null where singleton;
  bearer := encode(extensions.gen_random_bytes(32), 'hex');
  expires := checked_at + interval '720 hours';
  delete from private.site_logins where expires_at <= checked_at;
  insert into private.site_logins(token_hash,expires_at)
    values (sha256(convert_to(bearer || cfg.password_hash,'UTF8')),expires);
  return jsonb_build_object('token',bearer,'expires_at',floor(extract(epoch from expires)*1000)::bigint);
end $$;
comment on function public.login_site_stats(text) is 'zhuyunfei.com/tongji v1';
revoke all on function public.login_site_stats(text) from public, anon, authenticated;
grant execute on function public.login_site_stats(text) to anon;

create or replace function public.logout_site_stats(session_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if session_token ~ '^[a-f0-9]{64}$' then
    delete from private.site_logins l using private.site_settings s
      where l.token_hash = sha256(convert_to(session_token || s.password_hash,'UTF8'));
  end if;
end $$;
comment on function public.logout_site_stats(text) is 'zhuyunfei.com/tongji v1';
revoke all on function public.logout_site_stats(text) from public, anon, authenticated;
grant execute on function public.logout_site_stats(text) to anon;

-- 云端只接受未过期的会话令牌，本机数据库未设密码，沿用启动时生成的临时密钥。
create or replace function public.read_site_events(
  owner_key text, since_ms bigint, until_ms bigint, before_id bigint default null
) returns table (
  row_id bigint, at_ms bigint, id uuid, visitor uuid, session uuid, view uuid,
  name text, target text, placement text, device text, source text, seconds integer, seq integer
) language plpgsql security definer set search_path = '' as $$
begin
  if owner_key is null or owner_key !~ '^[0-9a-fA-F]{64}$'
    or not exists (
      select 1 from private.site_settings s
      where case when s.password_hash is null
        then s.key_hash = sha256(convert_to(owner_key,'UTF8'))
        else exists (
          select 1 from private.site_logins l
          where l.token_hash = sha256(convert_to(owner_key || s.password_hash,'UTF8'))
            and l.expires_at > clock_timestamp()
        ) end
    )
  then
    raise sqlstate '42501' using message = 'Access denied';
  end if;
  if since_ms is null or until_ms is null or until_ms <= since_ms or before_id <= 0 then
    raise sqlstate '22023' using message = 'Invalid date range or cursor';
  end if;
  perform set_config('response.headers', '[{"Cache-Control":"private, no-store"}]', true);
  perform private.purge_zyf_events();
  return query
    select e.row_id, e.at_ms, e.id, e.visitor, e.session, e.view, e.name, e.target,
           e.placement, e.device, e.source, e.seconds, e.seq
      from private.site_events e
     where e.at_ms >= since_ms and e.at_ms < until_ms and (before_id is null or e.row_id < before_id)
     order by e.row_id desc limit 1000;
end $$;
comment on function public.read_site_events(text,bigint,bigint,bigint) is 'zhuyunfei.com/tongji v1';
revoke all on function public.read_site_events(text,bigint,bigint,bigint) from public, anon, authenticated;
grant execute on function public.read_site_events(text,bigint,bigint,bigint) to anon;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'zyf-tongji-retention') then
      perform cron.schedule('zyf-tongji-retention', '12 * * * *', 'select private.purge_zyf_events()');
    end if;
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
