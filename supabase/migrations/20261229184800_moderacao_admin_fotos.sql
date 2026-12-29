-- Moderação administrativa de fotos (29/12/2026)
-- Dono/admin remove foto inadequada. Se era a única, o perfil fica
-- photo_moderation_pending=true (oculto da descoberta no cliente) até
-- enviar uma foto válida diferente. Chat existente não é alterado.

create extension if not exists pgcrypto;

alter table public.users
  add column if not exists photo_moderation_pending boolean not null default false,
  add column if not exists photo_moderation_notice text,
  add column if not exists photo_moderation_at timestamptz,
  add column if not exists photo_moderation_removed_hash text;

alter table public.admin_logs
  add column if not exists details jsonb not null default '{}'::jsonb;

create or replace function public.admin_remover_foto_usuario(
  p_target_id text,
  p_photo_url text,
  p_reason text default 'Foto inadequada'
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_admin_id text := auth.uid()::text;
  v_admin_role text;
  v_admin_plan text;
  v_target public.users%rowtype;
  v_reason text := left(coalesce(nullif(btrim(p_reason), ''), 'Foto inadequada'), 500);
  v_photo text := btrim(coalesce(p_photo_url, ''));
  v_remaining text[];
  v_remaining_jsonb jsonb;
  v_pending boolean;
  v_hash text;
  v_storage_path text;
  v_notice text := 'Foto removida por inadequação. Envie outra para reativar seu perfil. A reincidência poderá causar suspensão ou banimento.';
begin
  if v_admin_id is null then
    raise exception 'nao_autenticado' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_target_id, '')), '') is null or v_photo = '' then
    raise exception 'alvo_ou_foto_invalido' using errcode = '22023';
  end if;
  if p_target_id = v_admin_id then
    raise exception 'nao_pode_remover_propria_foto_por_moderacao' using errcode = '42501';
  end if;

  select lower(coalesce(role, '')), lower(coalesce(plan, ''))
    into v_admin_role, v_admin_plan
  from public.users
  where user_id = v_admin_id;

  if not (
    v_admin_role in ('owner', 'admin')
    or v_admin_plan in ('owner', 'admin')
  ) then
    raise exception 'sem_permissao_admin' using errcode = '42501';
  end if;

  select * into v_target
  from public.users
  where user_id = p_target_id
  for update;

  if not found then
    raise exception 'usuario_nao_encontrado' using errcode = 'P0002';
  end if;

  -- Admin não modera dono/admin; dono pode moderar admin, nunca a si mesmo.
  if lower(coalesce(v_target.role, '')) in ('owner', 'admin')
     or lower(coalesce(v_target.plan, '')) in ('owner', 'admin') then
    if not (v_admin_role = 'owner' or v_admin_plan = 'owner')
       or lower(coalesce(v_target.role, '')) = 'owner'
       or lower(coalesce(v_target.plan, '')) = 'owner' then
      raise exception 'alvo_protegido' using errcode = '42501';
    end if;
  end if;

  if coalesce(v_target.photo_url, '') <> v_photo
     and not exists (
       select 1
       from jsonb_array_elements_text(
         case when jsonb_typeof(v_target.photos) = 'array' then v_target.photos else '[]'::jsonb end
       ) as foto
       where foto = v_photo
     ) then
    raise exception 'foto_nao_pertence_ao_usuario' using errcode = '22023';
  end if;

  select coalesce(array_agg(foto order by ordem), '{}'::text[])
    into v_remaining
  from jsonb_array_elements_text(
    case when jsonb_typeof(v_target.photos) = 'array' then v_target.photos else '[]'::jsonb end
  ) with ordinality as t(foto, ordem)
  where nullif(btrim(foto), '') is not null
    and foto <> v_photo
    and foto not like '%dicebear.com%'
    and foto not like '%photo-1534528741775%';

  v_remaining_jsonb := to_jsonb(v_remaining);

  -- Se a foto removida era só o avatar e havia galeria, a galeria permanece.
  -- Se não havia galeria, v_remaining fica vazio e o perfil entra pendente.
  v_pending := coalesce(array_length(v_remaining, 1), 0) = 0;
  v_hash := encode(digest(v_photo, 'sha256'), 'hex');
  v_storage_path := nullif(
    regexp_replace(v_photo, '^.*/storage/v1/object/public/photos/', ''),
    v_photo
  );

  update public.users
  set photos = v_remaining_jsonb,
      photo_url = case when v_pending then null else v_remaining[1] end,
      photo_moderation_pending = v_pending,
      photo_moderation_notice = v_notice,
      photo_moderation_at = now(),
      photo_moderation_removed_hash = v_hash,
      updated_at = now()
  where user_id = p_target_id;

  delete from public.posts
  where user_id = p_target_id
    and image = v_photo;

  insert into public.admin_logs (admin_id, action, target_id, details)
  values (
    v_admin_id,
    'REMOVE_USER_PHOTO',
    p_target_id,
    jsonb_build_object(
      'reason', v_reason,
      'photo_url_sha256', v_hash,
      'remaining_photos', coalesce(array_length(v_remaining, 1), 0),
      'photo_pending', v_pending,
      'notice', v_notice
    )
  );

  return jsonb_build_object(
    'ok', true,
    'target_id', p_target_id,
    'remaining_photos', coalesce(array_length(v_remaining, 1), 0),
    'photo_pending', v_pending,
    'photo_url_sha256', v_hash,
    'storage_path', v_storage_path,
    'notice', v_notice
  );
end;
$$;

revoke all on function public.admin_remover_foto_usuario(text, text, text) from public;
revoke all on function public.admin_remover_foto_usuario(text, text, text) from anon;
grant execute on function public.admin_remover_foto_usuario(text, text, text) to authenticated;

-- Reativação pelo fluxo normal de upload: foto válida e diferente da removida
-- limpa o estado pendente. O usuário não limpa o aviso manualmente nem
-- reenvia a mesma URL removida para reativar.
create or replace function public.proteger_moderacao_foto()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_fotos text[];
  v_tem_foto_nova boolean := false;
begin
  if current_setting('libido.moderation_ack', true) = '1' then
    return new;
  end if;

  if auth.uid() is null or auth.uid()::text <> new.user_id then
    return new;
  end if;

  if exists (
    select 1 from public.users u
    where u.user_id = auth.uid()::text
      and (
        lower(coalesce(u.role, '')) in ('owner', 'admin')
        or lower(coalesce(u.plan, '')) in ('owner', 'admin')
      )
  ) then
    return new;
  end if;

  select coalesce(array_agg(foto), '{}'::text[])
    into v_fotos
  from (
    select foto
    from jsonb_array_elements_text(
      case when jsonb_typeof(new.photos) = 'array' then new.photos else '[]'::jsonb end
    ) as foto
    union
    select new.photo_url
  ) fotos
  where nullif(btrim(foto), '') is not null
    and foto not like '%dicebear.com%'
    and foto not like '%photo-1534528741775%';

  select exists (
    select 1 from unnest(v_fotos) as foto
    where old.photo_moderation_removed_hash is null
       or encode(digest(foto, 'sha256'), 'hex') <> old.photo_moderation_removed_hash
  ) into v_tem_foto_nova;

  if old.photo_moderation_pending and v_tem_foto_nova then
    new.photo_moderation_pending := false;
    new.photo_moderation_notice := null;
    new.photo_moderation_at := null;
    -- Mantém o hash removido para auditoria e para impedir reativação com a mesma URL.
  else
    new.photo_moderation_pending := old.photo_moderation_pending;
    new.photo_moderation_notice := old.photo_moderation_notice;
    new.photo_moderation_at := old.photo_moderation_at;
    new.photo_moderation_removed_hash := old.photo_moderation_removed_hash;
  end if;

  return new;
end;
$$;

revoke all on function public.proteger_moderacao_foto() from public;
revoke all on function public.proteger_moderacao_foto() from anon;
revoke all on function public.proteger_moderacao_foto() from authenticated;

drop trigger if exists trg_proteger_moderacao_foto on public.users;
create trigger trg_proteger_moderacao_foto
before update on public.users
for each row
execute function public.proteger_moderacao_foto();

-- Quando ainda restam fotos, o perfil continua ativo, mas o aviso precisa ser
-- visto e reconhecido pelo próprio usuário. Se está pendente, só uma foto
-- nova válida limpa o aviso (trigger acima).
create or replace function public.reconhecer_aviso_moderacao_foto()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid()::text;
  v_linhas integer;
begin
  if v_uid is null then
    raise exception 'nao_autenticado' using errcode = '42501';
  end if;

  perform set_config('libido.moderation_ack', '1', true);
  update public.users
  set photo_moderation_notice = null,
      photo_moderation_at = null,
      updated_at = now()
  where user_id = v_uid
    and coalesce(photo_moderation_pending, false) = false
    and photo_moderation_notice is not null;
  get diagnostics v_linhas = row_count;
  return v_linhas > 0;
end;
$$;

revoke all on function public.reconhecer_aviso_moderacao_foto() from public;
revoke all on function public.reconhecer_aviso_moderacao_foto() from anon;
grant execute on function public.reconhecer_aviso_moderacao_foto() to authenticated;
