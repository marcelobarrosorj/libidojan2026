-- LIBIDO 2026-12-22: convite vitalicio = acesso total, sem expiracao.
-- Corrige: RPC consumia codigo sem garantir concessao (trigger
-- protect_admin_fields reverte premium/plan sem app.concedendo_premium),
-- nao gravava premium_until conforme duracao, consumia mesmo sem perfil,
-- e nao reparava vitalicios ja consumidos sem acesso.

alter table public.premium_invite_codes alter column duration_hours drop not null;
alter table public.premium_invite_codes add column if not exists used_count integer not null default 0;
alter table public.premium_invite_codes add column if not exists used_by uuid;
alter table public.premium_invite_codes add column if not exists used_at timestamptz;
alter table public.premium_invite_codes add column if not exists max_uses integer not null default 1;
alter table public.premium_invite_codes add column if not exists is_active boolean not null default true;
alter table public.premium_invite_codes add column if not exists active boolean not null default true;
alter table public.premium_invite_codes add column if not exists expires_at timestamptz;
alter table public.users add column if not exists premium_ate timestamptz;

create or replace function public.resgatar_convite(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $fn$
declare
  v_uid uuid := auth.uid();
  v_row public.premium_invite_codes;
  v_user public.users;
  v_novo timestamptz;
  v_n int := 0;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'erro', 'nao_autenticado');
  end if;

  select * into v_row from public.premium_invite_codes
   where upper(code) = upper(btrim(coalesce(p_code,''))) for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'inexistente'); end if;
  if coalesce(v_row.is_active, true) = false or coalesce(v_row.active, true) = false then
    return jsonb_build_object('ok', false, 'erro', 'inativo');
  end if;
  if v_row.expires_at is not null and v_row.expires_at < now() then
    return jsonb_build_object('ok', false, 'erro', 'expirado');
  end if;

  select * into v_user from public.users where user_id = v_uid::text for update;
  if not found then
    -- Nao consome: front mantem pendente e retenta apos onboarding.
    return jsonb_build_object('ok', false, 'erro', 'perfil_incompleto');
  end if;
  if coalesce(v_user.is_banned,false) or coalesce(v_user.is_deleted,false) then
    return jsonb_build_object('ok', false, 'erro', 'conta_bloqueada');
  end if;

  -- Reclique do mesmo dono num vitalicio ja consumido: repara e confirma.
  if coalesce(v_row.used_count,0) >= coalesce(v_row.max_uses,1)
     and not (v_row.used_by = v_uid and v_row.duration_hours is null) then
    return jsonb_build_object('ok', false, 'erro', 'codigo_esgotado');
  end if;

  if v_row.duration_hours is null then
    v_novo := null; -- vitalicio: sem expiracao
  elsif coalesce(v_user.premium,false) and v_user.premium_until is null then
    v_novo := null; -- ja vitalicio: nunca rebaixa
  else
    v_novo := greatest(now(), coalesce(v_user.premium_until, now()))
              + make_interval(hours => v_row.duration_hours);
  end if;

  perform set_config('app.concedendo_premium', 'on', true);
  update public.users
     set premium = true,
         plan = case when lower(coalesce(plan,'')) in ('owner','admin') then plan else 'premium' end,
         premium_until = v_novo,
         premium_ate = v_novo,
         updated_at = now()
   where user_id = v_uid::text;
  get diagnostics v_n = row_count;
  perform set_config('app.concedendo_premium', '', true);
  if v_n = 0 then raise exception 'convite: perfil nao atualizado'; end if;

  -- Prova a concessao antes de consumir; se trigger reverteu, rollback total.
  if not exists (select 1 from public.users
                  where user_id = v_uid::text and premium = true
                    and premium_until is not distinct from v_novo) then
    raise exception 'convite: concessao nao persistiu';
  end if;

  if coalesce(v_row.used_count,0) < coalesce(v_row.max_uses,1) then
    update public.premium_invite_codes
       set used_count = coalesce(used_count,0) + 1,
           used_by = v_uid, used_at = now()
     where id = v_row.id;
  end if;

  return jsonb_build_object('ok', true, 'vitalicio', v_row.duration_hours is null,
                            'premium_until', v_novo);
end;
$fn$;
revoke all on function public.resgatar_convite(text) from public, anon;
grant execute on function public.resgatar_convite(text) to authenticated;

-- Gate unico: vitalicio (premium sem data, ou plan premium/owner/admin sem
-- data) sempre passa; premium com data so ate a data; assinatura ativa passa.
create or replace function public.check_user_premium(uid uuid)
returns boolean language sql stable security definer set search_path = public as $fn$
  select exists (
    select 1 from public.users u
     where u.user_id = uid::text
       and coalesce(u.is_banned,false) = false
       and coalesce(u.is_deleted,false) = false
       and (
         lower(coalesce(u.role,'')) in ('owner','admin','moderator')
         or lower(coalesce(u.plan,'')) in ('owner','admin')
         or (coalesce(u.premium,false) and u.premium_until is null)
         or (lower(coalesce(u.plan,'')) = 'premium' and u.premium_until is null)
         or (u.premium_until is not null and u.premium_until > now())
         or exists (select 1 from public.user_subscriptions s
                     where s.user_id::text = u.user_id and s.status = 'active'
                       and s.expires_at > now())
       )
  );
$fn$;
grant execute on function public.check_user_premium(uuid) to authenticated, anon;

-- Reparo 1: todo codigo vitalicio ja consumido concede acesso total ao dono.
begin;
select set_config('app.concedendo_premium', 'on', true);
update public.users u
   set premium = true,
       plan = case when lower(coalesce(u.plan,'')) in ('owner','admin') then u.plan else 'premium' end,
       premium_until = null, premium_ate = null, updated_at = now()
  from public.premium_invite_codes c
 where c.duration_hours is null and coalesce(c.used_count,0) > 0
   and c.used_by::text = u.user_id
   and coalesce(u.is_banned,false) = false and coalesce(u.is_deleted,false) = false;

-- Reparo 2: usuario do caso relatado, vitalicio imediato.
update public.users u
   set premium = true,
       plan = case when lower(coalesce(u.plan,'')) in ('owner','admin') then u.plan else 'premium' end,
       premium_until = null, premium_ate = null, updated_at = now()
  from auth.users a
 where a.id::text = u.user_id
   and lower(a.email) = 'casalinsaciavelrj@gmail.com';
commit;

-- Conferencia (nao expoe dados alem do necessario)
select a.email, u.plan, u.premium, u.premium_until,
       public.check_user_premium(a.id) as acesso_total
  from auth.users a left join public.users u on u.user_id = a.id::text
 where lower(a.email) = 'casalinsaciavelrj@gmail.com';

select count(*) as vitalicios_consumidos_sem_acesso
  from public.premium_invite_codes c
  join public.users u on u.user_id = c.used_by::text
 where c.duration_hours is null and coalesce(c.used_count,0) > 0
   and not (u.premium = true and u.premium_until is null);
